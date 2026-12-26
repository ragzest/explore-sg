"""What people recognise Sentosa by: coasters, castle, globe, aquarium roof, skywalk. Usage: python pipeline/city/sentosa.py

Needs data/raw/infrastructure.parquet and building.parquet from download.py. Every outline and line is mapped in
OpenStreetMap. Heights are not, except for the two in docs/city/sentosa.md.
"""
import json
import re

import numpy as np
import pyarrow.parquet as pq
import shapely

from common import RAW, ROOT, data_gov, open_data, publish
from build import project
from config import OUT, TILE_M
from container import unpack
from decks import Ground
from space import Space, polygons

ATTRACTIONS = "d_0f2f47515425404e6c9d2a040dd87354"
GLOBE, CASTLE, COASTER, RIBBED, CANOPY, SKYWALK, HELIX, CHAIRS, TEMPLE, LOOKOUT, STAND, STAGE, RIVER, HALL, STATION, CAVE, HUT, ROTUNDA = range(18)
BUILDINGS = {"e0f414ed": CASTLE, "c1af974e": RIBBED, "e64f2c11": CANOPY, "0e468dcc": CANOPY, "0a657a05": TEMPLE, "20f33b42": STAND,
             "c7bb61ec": HALL, "9fcd98e0": STATION, "c3a0f1d0": CAVE, "440936e4": ROTUNDA,
             **dict.fromkeys(("26c98522", "62828f5e", "2973451b", "09a730b8", "cc6ee5b8", "5b1f83c5"), HUT)}
GONE = {"05137f00", "037e4665"}         # outlines of the skywalk's lift tower and of SkyHelix, which have models here
TOWERS = "35edb5e4"                     # the two linked lookouts at Palawan Beach, mapped as one outline
# WaterWorld's set, by eye on and around its mapped lagoon: six points along the wall at the back, then the tall tower, the
# crane, the fuel tank, the lookout, the middle of the floating dock, and the point the rows of seats run round
SET = [(-886, -11769), (-873, -11781), (-859.5, -11791), (-857.5, -11808), (-859.5, -11822), (-864, -11833),
       (-873, -11797), (-886, -11787), (-866, -11812), (-868, -11828), (-896, -11815), (-898, -11797)]
RIVER_AT = (-1000, -11850)               # the middle of the rapids ride's river, mapped as a ring of canals
LOW = {STAND: 12., HALL: 0., STATION: 3.6, HUT: 3.6, ROTUNDA: 4.4}    # metres of wall. names.py hangs names below that, and none at 0
# Top of the ride in metres, and a colour. Battlestar Galactica's 42.5 m is published, the rest are estimates.
RIDES = [("Battlestar Galactica: Cylon", None, 42.5, 0), ("Battlestar Galactica: Human", None, 42.5, 1),
         (None, (-1120, -11615), 13, 2), (None, (-985, -11730), 11, 3), (None, (-955, -11670), 9, 4)]


def table(name, columns):
    t = pq.read_table(RAW / f"{name}.parquet", columns=[*columns, "geometry"])
    return t.drop(["geometry"]).to_pylist(), project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))


def chain(lines):
    """Joins pieces of track end to end, whichever way they run. A gap of a few metres is a place where the mapper stopped."""
    left = [shapely.get_coordinates(q) for q in lines]
    out = left.pop(int(np.argmax([np.hypot(*np.diff(q, axis=0).T).sum() for q in left])))
    while left:
        far = [(np.hypot(*(q[e] - out[-1])), i, e) for i, q in enumerate(left) for e in (0, -1)]
        d, i, e = min(far)
        if d > 14 or (np.hypot(*(out[0] - out[-1])) < 1 and d > .5):
            break
        q = left.pop(i)
        out = np.concatenate([out, (q if e == 0 else q[::-1])[1 if d < .5 else 0:]])
    return out, sum(np.hypot(*np.diff(q, axis=0).T).sum() for q in left)


