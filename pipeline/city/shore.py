"""What the edge of the water is made of. Usage, after download.py and build.py: python pipeline/city/shore.py

Walks along the drawn coast and the banks of the reservoirs in steps of about 9 m, and reads the material of each step from
the NParks coastal habitat map. See docs/city/shore.md.
"""
import json

import numpy as np
import shapely
import shapely.geometry

from common import OUT_LAND, data_gov, open_data, publish, scene
from space import Space
from buried import WIDTH, buried, small_water
from build import load, name_of
from container import unpack

HABITAT = "d_18bcfe0a1b8c77f9b4493cef72ffd717"
STEP = 9
REACH = 22                    # how far a survey polygon may lie from the drawn edge
# Keep in step with src/city/shore/index.ts
BUND, ROCKS, BEACH, WALL, BANK, PROMENADE, CANAL, GATE, DRAIN = range(1, 10)
SOFT = 0                      # mangrove and mud: no edge at all
KIND = {"Rock Bund": BUND, "Coral on Rock Bund": BUND, "Rocky Shore": ROCKS, "Sandy Beach": BEACH, "Mangrove": SOFT}
# Lie in front of or behind an edge, so they only count where nothing above is near
WEAK = {"Sandflat": BEACH, "Sand and Rubble": BEACH, "Mudflat": SOFT, "Coastal Vegetation": SOFT}
# The Marina Reservoir and Sentosa Cove are walled all round
MARINA = shapely.MultiPolygon([shapely.box(-600, -9200, 7200, -4000), shapely.box(-300, -13800, 2600, -12000)])
# Inside that box, but its lakes have planted banks
GARDENS = shapely.box(2900, -9250, 3950, -8200)
CHECKS = [("Bedok Jetty", 1.30800, 103.94250), ("Siloso Beach", 1.25500, 103.81150), ("Changi Beach Park", 1.39100, 103.99100),
          ("MacRitchie Reservoir Park", 1.34260, 103.83430), ("Merlion Park", 1.28680, 103.85450), ("Raffles Marina", 1.34350, 103.63400)]
# First corner of the protected place in the schedule of S 611/2015
LAW = "https://sso.agc.gov.sg/SL/S611-2015?ValidDate=20151028&ProvIds=Sc-"
GATE_CHECKS = [("Punggol Tidal Gates", 1.41500, 103.89604), ("Serangoon Tidal Gates", 1.40131, 103.92966)]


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


def arms(water):
    """Lakes and ponds that are mapped as such, with their narrow arms. Without this only broad water gets banks."""
    t, g = load("water", ["class", "geometry"])
    ok = np.isin(np.array(t["class"].to_pylist(), object), ("lake", "pond")) & (shapely.area(g) > 5000)
    parts = shapely.get_parts(shapely.intersection(shapely.make_valid(g[ok]), water))
    return [p for p in parts if p.geom_type == "Polygon" and p.area > 2000]


def corners(ring, sharp=35):
    """How far along a ring its sharp corners lie. Small wobbles do not count."""
    c = shapely.get_coordinates(ring.simplify(.6))[:-1]
    if len(c) < 3:
        return []
    a, b = c - np.roll(c, 1, 0), np.roll(c, -1, 0) - c
    turn = np.degrees(np.abs((np.arctan2(b[:, 1], b[:, 0]) - np.arctan2(a[:, 1], a[:, 0]) + np.pi) % (2 * np.pi) - np.pi))
    return shapely.line_locate_point(ring, shapely.points(c[turn > sharp]))


def walk(shape, wet_side):
    """Middle, heading towards the water, length, and turn to the steps on its left and right, of every step along the outline
    of a shape. wet_side is 1 if the water is outside the shape, -1 if the shape is the water."""
    rows = []
    for p in shapely.get_parts(shape):
        if p.geom_type != "Polygon":
            continue
        p = shapely.geometry.polygon.orient(p)     # outside is on the right all the way round, holes included
        for ring in (p.exterior, *p.interiors):
            at = np.linspace(0, ring.length, max(3, round(ring.length / STEP)) + 1)
            if wet_side < 0:
                # Walls and railings go into the corners. A step that cuts one off would stand in the water
                stops = np.unique(np.r_[0, corners(ring), ring.length])
                at = np.unique(np.concatenate([np.linspace(a, b, max(1, round((b - a) / STEP)) + 1) for a, b in zip(stops[:-1], stops[1:])]))
            q = shapely.get_coordinates(shapely.line_interpolate_point(ring, at))
            d = np.diff(q, axis=0)
            size = np.hypot(*d.T)
            ok = size > 1
            out = np.column_stack([d[:, 1], -d[:, 0]]) * wet_side
            head = np.arctan2(out[:, 0], out[:, 1]) % (2 * np.pi)
            turn = lambda other: (other - head + np.pi) % (2 * np.pi) - np.pi
            left, right = turn(np.roll(head, -wet_side)), turn(np.roll(head, wet_side))      # as seen when looking at the water
            rows.append(np.column_stack([(q[:-1] + q[1:]) / 2, head, size, left, right])[ok])
    return np.concatenate(rows)


