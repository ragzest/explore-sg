"""Lamp posts, traffic lights, road signs, words on the road and guard rails, one file per tile.
Usage, after build.py and streets.py: python pipeline/roadside.py

LTA surveyed where each one stands and which way it faces. Estimated: heights, which posts carry which signs when they
stand close together, the names on street signs (the nearest mapped road), and how lights are timed.
"""
import collections
import itertools
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely.strtree import STRtree

from config import OUT, TILE_M
from container import pack
from decks import raised
from roads import geojson, pieces

sys.path.append(str(Path(__file__).resolve().parent / "city"))
from placement import footpaths  # noqa: E402
from space import Space  # noqa: E402
from streets import heading  # noqa: E402

SCALE = 40
SIGNALS = {"Ground Signal": 0, "Ground Signal (with Green Man +)": 0, "Miniature Ground Signal": 0, "Pedestrian Signal": 1,
           "Pedestrian Signal with Intergrated Count Down Timer": 1, "Bicycle Crossing Signal": 1, "Overhead Signal": 2, "RAG": 2,
           "Ovelhead Signal Centre Median": 2, "Green Filter Arrow Signal": 3, "Beacon": 4}
# These are recorded a quarter turn from the way they face; found by comparing them with the lane arrows nearby
QUARTER_SIGNAL, QUARTER_SIGN = {2, 3}, {4006, 4028}
SKIP_SIGN = {3312}           # indicators on tunnel roofs
OVERHEAD = {1007, 2031, 3411}        # height limits and lane signs, which hang over the road
WORDS = {"X-ING", "SLOW", "AHEAD", "HUMP", "HUMPS", "STRIPS", "SCHOOL", "STOP", "BUS", "TAXI", "BAY", "PICK", "UP", "PICK-UP", "DOWN", "ONLY", "CAR",
         "40", "50", "60", "70", "80", "90", "PIE", "TPE", "CTE", "KPE", "MCE", "BKE", "SLE", "AYE", "ECP", "KJE", "CITY", "TUAS", "A'PORT",
         "S'GOON", "CHANGI", "YCK", "RD", "NO", "PARKING", "LOOK LEFT RIGHT ARROW", "LOOK LEFT/RIGHT"}


def groups(xy, reach):
    """A number for each point; points within `reach` metres of one another share it."""
    pt = shapely.points(xy)
    a, b = STRtree(pt).query(pt, predicate="dwithin", distance=reach)
    return connected_components(coo_matrix((np.ones(len(a), bool), (a, b)), (len(xy), len(xy))), directed=False)[1]


class Near:
    """The nearest of a set of roads, with its direction there."""

    def __init__(self, rows):
        self.rows, self.tree = rows, STRtree(np.array([r["geom"] for r in rows], object))

    def __call__(self, xy, reach):
        """(row, distance, unit direction, nearest point) per point; row is -1 when nothing is within reach."""
        pt = shapely.points(xy)
        (i, j), d = self.tree.query_nearest(pt, max_distance=reach, return_distance=True, all_matches=False)
        row, far = np.full(len(xy), -1), np.full(len(xy), np.inf)
        row[i], far[i] = j, d
        way, foot = np.zeros((len(xy), 2)), np.array(xy, float)
        line = self.tree.geometries[j]
        s = shapely.line_locate_point(line, pt[i])
        size = shapely.length(line)
        a = shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(s - 1, 0, size)))
        b = shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(s + 1, 0, size)))
        way[i] = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
        foot[i] = shapely.get_coordinates(shapely.line_interpolate_point(line, s))
        return row, far, way, foot


def lefthand(rows, row, way, foot, xy):
    """Which way traffic drives past each point: along a one-way road, or on the left of a two-way one."""
    one = np.array([r["oneway"] for r in rows])[row]
    side = way[:, 0] * (xy - foot)[:, 1] - way[:, 1] * (xy - foot)[:, 0]
    return np.where((one | (side > 0))[:, None], way, -way)


def unit(degrees):
    a = np.radians(degrees)
    return np.column_stack([np.sin(a), np.cos(a)])


def turn(v):
    return np.rint(np.arctan2(v[:, 0], v[:, 1]) * 1000).astype(int)


def field(rows, name):
    return np.array([float(r[name] or 0) for r in rows])


