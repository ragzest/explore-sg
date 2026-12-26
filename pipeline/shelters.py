"""Where the shelter of each bus stop stands, and how long it can be. Usage: python pipeline/shelters.py

LTA gives one point for each stop. OpenStreetMap says whether a stop has a roof. How large the shelter is, is not on record, so
this takes the longest one that suits the number of services and stands clear of roads, buildings, fences, piers of the MRT, covered walkways,
footbridges, trees, lamp posts and the paths people walk on. Run it after buslanes.py, city/linkways.py, city/walkways.py, city/trees.py, city/people.py and city/fences.py.
"""
import json
import re
import sys

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.strtree import STRtree

from placement import CANOPY, CITY, OUT, PUBLIC, SHELTER, asphalt, base, files, footpaths, red, walls
from config import RAW
from container import unpack
from space import items

# Must match src/travel/shelter.ts
LONG = (0, 4.4, 7.8, 11.4)          # metres of roof along the kerb, by size. Size 0 is a pole without a roof
DEEP, NARROW = 2.8, 1.9             # metres from the front of the roof to its back, and on a tight pavement
ENDS = 1.5                          # paving, pole and bin past the ends of the roof, together
TOUCH = .1                          # overlap with a cycling path that nobody sees
POLE = .7                           # half the ground kept free around the pole of size 0
KERB, PAST = .35, .7                # the roof stays this far behind the kerb, and this far past the side of a waiting bus
LANE_STEP, BESIDE = 8, 1.2          # as in src/data/bus.ts
ALONG = np.array([0, 1, -1, 2, -2, 3, -3, 4, -4, 5.5, -5.5, 7, -7, 9, -9])
OUTWARD = np.arange(0, 8.2, .25)
CLOSE = 6                          # metres back from the kerb, unless there is no room for a roof so close
MANY = 6                            # services from which a stop gets the long shelter


def stops():
    """The stops with the side of the road that src/data/bus.ts takes: middle of the road, heading, half width, and services."""
    file = json.loads((PUBLIC / "bus/bus.json").read_text())
    s, lane = (unpack((PUBLIC / "bus" / f).read_bytes())[1] for f in ("bus.bin", "lanes.bin"))
    rows = file["stops"]
    half, serve = np.array([r[8] for r in rows], float), [set() for _ in rows]
    n = s["trip_n"].astype(int)
    first, last = np.cumsum(n) - n, np.cumsum(lane["o_n"].astype(int)) - 1
    for t, count in enumerate(n):
        at = s["trip_stops"][first[t]:first[t] + count].astype(int)
        for k, i in enumerate(at):
            serve[i].add(file["trips"][t][0])
            if k:
                o = int(lane["o_off"][last[s["trip_legs"][first[t] - t + k - 1]]])
                if o:
                    half[i] = max(half[i], (o - 128) / 10 + BESIDE)
    return rows, half, np.array([len(v) for v in serve])


def roofless():
    """Codes of the stops that OpenStreetMap records without a shelter, and of all that it records with one."""
    t = pq.read_table(OUT.parent.parent / "data/raw/infrastructure.parquet", columns=["class", "source_tags"], filters=[("class", "=", "bus_stop")])
    tags = [dict(v or []) for v in t["source_tags"].to_pylist()]
    return ({v.get("ref") for v in tags if v.get("shelter") == k and v.get("covered") != "yes"} for k in ("no", "yes"))


def box(x, y, heading, long, deep):
    """Upright boxes on the ground, `long` along the heading and `deep` across it."""
    f = np.stack([np.sin(heading), np.cos(heading)], -1) * (long / 2)
    r = np.stack([np.cos(heading), -np.sin(heading)], -1) * (deep / 2)
    c = np.stack([x, y], -1)
    return shapely.polygons(np.stack([c - f - r, c + f - r, c + f + r, c - f + r], -2))


def spans(part, wide):
    """The roofs or decks of a part, from above."""
    for at, s in files(CITY / part):
        mid, half = s["p_xy"].reshape(-1, 2) / 40 + at, np.column_stack([s["p_dx"], s["p_dy"]]) / 40
        yield shapely.buffer(shapely.linestrings(np.stack([mid - half, mid + half], 1)), wide(s), cap_style="flat")