def under_road(at, water):
    """Which points on the edge of the water have a road or path over them."""
    t, g = load("segment", ["subtype", "class", "geometry"])
    kinds = np.array([r["class"] or "" for r in t.to_pylist()])
    road = np.array([r["subtype"] == "road" for r in t.to_pylist()])
    clear = np.where(np.isin(kinds, ["motorway", "trunk", "primary", "secondary"]), 13, np.where(np.isin(kinds, ["footway", "path", "cycleway", "steps", "pedestrian"]), 5.5, 9))
    crosses = np.zeros(len(at), bool)
    shapely.prepare(water)
    for d in np.unique(clear):
        # only roads that go over the water: one that runs beside a canal needs the railing most
        lines = g[road & (clear == d)]
        lines = lines[shapely.intersects(water, lines)]
        i = shapely.STRtree(shapely.intersection(lines, water)).query(at, predicate="dwithin", distance=d)[0]
        crosses[i] = True
    return crosses


# Mapped as rivers, but they run between concrete walls. Sources in docs/city/shore.md. Boats cannot reach them
WALLED = {"Whampoa River", "Ulu Pandan River"}
NARROW, BUILT = 30, .5        # metres, and share of the banks with a building within 50 m. See walled()


def walled(rows, g):
    """Which waters run between concrete walls: canals and drains, the rivers above, and as an estimate every other narrow
    river through a built-up area. Rivers with mangrove and those that boats use keep their banks."""
    from canals import sailed, wild
    out = np.array([r["class"] in ("canal", "drain") or name_of(r["names"]) in WALLED for r in rows])
    _, houses = load("building", ["geometry"])
    houses, creeks, boats = shapely.STRtree(houses), shapely.STRtree(wild()), sailed()
    for i, (r, q) in enumerate(zip(rows, g)):
        if out[i] or r["class"] != "river" or not q.geom_type.endswith("Polygon") or q.length < 250 or 2 * q.area / q.length > NARROW:
            continue
        if len(boats.query(q, predicate="intersects")) or len(creeks.query(q, predicate="dwithin", distance=25)):
            continue
        bank = shapely.line_interpolate_point(q.boundary, np.arange(0, q.boundary.length, 25))
        out[i] = len(np.unique(houses.query(bank, predicate="dwithin", distance=50)[0])) > BUILT * len(bank)
    return out


# The river of Universal Studios' rapids ride, mapped as canals. Its banks are rocks, drawn by the part sentosa
RAPIDS = shapely.box(-1075, -11925, -925, -11775)


def concrete(water):
    """Every open canal and drain: (wide ones, small drains). Most small ones are mapped only as a line, and the map draws
    them 9 m or 3.5 m wide."""
    t, g = load("water", ["class", "names", "source_tags", "geometry"])
    rows, g = t.filter(ours := ~shapely.within(g, RAPIDS)).to_pylist(), g[ours]
    # Mapped as canals, but a tidal strait, a reservoir, and Punggol Waterway with its planted banks
    soft = shapely.box(6860, 4100, 9930, 5760)
    wild = lambda r: (name_of(r["names"]) or "").startswith("Selat") or "Reservoir" in (name_of(r["names"]) or "")
    hard = walled(rows, g)
    wide = shapely.union_all([q for r, q, h in zip(rows, g, hard) if h and q.geom_type.endswith("Polygon")
                              and not wild(r) and not (q.area > 5e4 and soft.contains(q))])
    natural = shapely.union_all([q for r, q, h in zip(rows, g, hard) if q.geom_type.endswith("Polygon") and not h and r["class"] not in ("ocean", "strait", "bay")]
                                + [q for r, q in zip(rows, g) if q.geom_type.endswith("Polygon") and (wild(r) or (q.area > 5e4 and soft.contains(q)))])
    line = {k: shapely.union_all([q.buffer(WIDTH[k] / 2, cap_style="flat") for r, q in zip(rows, g) if r["class"] == k and q.geom_type.endswith("LineString")
                                  and not buried(r) and not wild(r)]).difference(natural.buffer(1)) for k in ("canal", "drain")}
    everything = shapely.union_all([water, *small_water()])
    wide = shapely.intersection(shapely.union(wide.buffer(.5), line["canal"]), everything)
    return wide, shapely.intersection(line["drain"], everything).difference(wide.buffer(.5))