def phases(face, driving):
    """The phase of each light at one junction, from the way they face in degrees. Opposite approaches run together.

    0 and 1 take turns where two roads cross. Where three do, or one joins at a sharp angle, there are three: 2, 3 and 4.
    """
    axis, seen = np.exp(2j * np.radians(face)), np.exp(2j * np.radians(face[driving] if driving.any() else face))
    apart = lambda a, b: np.abs(np.angle(a * np.conj(b), deg=True)) / 2
    best = {}
    for n in (1, 2, 3):
        # Start from every set of lights that differ, then settle on the middle of each cluster
        for start in itertools.combinations(np.unique(np.round(seen, 2)), n):
            mid = np.array(start)
            for _ in range(4):
                near = apart(seen[:, None], mid).argmin(1)
                sums = np.array([seen[near == k].sum() for k in range(n)])
                mid = np.where(np.abs(sums) > 1e-6, sums / np.maximum(np.abs(sums), 1e-6), mid)
            off = apart(seen[:, None], mid)
            cost = (np.minimum(off.min(1), 30) ** 2).sum()
            if n not in best or cost < best[n][0]:
                best[n] = cost, mid, np.bincount(off.argmin(1), minlength=n)
    if 3 in best:
        cost, mid, many = best[3]
        if min(apart(a, b) for a, b in itertools.combinations(mid, 2)) > 22 and many.min() > 2:
            return 2 + apart(axis[:, None], mid).argmin(1)
    mid = best.get(2, best[1])[1]
    if len(mid) > 1 and apart(mid[0], mid[1]) > 35:
        return apart(axis[:, None], mid).argmin(1)
    mid = best[1][1]
    return (apart(axis[:, None], mid)[:, 0] > 45).astype(int)


def signals():
    """Every traffic light: position, kind, the way it faces, its junction and the phase it runs in."""
    rows, g = geojson("lta_signal")
    kind = np.array([SIGNALS.get(r["TYP_NAM"], -1) for r in rows])
    keep = kind >= 0
    xy, kind = shapely.get_coordinates(g)[keep], kind[keep]
    face = unit(field(rows, "BEARG_NUM")[keep] - np.where(np.isin(kind, list(QUARTER_SIGNAL)), 90, 0))
    junction = groups(xy, 32)
    phase = np.zeros(len(xy), int)
    order = np.argsort(junction, kind="stable")
    for m in np.split(order, np.flatnonzero(np.diff(junction[order])) + 1):
        phase[m] = phases(np.degrees(np.arctan2(face[m, 0], face[m, 1])), kind[m] != 1)
    return xy, kind, face, junction % 65521, phase


def off_footpath(xy, space, near=.6, to=1.):
    """Posts that would stand in the middle of a footpath go to its side, `to` metres from the line people walk. The second value counts them.

    The posts are surveyed, but most footpaths come from a map that gives only their middle, often a metre out."""
    walk, kind = footpaths()
    walk = walk[kind == 0]
    tree, out = STRtree(walk), xy.copy()
    i, j = tree.query_nearest(shapely.points(xy), max_distance=near, all_matches=False)
    at, line = shapely.points(xy[i]), walk[j]
    d = shapely.line_locate_point(line, at)
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(d + e, 0, shapely.length(line)))) for e in (-.3, .3))
    way = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
    side, foot = np.column_stack([-way[:, 1], way[:, 0]]), shapely.get_coordinates(shapely.line_interpolate_point(line, d))
    first = np.where(((xy[i] - foot) * side).sum(1) < 0, -1, 1)
    todo = np.hypot(*way.T) > .5
    for turn in (first, -first):        # to the nearer side, or else to the other
        spot = foot + side * (turn * to)[:, None]
        good = todo & ~space.road(spot, .35) & ~space.built(spot, .3) & ~space.cycling(spot, .5) & (shapely.distance(shapely.points(spot), walk[tree.nearest(shapely.points(spot))]) > near)
        out[i[good]] = spot[good]
        todo &= ~good
    return out, int((np.hypot(*(out - xy).T) > 0).sum())


