"""What the edge of the water is made of. Usage, after download.py and build.py: python pipeline/city/shore.py

Walks along the drawn coast and the banks of the reservoirs in steps of about 9 m, and reads the material of each step from
the NParks coastal habitat map. See docs/city/shore.md.
"""
import json

import numpy as np
import shapely
import shapely.geometry

from common import OUT_LAND, data_gov, open_data, publish, scene
from container import unpack

HABITAT = "d_18bcfe0a1b8c77f9b4493cef72ffd717"
STEP = 9
REACH = 22                    # how far a survey polygon may lie from the drawn edge
# Keep in step with src/city/shore/index.ts
BUND, ROCKS, BEACH, WALL, BANK, PROMENADE = range(1, 7)
SOFT = 0                      # mangrove and mud: no edge at all
KIND = {"Rock Bund": BUND, "Coral on Rock Bund": BUND, "Rocky Shore": ROCKS, "Sandy Beach": BEACH, "Mangrove": SOFT}
# Lie in front of or behind an edge, so they only count where nothing above is near
WEAK = {"Sandflat": BEACH, "Sand and Rubble": BEACH, "Mudflat": SOFT, "Coastal Vegetation": SOFT}
# The Marina Reservoir and Sentosa Cove are walled all round
MARINA = shapely.MultiPolygon([shapely.box(-600, -9200, 7200, -4000), shapely.box(-300, -13800, 2600, -12000)])
CHECKS = [("Bedok Jetty", 1.30800, 103.94250), ("Siloso Beach", 1.25500, 103.81150), ("Changi Beach Park", 1.39100, 103.99100),
          ("MacRitchie Reservoir Park", 1.34260, 103.83430), ("Merlion Park", 1.28680, 103.85450), ("Raffles Marina", 1.34350, 103.63400)]


def drawn():
    """Land and lakes exactly as the map draws them."""
    _, s = unpack(OUT_LAND.read_bytes())
    xy, counts, out, c, r = s["a_xy"].reshape(-1, 2).astype(float), s["a_n"].astype(int), {0: [], 5: [], 6: []}, 0, 0
    for kind, rings in zip(s["a_kind"], s["a_rings"].astype(int)):
        ends = c + np.r_[0, np.cumsum(counts[r:r + rings])]
        if kind in out:
            out[kind].append(shapely.make_valid(shapely.Polygon(xy[ends[0]:ends[1]], [xy[a:b] for a, b in zip(ends[1:-1], ends[2:])])))
        c, r = ends[-1], r + rings
    return {k: shapely.union_all(v) for k, v in out.items()}


def walk(shape, wet_side):
    """Middle, heading towards the water and length of every step along the outline of a shape. wet_side is 1 if the water
    is outside the shape, -1 if the shape is the water."""
    rows = []
    for p in shapely.get_parts(shape):
        if p.geom_type != "Polygon":
            continue
        p = shapely.geometry.polygon.orient(p)     # outside is on the right all the way round, holes included
        for ring in (p.exterior, *p.interiors):
            n = max(3, round(ring.length / STEP))
            q = shapely.get_coordinates(shapely.line_interpolate_point(ring, np.linspace(0, ring.length, n + 1)))
            d = np.diff(q, axis=0)
            size = np.hypot(*d.T)
            ok = size > 1
            out = np.column_stack([d[:, 1], -d[:, 0]]) * wet_side
            rows.append(np.column_stack([(q[:-1] + q[1:]) / 2, np.arctan2(out[:, 0], out[:, 1]) % (2 * np.pi), size])[ok])
    return np.concatenate(rows)


def main():
    path, date = data_gov(HABITAT, "coastal_habitat.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["geometry"] and f["properties"]["HABITAT_TYPE"] in KIND | WEAK]
    names = [f["properties"]["HABITAT_TYPE"] for f in rows]
    kinds, weak = np.array([(KIND | WEAK)[n] for n in names]), np.array([n in WEAK for n in names])
    shapes = shapely.force_2d(np.array([shapely.geometry.shape(f["geometry"]) for f in rows]))
    shapes = shapely.transform(shapes, lambda c: scene(c[:, 0], c[:, 1]))
    ground = drawn()

    coast = walk(ground[0], 1)
    at = shapely.points(coast[:, :2])
    i, j = shapely.STRtree(shapes).query(at, predicate="dwithin", distance=REACH)
    order = np.lexsort((shapely.distance(at[i], shapes[j]), weak[j], i))    # nearest, but weak ones last
    first = order[np.unique(i[order], return_index=True)[1]]
    kind = np.full(len(coast), WALL)
    kind[i[first]] = kinds[j[first]]
    sand = ground[6]
    shapely.prepare(sand)
    kind[shapely.dwithin(sand, at, 6)] = BEACH

    lakes = ground[5].buffer(-15).buffer(17).intersection(ground[5])      # without the drains that run into them
    lakes = shapely.union_all([p for p in shapely.get_parts(lakes) if p.area > 30000])
    bank = walk(lakes, -1)
    b = shapely.points(bank[:, :2])
    # leave out the mouths of drains and the places where two pieces of water meet
    out = shapely.points(bank[:, 0] - 4 * np.sin(bank[:, 2]), bank[:, 1] - 4 * np.cos(bank[:, 2]))
    shapely.prepare(ground[0])
    shapely.prepare(ground[5])
    dry = shapely.contains(ground[0], out) & ~shapely.contains(ground[5], out)
    bank_kind = np.where(shapely.contains(MARINA, b), PROMENADE, BANK)

    rows = np.concatenate([coast, bank[dry]])
    kind = np.concatenate([kind, bank_kind[dry]])
    keep = kind != SOFT
    rows, kind = rows[keep], kind[keep]
    for k, n in zip("bund rocks beach wall bank promenade".split(), np.bincount(kind, minlength=7)[1:]):
        print(f"  {k}: {n * STEP / 1000:.0f} km")
    lat, lon = zip(*[(c[1], c[2]) for c in CHECKS])
    publish(
        "shore", "Beaches and sea walls", rows[:, :2], heading=rows[:, 2], kind=kind, items={"p_len": ("u1", np.rint(rows[:, 3] * 10).clip(1, 255))},
        sources=[open_data("Coastal habitat map", "National Parks Board", HABITAT, date),
                 dict(name="Land and water outlines", publisher="OpenStreetMap contributors, through Overture Maps", url="https://overturemaps.org", licence="ODbL 1.0", date="2026-12-16")],
        measured="where the coast is rock wall, natural rock, beach or mangrove",
        estimated="the shape of each rock, wall heights, foam, and sea walls where the survey says nothing",
        stands="any",
        checks=[dict(name=n, lat=a, lon=o, within=200, url=f"https://www.openstreetmap.org/#map=17/{a}/{o}") for n, a, o in CHECKS])


if __name__ == "__main__":
    main()