def main():
    rows, half, services = stops()
    x, y, bx, by, heading = (np.array([r[k] for r in rows], float) for k in (3, 4, 5, 6, 7))
    none, some = roofless()
    codes = np.array([r[0] for r in rows])
    want = np.where(np.isin(codes, list(none)), 0, np.where(services >= MANY, 3, 2))
    left = np.stack([-np.cos(heading), np.sin(heading)], -1)
    ahead = np.stack([np.sin(heading), np.cos(heading)], -1)
    side = ((np.stack([x, y], -1) - np.stack([bx, by], -1)) * left).sum(1)
    solid = np.concatenate([walls(), *spans("linkways", lambda s: 1.4), *spans("walkways", lambda s: s["p_w"] / 40 + .2), *spans("fences", lambda s: .3), shapely.buffer(shapely.points(items("rail")[0]), 1.3)])
    solid, road = STRtree(solid[~shapely.is_empty(solid)]), STRtree(shapely.buffer(asphalt(), KERB, quad_segs=1))
    trees = np.concatenate([s["p_xy"].reshape(-1, 2) / 40 + at for at, s in files(CITY / "trees")])
    posts = STRtree(shapely.points(np.concatenate([trees, items("roadside")[0], items("furniture")[0], items("utilities")[0]])))
    exits = STRtree(shapely.buffer(shapely.points(items("exits")[0]), 3.5))

    cycling = STRtree(red())

    b, _ = base()
    roofs = STRtree(b["geom"][(b["base"] < 5) & ((b["style"] == CANOPY) | (b["cat"] == SHELTER))])
    paths = STRtree(footpaths()[0])

    size, thin, along, off = np.zeros(len(rows), int), np.zeros(len(rows), bool), np.zeros(len(rows)), np.maximum(half + PAST + DEEP / 2, np.minimum(side, half + 6))
    todo = np.ones(len(rows), bool)
    tally = {}
    # Beside a red cycling path, on either side of it, then farther from the kerb, and only where nothing fits there, on top of it
    kinds = ((3, DEEP), (2, DEEP), (1, DEEP), (2, NARROW), (1, NARROW))
    for k, depth, over, far in (*((*v, False, CLOSE) for v in kinds), *((*v, False, OUTWARD[-1]) for v in kinds), *((*v, True, CLOSE) for v in kinds), (0, POLE * 2, True, CLOSE)):
        i = np.flatnonzero(todo & (want >= k))
        if not len(i):
            continue
        a, o = (g.ravel() for g in np.meshgrid(ALONG, OUTWARD, indexing="ij"))
        who, a, o = np.repeat(i, len(a)), np.tile(a, len(i)), np.tile(o, len(i))
        long = LONG[k] + ENDS if k else POLE * 2
        d = half[who] + PAST + depth / 2 + o
        at = np.stack([bx, by], -1)[who] + ahead[who] * a[:, None] + left[who] * d[:, None]
        shape = box(at[:, 0], at[:, 1], heading[who], long, depth)
        ok = o <= far
        for tree in (road, solid):
            ok[np.unique(tree.query(shape, predicate="intersects")[0])] = False
        if not over:
            ok[np.unique(cycling.query(box(at[:, 0], at[:, 1], heading[who], long, depth - 2 * TOUCH), predicate="intersects")[0])] = False
        # Paths may pass under the roof, but not through the seats and rain screens at the back or the panel across the end
        back = d + depth * .36
        screens = box(bx[who] + ahead[who, 0] * a + left[who, 0] * back, by[who] + ahead[who, 1] * a + left[who, 1] * back, heading[who], np.maximum(long - ENDS, .3), depth * .25)
        end, out = a - (long - ENDS) / 2 + .32, d + depth * .14
        panel = box(bx[who] + ahead[who, 0] * end + left[who, 0] * out, by[who] + ahead[who, 1] * end + left[who, 1] * out, heading[who], .5, depth * .46)
        # Each of these is worse than some steps along the kerb, but better than no roof
        cost = np.abs(a) * .5 + o
        for tree, what, worse in ((posts, shape, 6), (exits, shape, 9), (roofs, shape, 5), *(((paths, screens, 4), (paths, panel, 2)) if k else ())):
            hit = np.zeros(len(who), bool)
            hit[tree.query(what[ok], predicate="intersects")[0]] = True
            cost[np.flatnonzero(ok)[hit[:ok.sum()]]] += worse
        cost[~ok] = np.inf
        cost = cost.reshape(len(i), -1)
        best = cost.argmin(1)
        fits = np.isfinite(cost[np.arange(len(i)), best])
        pick = np.arange(len(i)) * cost.shape[1] + best
        size[i[fits]], along[i[fits]], off[i[fits]] = k, a[pick][fits], d[pick][fits]
        thin[i[fits]] = depth == NARROW
        todo[i[fits]] = False
        tally[f"{LONG[k]} by {depth}{' on a cycling path' * (over and k > 0)}{' far back' if far > CLOSE else ''}"] = int(fits.sum())
    # Nowhere beside the road: a pole at the nearest free spot to LTA's own point, or nothing if there is none
    i = np.flatnonzero(todo)
    grid = np.stack(np.meshgrid(np.arange(-12, 12.1, 1), np.arange(-12, 12.1, 1)), -1).reshape(-1, 2)
    at = np.stack([x, y], -1)[i][:, None] + grid
    shape = shapely.buffer(shapely.points(at.reshape(-1, 2)), POLE)
    ok = np.ones(len(shape), bool)
    for tree in (road, solid):
        ok[np.unique(tree.query(shape, predicate="intersects")[0])] = False
    cost = np.where(ok.reshape(len(i), -1), np.hypot(*grid.T), np.inf)
    best = cost.argmin(1)
    found = np.isfinite(cost[np.arange(len(i)), best])
    away = at[np.arange(len(i)), best] - np.stack([bx, by], -1)[i]
    along[i], off[i] = (away * ahead[i]).sum(1), (away * left[i]).sum(1)
    size[i[~found]] = -1
    todo[i[found]] = False
    old = box(bx + left[:, 0] * np.maximum(half + 1.9, np.minimum(side, half + 6)), by + left[:, 1] * np.maximum(half + 1.9, np.minimum(side, half + 6)), heading, 8.4, 2.5)
    hit = lambda shape: [len(np.unique(t.query(shape, predicate="intersects")[0])) for t in (road, solid, posts, roofs)]
    new = box(bx + left[:, 0] * off + ahead[:, 0] * along, by + left[:, 1] * off + ahead[:, 1] * along, heading, np.where(size > 0, np.array(LONG)[np.maximum(size, 0)] + ENDS, .6)[:, None], np.where(size > 0, np.where(thin, NARROW, DEEP), .6)[:, None])
    print("shelters by size", tally, "nowhere free", int(todo.sum()), codes[todo][:20])
    print("on a road, in something built, with a tree or post in it, under a mapped roof: before", hit(old), "now", hit(new[size >= 0]))
    seat = off + np.where(thin, NARROW, DEEP) * .36
    screens = box(bx + left[:, 0] * seat + ahead[:, 0] * along, by + left[:, 1] * seat + ahead[:, 1] * along, heading, np.where(size > 0, np.array(LONG)[np.maximum(size, 0)], .1)[:, None], np.where(thin, NARROW, DEEP)[:, None] * .25)
    print("shelters with a path through the seats", len(np.unique(paths.query(screens[size > 0], predicate="intersects")[0])))
    print("without a roof though one is mapped", int(((size <= 0) & np.isin(codes, list(some))).sum()), "moved along", int((along != 0).sum()))
    # The pole with the services stands past the far end of the roof. Where a covered walkway is over it, at the other end, or it is a low one
    cover = [STRtree(np.concatenate([*spans("linkways", lambda s: 1.4), *spans("walkways", lambda s: s["p_w"] / 40 + .2)])), STRtree(b["geom"][(b["base"] < 5) & (b["top"] > 1)])]

    def under(end):
        a, o = along + end * (np.array(LONG)[np.maximum(size, 0)] / 2 + .45), off - 1.1 * np.where(thin, NARROW / DEEP, 1)
        spot = shapely.buffer(shapely.points(np.stack([bx, by], -1) + ahead * a[:, None] + left * o[:, None]), .35)
        return np.isin(np.arange(len(rows)), np.concatenate([t.query(spot, predicate="intersects")[0] for t in cover])) & (size > 0)

    post = np.where(under(1), np.where(under(-1), 2, 1), 0)
    print("poles at the other end", int((post == 1).sum()), "low poles", int((post == 2).sum()))
    # Size (-1 for none), metres along the road, metres from its middle, 1 for a narrow one, and the pole. Zeros at the end are left out
    out = {c: [int(k), round(float(a), 1), round(float(o), 2)] + ([int(t), int(p)] if p else [1] * bool(t)) for c, k, a, o, t, p in zip(codes, size, along, off, thin, post)}
    write(out)


# Read from a photo, because LTA's record has no number for the stop
SEEN = {"67799": "B02B"}


def write(places):
    """Adds the number that stands on the roof beside the name of the road, such as B08, where LTA's record has a proper one."""
    rows = [f["properties"] for f in json.loads((RAW / "lta_bus_stop.geojson").read_text())["features"]]
    number = {r["BUS_STOP_NUM"]: r["BUS_ROOF_NUM"] for r in rows if re.fullmatch(r"B\d\d[A-Z]?", r["BUS_ROOF_NUM"] or "")} | SEEN
    out = {c: (p + [0] * (5 - len(p)) + [number[c]] if c in number and p[0] > 0 else p) for c, p in places.items()}
    print("roofs with a number", sum(len(p) == 6 for p in out.values()), "of", sum(p[0] > 0 for p in out.values()))
    (PUBLIC / "bus/shelters.json").write_text(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    if sys.argv[1:] == ["numbers"]:
        kept = json.loads((PUBLIC / "bus/shelters.json").read_text())
        write({c: p[:4] if len(p) > 5 and not p[4] and p[3] else p[:3] if len(p) > 5 and not p[4] else p[:5] for c, p in kept.items()})
    else:
        main()
