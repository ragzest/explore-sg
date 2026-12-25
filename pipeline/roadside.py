"""Lamp posts, traffic lights, road signs, words on the road and guard rails, one file per tile.
Usage, after streets.py: python pipeline/roadside.py

LTA surveyed where each one stands and which way it faces. Estimated: heights, which posts carry which signs when they
stand close together, the names on street signs (the nearest mapped road), and how lights are timed.
"""
import collections
import json

import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely.strtree import STRtree

from config import OUT, TILE_M
from container import pack
from decks import raised
from roads import geojson, pieces

SCALE = 40
SIGNALS = {"Ground Signal": 0, "Ground Signal (with Green Man +)": 0, "Miniature Ground Signal": 0, "Pedestrian Signal": 1,
           "Pedestrian Signal with Intergrated Count Down Timer": 1, "Bicycle Crossing Signal": 1, "Overhead Signal": 2, "RAG": 2,
           "Ovelhead Signal Centre Median": 2, "Green Filter Arrow Signal": 3, "Beacon": 4}
# These are recorded a quarter turn from the way they face; found by comparing them with the lane arrows nearby
QUARTER_SIGNAL, QUARTER_SIGN = {2, 3}, {4006, 4028}
SKIP_SIGN = {3312}           # indicators on tunnel roofs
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


def signals():
    """Every traffic light: position, kind, the way it faces, its junction and the phase it runs in."""
    rows, g = geojson("lta_signal")
    kind = np.array([SIGNALS.get(r["TYP_NAM"], -1) for r in rows])
    keep = kind >= 0
    xy, kind = shapely.get_coordinates(g)[keep], kind[keep]
    face = unit(field(rows, "BEARG_NUM")[keep] - np.where(np.isin(kind, list(QUARTER_SIGNAL)), 90, 0))
    junction = groups(xy, 32)
    first = np.zeros((junction.max() + 1, 2))
    for i in np.flatnonzero(kind == 0)[::-1]:
        first[junction[i]] = face[i]
    phase = (np.abs((face * first[junction]).sum(1)) < 0.7).astype(int)
    return xy, kind, face, junction % 65521, phase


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
    name = np.full(len(xy), None, object)
    street = np.flatnonzero(np.isin(code, [6001, 6002, 6003, 6004]))
    named = Near([p for p in ps if p["name"]])
    row, _, way, _ = named(xy[street], 25)
    for i, r in zip(street, row):
        name[i] = named.rows[r]["name"] if r >= 0 else None
    # A name plate runs along the street it names
    face[street] = np.where((row >= 0)[:, None], np.column_stack([-way[:, 1], way[:, 0]]), face[street])
    keep = slot < 4
    out["i"] = dict(xy=xy[keep], turn=turn(face[keep]), code=code[keep], slot=slot[keep], name=name[keep], up=up(xy[keep]))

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

    _, rails = geojson("lta_guardrail")
    rails = shapely.simplify(shapely.get_parts(rails), 0.05)
    middle = shapely.get_coordinates(shapely.line_interpolate_point(rails, 0.5, normalized=True))
    out["r"] = dict(xy=middle, up=up(middle))

    folder = OUT / "roadside"
    folder.mkdir(exist_ok=True)
    streets = json.loads((OUT / "streets" / "index.json").read_text())
    tiles = {k: np.floor(v["xy"] / TILE_M).astype(int) for k, v in out.items()}
    kinds = {"turn": "i2", "kind": "u1", "up": "u1", "phase": "u1", "group": "u2", "code": "u2", "slot": "u1", "name": "u2"}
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