def canals(own, water, lakes, mangrove):
    """Steps along both sides of canals or drains, without the places where a road or path crosses."""
    rows = walk(own, -1)
    at = shapely.points(rows[:, :2])
    out = shapely.points(rows[:, 0] - 1.5 * np.sin(rows[:, 2]), rows[:, 1] - 1.5 * np.cos(rows[:, 2]))
    everything = shapely.union(water, own)
    shapely.prepare(everything)
    return rows[~under_road(at, own) & ~shapely.contains(everything, out) & ~shapely.dwithin(lakes, at, 3) & ~shapely.dwithin(mangrove, at, 25)]

# Kranji Dam: the sea side of the opening under the road, beside the round towers that are mapped there
KRANJI = shapely.box(-10765, 8710, -10713, 8716)


def gates(q):
    """A row of gates along the long middle line of an outline."""
    c = shapely.get_coordinates(q.minimum_rotated_rectangle)
    a, b = c[1] - c[0], c[2] - c[1]
    along, half = (a, b / 2) if np.hypot(*a) > np.hypot(*b) else (b, -a / 2)
    start, size = (c[0] if along is a else c[1]), np.hypot(*along)
    n = max(1, round(size / STEP))
    mid = start + half + along * ((np.arange(n) + .5) / n)[:, None]
    return np.column_stack([mid, np.full(n, np.arctan2(-along[1], along[0]) % (2 * np.pi)), np.full(n, size / n), np.zeros((n, 2))])


def gate_houses():
    """The long narrow buildings that stand on a dam: the housing over its gates."""
    t, g = load("infrastructure", ["class", "names", "geometry"])
    dams = [(name_of(r["names"]), q) for r, q in zip(t.to_pylist(), g) if r["class"] == "dam" and "Polygon" in q.geom_type and (name_of(r["names"]) or "").endswith("Dam")]
    _, b = load("building", ["class", "geometry"])
    out = []
    for name, q in dams:
        for h in b[shapely.STRtree(b).query(q, predicate="intersects")]:
            if h.area > 600 and h.intersection(q).area > .7 * h.area and h.minimum_rotated_rectangle.length > 100:
                print(f"  gates on {name}: {h.area:.0f} m2")
                out.append(h)
    return out


def works(land, houses):
    """Rock breakwaters that are mapped only as a line, as (steps, kind), and the row of gates along each tidal gate."""
    t, g = load("infrastructure", ["class", "names", "geometry"])
    out = []
    for r, q in zip(t.to_pylist(), g):
        if r["class"] == "breakwater" and "LineString" in q.geom_type:
            q = q.difference(land.buffer(3))
            if q.length > 20:
                out.append((walk(q.buffer(1.6, cap_style="flat"), 1), BUND))
        elif r["class"] == "dam" and "tidal gate" in (name_of(r["names"]) or "").lower():
            out.append((gates(q), GATE))
    out += [(gates(q), GATE) for q in (*houses, KRANJI)]
    return np.concatenate([w for w, _ in out]), np.concatenate([np.full(len(w), k) for w, k in out])


def fine(rows, need):
    """What rounding takes from the place (half millimetres) and heading (ten-thousandths of a radian) of each step. 128 is nothing."""
    xy, step = rows[:, :2] * 10, 2 * np.pi / 256
    off, turn = (xy - np.rint(xy)) / 10, rows[:, 2] - np.rint(rows[:, 2] / step) * step
    return {k: ("u1", np.rint(np.where(need, v, 0)).clip(-127, 127) + 128) for k, v in (("p_fx", off[:, 0] * 2000), ("p_fy", off[:, 1] * 2000), ("p_fd", turn * 1e4))}