def main():
    every = [p for p in pieces() if p["cls"] <= 6]
    ps, tunnels = [p for p in every if not p["tunnel"]], Near([p for p in every if p["tunnel"]])
    main_roads, any_road = Near([p for p in ps if p["cls"] <= 5]), Near(ps)
    decks = Near([dict(geom=shapely.LineString(xy), oneway=p["oneway"], half=p["width"] / 2 + 3) for p, xy, lift in raised() if p["bridge"] or p["level"] > 0])
    half = np.array([r["half"] for r in decks.rows])
    flat = Near([p for p in ps if not p["bridge"] and p["level"] <= 0 and p["cls"] <= 5])

    def up(xy, way=None):
        """True for things that stand on a flyover and not on a road below it."""
        row, d, along, _ = decks(xy, 20)
        on = (row >= 0) & (d < half[row])
        low = flat(xy, 14)[1] < d
        if way is not None:
            on &= np.abs((along * way).sum(1)) > 0.8
        return on & ~low

    width = np.array([p["width"] / 2 for p in any_road.rows])

    def below(xy):
        """True for things in a tunnel, away from any road one can see."""
        row, d = any_road(xy, 30)[:2]
        return (tunnels(xy, 14)[0] >= 0) & ((row < 0) | (d > width[row] + 6))

    out = {}
    # Lamp posts lean over the nearest road; one between two carriageways has an arm for each
    _, g = geojson("lta_lamp")
    xy = shapely.get_coordinates(g)
    row, d, way, foot = main_roads(xy, 30)
    cls = np.array([p["cls"] for p in main_roads.rows])[row]
    to = foot - xy
    near = np.hypot(*to.T)
    to = np.where((near < 0.5)[:, None], np.column_stack([-way[:, 1], way[:, 0]]), to / np.maximum(near, 1e-6)[:, None])
    other = main_roads(xy - to * 9, 6)
    double = (cls <= 3) & (other[0] >= 0) & (other[0] != row) & (((other[3] - xy) * to).sum(1) < -3)
    kind = np.where(row < 0, 0, np.where(cls <= 4, np.where(double, 2, 1), 0))
    out["l"] = dict(xy=xy, turn=turn(to), kind=kind, up=up(xy))

    # Traffic lights: one post for the lights that stand together, an arm for those that hang over the road
    xy, kind, face, junction, phase = signals()
    row, _, way, foot = main_roads(xy, 25)
    # Overhead lights hang from a post on the left of their traffic
    out_ = xy - foot
    away = np.where((np.hypot(*out_.T) < 0.5)[:, None], np.column_stack([-way[:, 1], way[:, 0]]), out_ / np.maximum(np.hypot(*out_.T), 1e-6)[:, None])
    posts = STRtree(shapely.points(xy[kind == 0]))
    base = xy.copy()
    for i in np.flatnonzero(kind == 2):
        near = posts.query(shapely.Point(xy[i]), predicate="dwithin", distance=9)
        spots = shapely.get_coordinates(posts.geometries[near])
        spots = spots[np.hypot(*(spots - xy[i]).T) > 1.5] if len(spots) else spots
        base[i] = spots[np.hypot(*(spots - xy[i]).T).argmin()] if len(spots) else xy[i] + away[i] * 4
    out["s"] = dict(xy=xy, base=base, turn=turn(face), kind=kind, phase=phase, group=junction, up=up(xy))

    # Signs. Those within half a metre share a post and are stacked, the largest number of the code lowest
    rows, g = geojson("lta_sign")
    code = np.array([int(r["TYP_NAM"]) if str(r["TYP_NAM"]).isdigit() else 0 for r in rows])
    keep = (code > 0) & ~np.isin(code, list(SKIP_SIGN))
    xy, code, bearing = shapely.get_coordinates(g)[keep], code[keep], field(rows, "BEARG_NUM")[keep]
    keep = ~below(xy)
    xy, code, bearing = xy[keep], code[keep], bearing[keep]
    face = unit(bearing - np.where(np.isin(code, list(QUARTER_SIGN)), 90, 0))
    post = groups(xy, 0.5)
    order = np.lexsort([code, post])
    slot = np.zeros(len(xy), int)
    run = np.r_[0, np.flatnonzero(np.diff(post[order])) + 1]
    slot[order] = np.arange(len(xy)) - np.repeat(run, np.diff(np.r_[run, len(xy)]))
    # Signs on one post move together
    shared = xy[np.unique(post, return_index=True)[1]][post]
    name = np.full(len(xy), None, object)
    street = np.flatnonzero(np.isin(code, [6001, 6002, 6003, 6004]))
    named = Near([p for p in ps if p["name"]])
    row, _, way, _ = named(xy[street], 25)
    for i, r in zip(street, row):
        name[i] = named.rows[r]["name"] if r >= 0 else None
    # A name plate runs along the street it names
    face[street] = np.where((row >= 0)[:, None], np.column_stack([-way[:, 1], way[:, 0]]), face[street])
    # It is held at one end, so it reaches to the side where the nearest road is farther off
    tip = lambda way: any_road(xy[street] + np.column_stack([face[street][:, 1], -face[street][:, 0]]) * way * 1.6, 60)[1]
    face[street] = np.where((tip(1) < tip(-1))[:, None], -face[street], face[street])
    keep = slot < 4
    out["i"] = dict(xy=xy[keep], base=shared[keep], turn=turn(face[keep]), code=code[keep], slot=slot[keep], name=name[keep], up=up(xy[keep]))
    # Signs over the road hang from the flyover, footbridge or gantry they were surveyed at, or from an arm with a post at the kerb
    _, spans = geojson("lta_bridge")
    v = out["i"]
    held = np.zeros(len(v["code"]), bool)
    held[STRtree(shapely.points(v["xy"])).query(spans, predicate="dwithin", distance=4)[1]] = True
    v["hang"] = np.where(np.isin(v["code"], list(OVERHEAD)), np.where(held | v["up"], 1, 2), 0)

    # Words on the road read the way the traffic runs
    rows, g = geojson("lta_word")
    text = np.array([str(r["DESC_CD"]) for r in rows])
    keep = np.isin(text, list(WORDS))
    xy, text = shapely.get_coordinates(g)[keep], text[keep]
    row, _, way, foot = any_road(xy, 20)
    keep = (row >= 0) & ~below(xy)
    xy, text, row, way, foot = (a[keep] for a in (xy, text, row, way, foot))
    way = lefthand(any_road.rows, row, way, foot, xy)
    text = np.where(np.char.startswith(text, "LOOK"), "LOOK", text)
    out["w"] = dict(xy=xy, turn=turn(way), name=text.astype(object), up=up(xy, way))

    # Nothing stands on the asphalt, on a cycling path or in a building. What cannot step aside was surveyed before the road changed, or hangs
    # from a gantry that is not in the data, so it is left out
    space, moved, gone, aside = Space(), collections.Counter(), collections.Counter(), {}
    for k, at, most in (("l", "xy", 3.2), ("s", "base", 8), ("i", "base", 3.2)):
        v = out[k]
        spot, to = np.unique(np.round(v[at], 1) if k != "i" else np.column_stack([v[at], v["hang"]]), axis=0, return_inverse=True)
        to = to.ravel()
        free, ok = space.clear(spot[:, :2], most if k != "i" else np.where(spot[:, 2] == 2, 12, most), paths=True)
        free, aside[k] = off_footpath(free, space)
        still = v["up"] | (v["hang"] == 1 if k == "i" else False)
        ok, step = ok[to] | still, np.where(still[:, None], 0, (free - spot[:, :2])[to])
        moved[k], gone[k] = int((np.hypot(*step.T) > 0).sum()), int((~ok).sum())
        # A light over the road stays where it is and only its post moves
        fixed = (v["kind"] == 2) if k == "s" else (v["hang"] > 0) if k == "i" else np.zeros(len(ok), bool)
        v["xy"] = np.where(fixed[:, None], v["xy"], v["xy"] + step)
        if k != "l":
            v["base"] = v["base"] + step
            if k == "i":      # one surveyed beside the road stands on a post like any other
                v["hang"] = np.where((v["hang"] == 2) & (np.hypot(*(v["base"] - v["xy"]).T) < .5), 0, v["hang"])
        out[k] = {f: a[ok] for f, a in v.items()}
    print("moved beside the road:", dict(moved), "left out:", dict(gone), "to the side of a footpath:", aside)

    _, rails = geojson("lta_guardrail")
    rails = shapely.simplify(shapely.get_parts(rails), 0.05)
    middle = shapely.get_coordinates(shapely.line_interpolate_point(rails, 0.5, normalized=True))
    # A rail runs along its own road, so one that crosses a flyover belongs to the road below. It counts as up there when most of it is
    xy, of = shapely.get_coordinates(rails, return_index=True)
    leg = np.diff(xy, axis=0) * (of[1:] == of[:-1])[:, None]
    size, axis = np.hypot(*leg.T), np.zeros(len(rails), complex)
    np.add.at(axis, of[1:], size * np.exp(2j * np.arctan2(leg[:, 1], leg[:, 0])))
    along = np.column_stack([np.cos(np.angle(axis) / 2), np.sin(np.angle(axis) / 2)])
    on = [up(shapely.get_coordinates(shapely.line_interpolate_point(rails, f, normalized=True)), along) for f in (.1, .3, .5, .7, .9)]
    high = np.sum(on, 0) > 2
    # A rail that was surveyed before the road went there ends at both sides of it
    i, j = flat.tree.query(rails, predicate="crosses")
    gate = {}
    for a, b in zip(i, j):
        road, half_ = flat.rows[b]["geom"], flat.rows[b]["width"] / 2 + .5
        for p in shapely.get_parts(shapely.intersection(rails[a], road)):
            # One that runs along the road and only touches the line drawn for it stays
            u, v = (heading(g, p.coords[0]) for g in (rails[a], road))
            if not high[a] and p.geom_type == "Point" and abs(u @ v) < .8:
                gate.setdefault(a, []).append(shapely.intersection(shapely.buffer(road, half_, cap_style="flat"), p.buffer(half_ * 1.8)))
    left = [shapely.get_parts(shapely.difference(g, shapely.union_all(gate[a]))) if a in gate else [g] for a, g in enumerate(rails)]
    left = [[q for q in part if q.length > 2] for part in left]
    print(f"{len(gate)} guard rails opened where a road runs through, {sum(g.length for g in rails) - sum(q.length for part in left for q in part):.0f} m")
    high, rails = np.repeat(high, [len(part) for part in left]), np.array([q for part in left for q in part], object)
    middle = shapely.get_coordinates(shapely.line_interpolate_point(rails, 0.5, normalized=True))
    out["r"] = dict(xy=middle, up=high)

    folder = OUT / "roadside"
    folder.mkdir(exist_ok=True)
    streets = json.loads((OUT / "streets" / "index.json").read_text())
    tiles = {k: np.floor(v["xy"] / TILE_M).astype(int) for k, v in out.items()}
    kinds = {"turn": "i2", "kind": "u1", "up": "u1", "phase": "u1", "group": "u2", "code": "u2", "slot": "u1", "hang": "u1", "name": "u2"}
    size, count = 0, collections.Counter()
    for key in streets:
        tx, ty = map(int, key.split("_"))
        mid = np.array([tx + 0.5, ty + 0.5]) * TILE_M
        units = lambda a: np.clip(np.rint((a - mid) * SCALE), -32767, 32767).astype(int).ravel()
        names, s = {None: 0}, {}
        for k, v in out.items():
            pick = np.flatnonzero((tiles[k] == (tx, ty)).all(1))
            count[k] += len(pick)
            if k == "r":
                parts = [shapely.get_coordinates(rails[i]) for i in pick]
                s["r_xy"] = ("i2", units(np.concatenate(parts)) if parts else [])
                s["r_n"], s["r_up"] = ("u2", [len(p) for p in parts]), ("u1", v["up"][pick])
                continue
            for f, a in v.items():
                if f in ("xy", "base"):
                    s[f"{k}_{f}"] = ("i2", units(a[pick]))
                elif f == "name":
                    s[f"{k}_{f}"] = (kinds[f], [names.setdefault(n, len(names)) for n in a[pick]])
                else:
                    s[f"{k}_{f}"] = (kinds[f], a[pick].astype(int))
        s["names"] = ("u1", np.frombuffer("\n".join(n or "" for n in names).encode(), "u1"))
        path = folder / f"{key}.bin"
        path.write_bytes(pack(s))
        size += path.stat().st_size
    print(dict(count), size // 1000, "KB")


if __name__ == "__main__":
    main()
