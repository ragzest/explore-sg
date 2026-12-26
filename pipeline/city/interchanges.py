"""Bays where buses wait between trips, and the paving around them, in the yards of bus interchanges and terminals. Usage: python pipeline/city/interchanges.py

Run it after buslanes.py, shelters.py, city/people.py, city/parked.py and city/fences.py.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq
import shapely
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from common import RAW, publish, scene  # noqa: E402
from mapped import OSM  # noqa: E402
from placement import BUS_HALF, CITY, asphalt, base, buses, files, footpaths, lots, stops, streets  # noqa: E402
from space import items  # noqa: E402

LONG, WIDE = 12.8, 3.6              # metres of a bay: a bus is 12 m by 2.5 m
ROUND = 25                          # the outline is often only the building, and the yard lies around it
OVER = .5                           # a bay starts this far onto the road, so that no kerb runs across its front
APART = WIDE + .1
BACK = (0, .6, 1.2, 2)              # metres that a row may stand back, clear of passing buses
MOST = 40                           # bays at one interchange
WAYS = np.radians([90, 60, 120])    # to the road
GAP = 28                            # islands and corners narrower than this between roads and bays belong to the yard
RIM = .3                            # the kerb of an island stays bare
ISLAND = 6000                       # square metres of the largest island that is paved as a whole
CORNERS = ("ax", "ay", "bx", "by", "cx", "cy")  # of a piece of paving, in centimetres from its middle
CELL = 15                           # metres: the paving is cut into pieces, so that it follows the ground
STOPS = ["43009", "44009", "55509", "82009", "58009"]      # LTA's own points, which do not come from OpenStreetMap


def yards():
    """Outlines of the interchanges and terminals that somebody has mapped, with their names."""
    t = pq.read_table(RAW / "infrastructure.parquet", columns=["class", "names", "geometry"], filters=pc.field("class") == "bus_station")
    out = []
    for r in t.to_pylist():
        g = shapely.from_wkb(r["geometry"])
        if g.geom_type != "Point":
            g = shapely.make_valid(shapely.transform(g, lambda c: scene(*c.T)))
            out.append(((r["names"] or {}).get("primary") or "", g))
    return out


def near(tree, area):
    g = tree.geometries[tree.query(area, predicate="intersects")]
    return g[~shapely.is_empty(g)]


def bays(yard, trees):
    """Bays [(x, y, heading)] beside the road that buses drive in a yard, nose to the road."""
    area, inner, yard = shapely.buffer(yard, 45), shapely.buffer(yard, 2), shapely.buffer(yard, ROUND)
    road = shapely.union_all(near(trees["road"], area))
    drive = near(trees["bus"], yard)
    if not len(drive) or road.is_empty:
        return []
    taken = shapely.union_all([*near(trees["solid"], area), *shapely.buffer(near(trees["bus"], area), BUS_HALF + .5), *shapely.buffer(near(trees["path"], area), .9), *shapely.buffer(near(trees["post"], area), .5)])
    shapely.prepare(taken)
    shapely.prepare(road)
    shapely.prepare(yard)
    # Only the interchange's own roads: nobody parks a bus nose out onto a street
    street = shapely.dwithin(drive, shapely.union_all(near(trees["street"], area)), 5)
    lines = np.concatenate([drive[~street], shapely.intersection(drive[street], inner)])
    lines = shapely.get_parts(shapely.line_merge(shapely.union_all(lines)))
    lines = lines[shapely.get_dimensions(lines) == 1]
    runs = []
    for line in lines[np.argsort(-shapely.length(lines))]:
        at = np.arange(APART / 2, line.length, APART)
        if not len(at):
            continue
        p, q = (shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(at + d, 0, line.length))) for d in (-1, 1))
        way = (q - p) / np.maximum(np.hypot(*(q - p).T), 1e-6)[:, None]
        mid = (p + q) / 2
        for side in (1, -1):
            out = np.column_stack([way[:, 1], -way[:, 0]]) * side
            # The first place beside the line that is off the road
            steps = np.arange(1, 12, .25)
            on = shapely.contains_xy(road, *(mid[:, None] + out[:, None] * steps[:, None]).reshape(-1, 2).T).reshape(len(at), -1)
            edge = np.where(on.all(1), np.nan, steps[(~on).argmax(1)])
            for turn, back in [(t, b) for t in WAYS for b in BACK]:
                run = []
                for m, w, o, e in zip(mid, way, out, edge + back):
                    into = o * np.sin(turn) + w * np.cos(turn)
                    c = m + o * e + into * (LONG / 2 - OVER)
                    r = np.array([into[1], -into[0]])
                    box = lambda a, b, half: shapely.polygons([c + into * a + r * half, c + into * b + r * half, c + into * b - r * half, c + into * a - r * half])
                    if np.isnan(e):
                        continue
                    whole, body = box(-LONG / 2, LONG / 2, WIDE / 2), box(-LONG / 2 + 3, LONG / 2, WIDE / 2)
                    if yard.contains(shapely.Point(c)) and not taken.intersects(whole) and not road.intersects(body):
                        run.append((whole, (c[0], c[1], np.arctan2(-into[0], -into[1]) % (2 * np.pi))))
                runs.append(run)
    # The longest rows first, so that a yard fills in order
    kept, got = [], []
    for run in sorted(runs, key=lambda r: -len(r)):
        row = [(b, v) for b, v in run if not any(shapely.area(shapely.intersection(b, k)) > .05 for k in kept)]
        if len(row) >= 3:
            for b, v in row:
                if len(got) < MOST and not any(shapely.area(shapely.intersection(b, k)) > .05 for k in kept):
                    kept.append(b)
                    got.append(v)
    return got


def paving(yard, row, trees):
    """Triangles [(middle, corners)] of paving on the islands and corners of a yard that has bays."""
    boxes = shapely.polygons([[(x + a * np.sin(w) + b * np.cos(w), y + a * np.cos(w) - b * np.sin(w)) for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1)) for a, b in [(a * LONG / 2, b * WIDE / 2)]] for x, y, w in row])
    drive = near(trees["bus"], shapely.buffer(yard, ROUND))
    drive = drive[~shapely.dwithin(drive, shapely.union_all(near(trees["street"], shapely.buffer(yard, ROUND + 9))), 5)]
    ground = shapely.buffer(shapely.union_all([*boxes, *shapely.buffer(drive, BUS_HALF)]), GAP / 2, join_style="mitre").buffer(-GAP / 2, join_style="mitre")
    ground = shapely.intersection(ground, shapely.buffer(yard, ROUND))
    # An island with bays is paved as a whole, unless it is a garden
    area = shapely.buffer(yard, 45)
    islands = shapely.get_parts(shapely.difference(area, shapely.union_all([*near(trees["road"], area), *near(trees["built"], area)])))
    whole = [i for i in islands if i.area < ISLAND and i.within(area.buffer(-1)) and shapely.intersects(i, shapely.centroid(boxes)).any() and len(near(trees["trunk"], i)) < 4]
    ground = shapely.union_all([ground, *whole])
    ground = shapely.difference(ground, shapely.union_all([*shapely.buffer(near(trees["road"], ground), RIM), *near(trees["built"], ground), *shapely.buffer(near(trees["path"], ground), .9)]))
    ground = shapely.buffer(ground, -.4).buffer(.4).simplify(.1)
    x0, y0, x1, y1 = np.floor(np.array(ground.bounds) / CELL).astype(int)
    pieces = shapely.get_parts(shapely.intersection(ground, [shapely.box(x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]))
    pieces = pieces[shapely.area(pieces) > .3]
    if not len(pieces):
        return np.zeros((0, 3, 2)), 0.
    tri = shapely.get_parts(shapely.constrained_delaunay_triangles(pieces))
    tri = shapely.orient_polygons(tri[shapely.area(tri) > .02])
    return shapely.get_coordinates(tri).reshape(-1, 4, 2)[:, :3], float(shapely.area(tri).sum())


def main():
    b, _ = base()
    trees = [s["p_xy"].reshape(-1, 2) / 40 + at for at, s in files(CITY / "trees")]
    spans = [shapely.buffer(shapely.linestrings(np.stack([m - h, m + h], 1)), wide, cap_style="flat") for part, wide in (("linkways", 1.5), ("walkways", 1.8), ("fences", .3))
             for at, s in files(CITY / part) for m, h in [(s["p_xy"].reshape(-1, 2) / 40 + at, np.column_stack([s["p_dx"], s["p_dy"]]) / 40)]]
    find = dict(road=STRtree(asphalt()), street=STRtree(streets()), bus=STRtree(buses()), path=STRtree(footpaths()[0]), solid=STRtree(np.concatenate([b["geom"][b["base"] < 5], *spans, stops(), lots(), shapely.buffer(shapely.points(items("rail")[0]), 1.3)])),
                built=STRtree(b["geom"][b["base"] < 5]), trunk=STRtree(shapely.points(np.concatenate(trees))), post=STRtree(shapely.points(np.concatenate([*trees, *(items(p)[0] for p in ("roadside", "furniture", "utilities", "planting", "taxistands", "exits", "everyday"))]))))
    got, ground = [], []
    for name, yard in yards():
        new = bays(yard, find)
        tri, area = paving(yard, new, find) if new else ([], 0.)
        print(f"{len(new):3} bays  {area:6.0f} m2 of paving in {len(tri):4} triangles  {name}")
        got += new
        ground += list(tri)
    got = np.array(got)
    ground = np.array(ground)
    middle = ground.mean(1)
    angle = np.concatenate([got[:, 2], np.zeros(len(ground))])
    corner = np.zeros((len(angle), 6), int)
    corner[len(got):] = np.rint((ground - middle[:, None]) * 100).reshape(-1, 6)
    known = {s["BusStopCode"]: s for s in json.loads((RAW / "sgbusdata/data/v1/raw/bus-stops.datamall.json").read_text())}
    publish(
        "interchanges", "Bus interchanges", np.concatenate([got[:, :2], middle]), heading=angle, kind=np.repeat([0, 1], [len(got), len(ground)]),
        items=dict(p_way=("u2", np.rint(angle / (2 * np.pi) * 65536).astype(int) % 65536), p_wide=("u1", np.full(len(angle), round(WIDE * 20))), p_long=("u1", np.full(len(angle), round(LONG * 10))), **{f"p_{k}": ("i2", corner[:, i]) for i, k in enumerate(CORNERS)}),
        sources=[OSM], measured="the outline of each interchange, and the road that buses drive in it",
        estimated="where the bays are, how many there are, and which buses wait in them, and the paving of the islands",
        checks=[dict(name=known[c]["Description"], lat=known[c]["Latitude"], lon=known[c]["Longitude"], within=150, url=f"https://busrouter.sg/#/stops/{c}") for c in STOPS])


if __name__ == "__main__":
    main()
