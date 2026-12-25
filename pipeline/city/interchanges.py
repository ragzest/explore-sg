"""Bays where buses wait between trips, in the yards of bus interchanges and terminals. Usage: python pipeline/city/interchanges.py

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
MOST = 24                           # bays at one interchange
WAYS = np.radians([90, 60, 120])    # to the road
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


def main():
    b, _ = base()
    trees = [s["p_xy"].reshape(-1, 2) / 40 + at for at, s in files(CITY / "trees")]
    spans = [shapely.buffer(shapely.linestrings(np.stack([m - h, m + h], 1)), wide, cap_style="flat") for part, wide in (("linkways", 1.5), ("walkways", 1.8), ("fences", .3))
             for at, s in files(CITY / part) for m, h in [(s["p_xy"].reshape(-1, 2) / 40 + at, np.column_stack([s["p_dx"], s["p_dy"]]) / 40)]]
    find = dict(road=STRtree(asphalt()), street=STRtree(streets()), bus=STRtree(buses()), path=STRtree(footpaths()[0]), solid=STRtree(np.concatenate([b["geom"][b["base"] < 5], *spans, stops(), lots(), shapely.buffer(shapely.points(items("rail")[0]), 1.3)])),
                post=STRtree(shapely.points(np.concatenate([*trees, *(items(p)[0] for p in ("roadside", "furniture", "utilities", "planting", "taxistands", "exits"))]))))
    got = []
    for name, yard in yards():
        new = bays(yard, find)
        print(f"{len(new):3} bays  {name}")
        got += new
    got = np.array(got)
    angle = got[:, 2]
    known = {s["BusStopCode"]: s for s in json.loads((RAW / "sgbusdata/data/v1/raw/bus-stops.datamall.json").read_text())}
    publish(
        "interchanges", "Bus interchanges", got[:, :2], heading=angle,
        items=dict(p_way=("u2", np.rint(angle / (2 * np.pi) * 65536).astype(int) % 65536), p_wide=("u1", np.full(len(got), round(WIDE * 20))), p_long=("u1", np.full(len(got), round(LONG * 10)))),
        sources=[OSM], measured="the outline of each interchange, and the road that buses drive in it",
        estimated="where the bays are, how many there are, and which buses wait in them",
        checks=[dict(name=known[c]["Description"], lat=known[c]["Latitude"], lon=known[c]["Longitude"], within=150, url=f"https://busrouter.sg/#/stops/{c}") for c in STOPS])


if __name__ == "__main__":
    main()