def main():
    path, date = data_gov(HABITAT, "coastal_habitat.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["geometry"] and f["properties"]["HABITAT_TYPE"] in KIND | WEAK]
    names = [f["properties"]["HABITAT_TYPE"] for f in rows]
    kinds, weak = np.array([(KIND | WEAK)[n] for n in names]), np.array([n in WEAK for n in names])
    shapes = shapely.force_2d(np.array([shapely.geometry.shape(f["geometry"]) for f in rows]))
    shapes = shapely.transform(shapes, lambda c: scene(c[:, 0], c[:, 1]))
    ground = drawn()

    # Some beaches reach further out than the land they lie on
    coast = walk(shapely.union(ground[0], ground[6]), 1)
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
    lakes = shapely.union_all([p for p in shapely.get_parts(lakes) if p.area > 30000] + arms(ground[5]))
    bank = walk(lakes, -1)
    b = shapely.points(bank[:, :2])
    # leave out the mouths of drains and the places where two pieces of water meet
    out = shapely.points(bank[:, 0] - 4 * np.sin(bank[:, 2]), bank[:, 1] - 4 * np.cos(bank[:, 2]))
    shapely.prepare(ground[0])
    shapely.prepare(ground[5])
    dry = shapely.contains(ground[0], out) & ~shapely.contains(ground[5], out) & ~under_road(b, lakes)
    # An arm that ends square is where a pipe or a drain comes out: a short edge with a sharp turn inwards at both ends
    outlet = (bank[:, 3] < 14) & (bank[:, 4] > .7) & (bank[:, 5] < -.7)
    print(f"  outlets: {(outlet & dry).sum()}")
    bank_kind = np.where(shapely.contains(MARINA, b) & ~shapely.contains(GARDENS, b) | outlet, PROMENADE, BANK)

    creeks = shapely.union_all(shapely.make_valid(shapes[np.array(names) == "Mangrove"]))
    wide, small = concrete(ground[5])
    sides, drains = canals(wide, ground[5], lakes, creeks), canals(small, shapely.union(ground[5], wide), lakes, creeks)
    houses = gate_houses()
    built, built_kind = works(ground[0], houses)
    rows = np.concatenate([coast, bank[dry], sides, drains, built])
    kind = np.concatenate([kind, bank_kind[dry], np.full(len(sides), CANAL), np.full(len(drains), DRAIN), built_kind])
    keep = kind != SOFT
    rows, kind = rows[keep], kind[keep]
    # Where a building or a road reaches the water there is no wall, bank or railing in front of it
    space = Space()
    free = (kind == GATE) | ~(space.built(rows[:, :2]) | space.road(rows[:, :2]))
    print(f"  left out in buildings and on roads: {(~free).sum()}")
    rows, kind = rows[free], kind[free]
    for k, n in zip("bund rocks beach wall bank promenade canal gate drain".split(), np.bincount(kind, minlength=10)[1:]):
        print(f"  {k}: {n * STEP / 1000:.1f} km")
    lat, lon = zip(*[(c[1], c[2]) for c in CHECKS])
    publish(
        "shore", "Beaches and sea walls", rows[:, :2], heading=rows[:, 2], kind=kind, items={
            "p_len": ("u1", np.rint(rows[:, 3] * 10).clip(1, 255)),
            # Walls and railings need finer places than the 10 cm and 1.4 degrees of the others, or their rails miss each other
            **fine(rows, np.isin(kind, (WALL, PROMENADE, CANAL))),
            # Half the turn to the neighbours, as a tangent, so that the browser can cut both ends to fit
            **{k: ("u1", np.rint(128 + 127 * np.tan(np.clip(rows[:, c], -np.pi / 2, np.pi / 2) / 2))) for k, c in (("p_left", 4), ("p_right", 5))}},
        sources=[open_data("Coastal habitat map", "National Parks Board", HABITAT, date),
                 dict(name="Land and water outlines", publisher="OpenStreetMap contributors, through Overture Maps", url="https://overturemaps.org", licence="ODbL 1.0", date="2026-12-16")],
        measured="where the coast is rock wall, natural rock, beach or mangrove",
        estimated="the shape of each rock, how many gates a dam has, wall heights, foam, canal walls and railings, and sea walls where the survey says nothing",
        stands="any", replaces=[h.representative_point().coords[0] for h in houses],
        checks=[dict(name=n, lat=a, lon=o, within=200, url=f"https://www.openstreetmap.org/#map=17/{a}/{o}") for n, a, o in CHECKS]
               + [dict(name=n, lat=a, lon=o, within=100, url=LAW) for n, a, o in GATE_CHECKS])


if __name__ == "__main__":
    main()