def profile(p, top):
    """Heights for a track whose heights nobody publishes: a station, a lift on the longest straight, then hills that get lower."""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    n = int(d[-1] // 3)
    s = np.linspace(0, d[-1], n, endpoint=False)
    q = np.column_stack([np.interp(s, d, p[:, 0]), np.interp(s, d, p[:, 1])])
    way = np.unwrap(np.arctan2(*(np.roll(q, -1, 0) - q).T))
    lift = max(4, int((top * 2.1 if top > 30 else top * 3) // 3))
    bend = [np.ptp(np.unwrap(np.take(way, range(i, i + lift), mode="wrap"))) for i in range(n)]
    q = np.roll(q, -int(np.argmin(bend)), 0)
    low, z, t = (4.5 if top > 30 else 2.2), np.empty(n), np.arange(n - lift) / (n - lift)
    z[:lift] = np.linspace(low, top, lift)
    env = top * (1 - .78 * t ** .8)
    hills = max(2, round((n - lift) * 3 / (75 if top > 30 else 32)))
    z[lift:] = low + (env - low) * (.5 + .5 * np.cos(2 * np.pi * hills * t)) * np.where(t > .93, (1 - t) / .07, 1)
    for _ in range(3):
        z = (np.roll(z, 1) + 2 * z + np.roll(z, -1)) / 4
    return np.column_stack([q, z])


def roofs(gone):
    """Outlines and tops, in metres above the sea, of the buildings the app draws around the park."""
    ground, found = Ground(), []
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        if tx in (-2, -1) and ty in (-9, -8):
            _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
            g = polygons(s["b_xy"].reshape(-1, 2) / 10, s["b_n"], s["b_rings"], (np.array([tx, ty]) + .5) * TILE_M)
            away = np.isin(s["b_id"], s["b_id"][[k for k, q in enumerate(g) if q.intersects(gone)]])
            found += [(q, top) for q, top, a in zip(g, s["b_top"] / 10, away) if not a]
    shape = np.array([q for q, _ in found])
    return shapely.STRtree(shape), np.array([t for _, t in found]) + ground.at(shapely.get_coordinates(shapely.point_on_surface(shape)))


def clear(xyz, tree, tops, level):
    """Lifts a track over the roofs it crosses. It gets there no steeper than 50 degrees."""
    z = xyz[:, 2].copy()
    on, roof = tree.query(shapely.points(xyz[:, :2]), predicate="dwithin", distance=1.6)
    np.maximum.at(z, on, tops[roof] - level + 2.6)
    for _ in range(2):
        for k in range(1, 30):
            z = np.maximum(z, np.maximum(np.roll(z, 1), np.roll(z, -1)) - 3.6)
    return np.column_stack([xyz[:, :2], z])


def main():
    items = []                          # kind, option, x, y, points as x, y, z
    ring = lambda g: np.column_stack([(c := shapely.get_coordinates(shapely.get_exterior_ring(shapely.orient_polygons(g)).simplify(.4))[:-1]), np.zeros(len(c))])
    flat = lambda c: np.column_stack([c, np.zeros(len(c))])
    replaces, low = [], []
    for r, g in zip(*table("building", ["id"])):
        kind = BUILDINGS.get(r["id"][:8])
        if r["id"].startswith(TOWERS):
            box = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))
            i = int(np.argmax(np.hypot(*(box[1:3] - box[:2]).T)))           # the longer side
            along, mid = (box[i + 1] - box[i]) / np.hypot(*(box[i + 1] - box[i])), np.array(g.centroid.coords[0])
            ends = [mid + along * k * (np.hypot(*(box[i + 1] - box[i])) / 2 - 3.6) for k in (-1, 1)]
            items.extend((LOOKOUT, 0, *e, flat(np.array(ends))) for e in ends)
            replaces.append(g.representative_point().coords[0])
        if r["id"][:8] in GONE:
            replaces.append(g.representative_point().coords[0])
        if kind is None or g.distance(shapely.Point(-1250, -11600)) > 700:
            continue
        if kind in LOW:
            low.append((*g.representative_point().coords[0], LOW[kind]))
        if kind == HUT:                 # two huts may share an outline, joined by a passage
            items.extend((HUT, 0, *q.centroid.coords[0], flat(shapely.get_coordinates(shapely.minimum_rotated_rectangle(q))[:4]))
                         for q in shapely.get_parts(g.buffer(-1.6, join_style="mitre").buffer(1.6, join_style="mitre")))
            replaces.append(g.representative_point().coords[0])
            continue
        if kind == STAND:
            items.append((STAGE, 0, *SET[6], flat(np.array(SET, float))))
        items.append((kind, int(r["id"][:8] == "0e468dcc"), *g.centroid.coords[0], ring(g)))
        replaces.append(g.representative_point().coords[0])
    ground, space = Ground(), Space(without=False)
    tree, tops = roofs(shapely.multipoints(replaces))
    rows, shapes = table("infrastructure", ["class", "names"])
    near = shapely.dwithin(shapes, shapely.Point(-1700, -11700), 1300)
    got = [((r["names"] or {}).get("primary"), r["class"], g) for r, g, n in zip(rows, shapes, near) if n]
    for name, spot, top, option in RIDES:
        lines = [g for n, c, g in got if c == "roller_coaster" and n == name and g.geom_type == "LineString"
                 and (spot is None or g.distance(shapely.Point(spot)) < 60)]
        p, missed = chain(lines)
        xyz = profile(p, top)
        xyz = clear(xyz, tree, tops, ground.at(xyz[:, :2].mean(0)[None])[0])
        print(f"{name or spot}: {len(xyz) * 3} m of track, {missed:.0f} m left out, top {xyz[:, 2].max():.0f} m")
        items.append((COASTER, option, *xyz[:, :2].mean(0), xyz))
    walk = shapely.line_merge(shapely.union_all([g for n, c, g in got if n == "Fort Siloso Skywalk"]))
    c = shapely.get_coordinates(walk.segmentize(6))
    c = c if c[0, 0] > c[-1, 0] else c[::-1]            # from the lift tower beside the cable car up to the fort
    level = ground.at(c)
    z = np.maximum(np.linspace(level[0] + 36.3, level[-1] + 1.5, len(c)), level + 1.5)
    items.append((SKYWALK, 0, *c[0], np.column_stack([c, z - level[0]])))
    helix = next(g for n, c, g in got if n == "SkyHelix Sentosa")
    items.append((HELIX, 40, *helix.centroid.coords[0], ring(helix)))
    for g in [g for n, c, g in got if c == "chair_lift"]:
        c = shapely.get_coordinates(g)
        items.append((CHAIRS, 0, *c.mean(0), flat(c)))
    rows, shapes = table("water", ["class"])
    ride = [g for r, g in zip(rows, shapes) if r["class"] == "canal" and g.geom_type == "LineString" and g.distance(shapely.Point(RIVER_AT)) < 90]
    p, missed = chain(ride)
    loop = shapely.LineString(np.concatenate([p, p[:1]]))
    print(f"rapids: {loop.length:.0f} m of river, {missed:.0f} m left out")
    items.append((RIVER, 9, *RIVER_AT, flat(shapely.get_coordinates(shapely.line_interpolate_point(loop, np.arange(0, loop.length - 1, 3))))))
    globe = np.array([[-1348., -11421]])
    items.append((GLOBE, 0, *globe[0], flat(globe)))

    # Where a column may stand: 1, and where its two leaning legs may too: 2
    free = []
    for kind, option, *_, p in items:
        q, side = p[:, :2], np.roll(p[:, :2], -1, 0) - np.roll(p[:, :2], 1, 0)
        side = np.column_stack([side[:, 1], -side[:, 0]]) / np.maximum(np.hypot(*side.T), 1e-6)[:, None] * p[:, 2:] * .2
        hit = lambda c: space.built(c, .6) | space.road(c, .6)
        free.append((~hit(q)).astype(int) + 2 * (~(hit(q) | hit(q + side) | hit(q - side) | hit(q + side / 2) | hit(q - side / 2))).astype(int))
    items = [(*i, f) for i, f in zip(items, free)]
    items.sort(key=lambda i: (i[0], i[2]))
    release = re.search(r"\d{4}-\d\d-\d\d", (ROOT / "pipeline" / "config.py").read_text().split("OVERTURE_RELEASE")[1])[0]
    places, seen = data_gov(ATTRACTIONS, "tourist_attractions.geojson")
    named = {f["properties"]["PAGETITLE"]: f["geometry"]["coordinates"][:2] for f in json.loads(places.read_text())["features"]}
    spot = {k: next(v for n, v in named.items() if k in n) for k in ("Universal", "Resorts World", "Aquarium")}
    publish(
        "sentosa", "Sentosa's attractions", [i[2:4] for i in items], kind=[i[0] for i in items],
        items={"ref": ("u1", np.arange(len(items)))},
        extra={"shapes.bin": dict(s_n=("u2", [len(i[4]) for i in items]), s_opt=("u1", [i[1] for i in items]), s_low=("f4", np.array(low).ravel()),
                                  s_free=("u1", np.concatenate([i[5] for i in items])),
                                  s_xyz=("f4", np.concatenate([i[4] for i in items]).ravel()))},
        sources=[dict(name="Buildings, coaster tracks, bridges and lifts in Overture Maps, from OpenStreetMap", publisher="OpenStreetMap contributors",
                      url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=release),
                 open_data("Tourist Attractions, for checking", "Singapore Tourism Board", ATTRACTIONS, seen)],
        measured="where everything stands, the outlines of the buildings, and the course of the coasters, the skywalk and the chairlift on the ground plan",
        estimated="nearly all heights, the hills of the coasters, and what the castle, roofs, globe and towers look like in detail",
        checks=[dict(name=f"{n}, by the Singapore Tourism Board", lon=round(spot[k][0], 6), lat=round(spot[k][1], 6), within=w, url=f"https://data.gov.sg/datasets/{ATTRACTIONS}/view")
                for n, k, w in (("Universal Studios Singapore", "Universal", 150), ("Resorts World Sentosa", "Resorts World", 100), ("S.E.A. Aquarium", "Aquarium", 200))],
        replaces=replaces, stands="any")


if __name__ == "__main__":
    main()
