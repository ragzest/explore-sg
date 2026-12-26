"""Where traffic drives: the lanes of every road in public/data/nav, and the stop lines at its traffic lights.
Usage, after pipeline/nav.py: python pipeline/city/traffic.py

Lanes are measured between LTA's lane markings and kerbs. Roads without markings get lanes of a usual width.
Every lane is then followed along the road, so that it stays on the drawn road surface, clear of kerbs, islands,
buildings and parking lots. Run it again after pipeline/streets.py and pipeline/build.py.
The items are the stop lines. Beside them, lanes_x_y.bin has one row per edge of the nav tile of the same name.
"""
import functools
import json
import multiprocessing

import numpy as np
import shapely
from PIL import Image, ImageDraw
from shapely.strtree import STRtree

from common import data_gov, open_data, publish
from config import OUT, OVERTURE_RELEASE, TILE_M
from container import unpack
from decks import kerbs, stations
from download import GOV
from lots import LOTS, outlines
from roads import geojson
from roadside import signals

CAR, FWD, BACK, BRIDGE = 1, 4, 8, 16
DIVIDERS = set("BCFMHDEIGKLO") | {"B1", "B2", "A1", "D1", "C1", "P", "Q", "Q1", "Q2", "N", "Y", "A6"}     # lines that run along a lane, the last ones beside bus lanes
MIDDLE = {"F", "D", "E", "H", "D1", "K"}                                # lines that part the two directions
REACH = 16
RANK = {"J": 0, "M": 1, "F": 1, "A4": 2}
USED = {"lta_lane.geojson": "LTA Lane Marking", "lta_kerb.geojson": "LTA Road Kerb Line", "lta_signal.geojson": "LTA Traffic Signal Aspect"}
# Where two roads meet according to OpenStreetMap
JUNCTIONS = [("Orchard Road and Scotts Road", 1.30508, 103.83177),
             ("Woodlands Avenue 2 and Avenue 5", 1.43801, 103.78677),
             ("Bedok North Avenue 1 and New Upper Changi Road", 1.32362, 103.92729),
             ("Tampines Avenue 4 and Avenue 5", 1.35174, 103.94147),
             ("Victoria Street and Bras Basah Road", 1.29598, 103.85196)]


def across(xy, tree, kinds):
    """For each station the (offset, is a middle line) of every line that crosses the road there; left is positive."""
    t = np.gradient(xy, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n = np.column_stack([-t[:, 1], t[:, 0]])
    rays = shapely.linestrings(np.stack([xy - n * REACH, xy + n * REACH], axis=1))
    out = [[] for _ in xy]
    q, hit = tree.query(rays, predicate="intersects")
    pt, at = shapely.get_coordinates(shapely.intersection(rays[q], tree.geometries[hit]), return_index=True)
    off = ((pt - xy[q[at]]) * n[q[at]]).sum(1)
    for i, o, k in zip(q[at], off, kinds[hit[at]]):
        out[i].append((o, k))
    return out


def lanes(xy, half, oneway):
    """Offsets of the lanes that run with the line and against it, left of the line positive."""
    seen, room = {}, []
    for row in across(xy, lanes.tree, lanes.kinds):
        kerb = [o for o, k in row if k >= 2]
        lo = max([o for o in kerb if o < -1], default=-half - 1)
        hi = min([o for o in kerb if o > 1], default=half + 1)
        marks = sorted({round(o, 1) for o, k in row if lo < o < hi and k < 2} | {lo, hi})
        room.append((lo, hi, any(k == 3 for _, k in row)))
        # Close pairs are one double line, or a line beside a kerb
        edges = [marks[0]]
        for m in marks[1:]:
            if m - edges[-1] > 1.6:
                edges.append(m)
            elif m == marks[-1]:
                edges[-1] = m
        split = min([o for o, k in row if k == 1 and abs(o) < 3.5], key=abs, default=0)
        got = [((a + b) / 2, b - a) for a, b in zip(edges, edges[1:]) if 2.3 <= b - a <= 5.6]
        if not got:
            continue
        ahead = tuple(m for m, _ in got if oneway or m > split)
        back = () if oneway else tuple(m for m, _ in got if m <= split)
        if ahead and (oneway or back):
            seen.setdefault((len(ahead), len(back)), []).append(ahead + back)
    if not seen:
        lined = [(lo, hi) for lo, hi, lots in room if lots]
        if len(lined) > .3 * len(room):
            # Unmarked, with parking along it: what is left between the lots and the far kerb
            lo, hi = np.median(lined, axis=0)
            if oneway:
                n = max(1, round((hi - lo) / 3.6))
                return [hi - (i + .5) * (hi - lo) / n for i in range(n)], [], False
            return [lo + .74 * (hi - lo)], [lo + .26 * (hi - lo)], False
        if oneway:
            n = max(1, round(2 * half / 3.4))
            return [half - (i + 0.5) * 2 * half / n for i in range(n)], [], False
        n = max(1, round(half / 3.4))
        side = [half - (i + 0.5) * half / n for i in range(n)]
        return side, [-s for s in side], False
    (n, _), rows = max(seen.items(), key=lambda kv: len(kv[1]))
    mid = np.median(np.array(rows), axis=0)
    return sorted(mid[:n].tolist(), reverse=True), sorted(mid[n:].tolist()), True


CELL, RIM, SPAN = .25, 40, 18            # metres: one square of the map of the road, its margin, how far to look sideways


@functools.lru_cache(20)
def shapes(tx, ty):
    """Rings in scene metres of the road surface and the buildings on the ground in a tile."""
    out, c = {"road": [], "built": []}, (np.array([tx, ty]) + .5) * TILE_M

    def rings(s, p, scale, keep, into):
        xy = np.split(s[p + "_xy"].reshape(-1, 2) * scale + c, np.cumsum(s[p + "_n"])[:-1])
        for i, (to, n) in enumerate(zip(np.cumsum(s[p + "_rings"]), s[p + "_rings"])):
            if keep[i]:
                into.append(xy[to - n:to])
    f = OUT / "streets" / f"{tx}_{ty}.bin"
    if f.exists():
        _, s = unpack(f.read_bytes())
        if len(s["a_rings"]):
            rings(s, "a", 1 / 40, np.ones(len(s["a_rings"]), bool), out["road"])
    if (tx, ty) in tile_ids():
        _, s = unpack((OUT / "tiles" / f"{tile_ids()[tx, ty]}.bin").read_bytes())
        if len(s["b_rings"]):
            rings(s, "b", .1, s["b_base"] == 0, out["built"])
    return out


@functools.lru_cache(1)
def tile_ids():
    return {(t[0], t[1]): i for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"])}


def free(low, high):
    """A map of the ground between two corners: 1 where a wheel may go, 2 where a building stands on the road, 3 for a parking lot."""
    origin, side = low - RIM, np.ceil((high - low + 2 * RIM) / CELL).astype(int)
    img = Image.new("L", tuple(side.tolist()))
    pen = ImageDraw.Draw(img)
    # Buildings are kept in the tile of their middle, so those of the tiles around count too
    (a, b), (c, d) = np.floor(low / TILE_M).astype(int) - 1, np.ceil(high / TILE_M).astype(int) + 1
    near = [shapes(i, j) for i in range(a, c) for j in range(b, d)]

    def fill(kind, value):
        found = []
        for t in near:
            for ring in t[kind]:
                q = (ring[0] - origin) / CELL
                if (q.max(0) > 0).all() and (q.min(0) < side).all():
                    found.append((np.ptp(q, axis=0).prod(), ring))
        for _, ring in sorted(found, key=lambda f: -f[0]):
            for k, part in enumerate(ring):
                pen.polygon([tuple(v) for v in (part - origin) / CELL], fill=0 if k else value)
    fill("road", 1)
    road = np.asarray(img).copy()
    img.paste(0, (0, 0, *img.size))
    fill("built", 1)
    road[(np.asarray(img) > 0) & (road > 0)] = 2
    img.paste(0, (0, 0, *img.size))
    for k in free.lots.query(shapely.box(*origin, *(origin + side * CELL))):
        pen.polygon([tuple(v) for v in (shapely.get_coordinates(free.lots.geometries[k]) - origin) / CELL], fill=1)
    road[(np.asarray(img) > 0) & (road == 1)] = 3
    return road, origin


def every_road(keys):
    """Short pieces of all car roads, to tell which side of the road belongs to which mapped line."""
    seg, road, half, level = [], [], [], []
    for key in keys:
        _, s = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
        pts = s["e_xy"].reshape(-1, 2) / 10 + (np.array([int(v) for v in key.split("_")]) + .5) * TILE_M
        first = np.r_[0, np.cumsum(s["e_n"])]
        for i in np.flatnonzero((s["e_flags"] & CAR) > 0):
            p = pts[first[i]:first[i + 1]]
            seg.append(np.stack([p[:-1], p[1:]], 1))
            road += [f"{key}:{i}"] * (len(p) - 1)
            half += [s["e_half"][i] / 10] * (len(p) - 1)
            level += [s["e_level"][i]] * (len(p) - 1)
    seg = np.concatenate(seg)
    share.tree, share.road, share.half, share.level = STRtree(shapely.linestrings(seg)), np.array(road), np.array(half), np.array(level)
    share.way = seg[:, 1] - seg[:, 0]
    share.way /= np.maximum(np.hypot(*share.way.T), 1e-6)[:, None]


def share(xy, road, half, level):
    """How far a road reaches to its right and left before the ground belongs to another road beside it."""
    t = np.gradient(xy, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n = np.column_stack([-t[:, 1], t[:, 0]])
    out = np.tile([-99., 99.], (len(xy), 1))
    q, hit = share.tree.query(shapely.linestrings(np.stack([xy - n * 25, xy + n * 25], axis=1)), predicate="intersects")
    ok = (share.road[hit] != road) & (share.level[hit] == level) & (np.abs((share.way[hit] * t[q]).sum(1)) > .85)
    q, hit = q[ok], hit[ok]
    a = shapely.get_coordinates(share.tree.geometries[hit])[::2]
    w = share.way[hit]
    # Where the line across meets the other road
    d = ((a - xy[q])[:, 0] * w[:, 1] - (a - xy[q])[:, 1] * w[:, 0]) / (n[q][:, 0] * w[:, 1] - n[q][:, 1] * w[:, 0])
    for i, o, h in zip(q, d, share.half[hit]):
        if abs(o) > 3:
            m = o * half / max(half + h, .1)
            out[i, int(o > 0)] = max(out[i, 0], m) if o < 0 else min(out[i, 1], m)
    return out


def flyovers():
    """The deck that the app draws at every bridge and ramp, station by station."""
    _, s = unpack((OUT / "decks.bin").read_bytes())
    xy, n = s["d_xy"].reshape(-1, 2) / 10, s["d_n"].astype(int)
    first = np.cumsum(n) - n
    i = np.setdiff1d(np.arange(len(xy)), first + n - 1)
    onto.xy, onto.way = xy[i], xy[i + 1] - xy[i]
    onto.size = np.maximum(np.hypot(*onto.way.T), 1e-6)
    onto.way /= onto.size[:, None]
    onto.left, onto.right = ((s[k][i] / 10, s[k][i + 1] / 10) for k in ("d_left", "d_right"))
    onto.lift = s["d_lift"][i] / 100
    onto.open = np.repeat(s["d_open"], n)[i] == 1
    onto.tree = STRtree(shapely.linestrings(np.stack([xy[i], xy[i + 1]], axis=1)))


def onto(xy, t, bridge):
    """How far the deck under each point reaches to the right and left of it, between the parapets. NaN where no deck is."""
    out, near = np.full((len(xy), 2), np.nan), np.full(len(xy), np.inf)
    q, hit = onto.tree.query(shapely.points(xy), predicate="dwithin", distance=20)
    w, d = onto.way[hit], xy[q] - onto.xy[hit]
    along, off, same = (d * w).sum(1), w[:, 0] * d[:, 1] - w[:, 1] * d[:, 0], (w * t[q]).sum(1)
    r = np.clip(along / onto.size[hit], 0, 1)
    left, right = (a[hit] * (1 - r) + b[hit] * r for a, b in (onto.left, onto.right))
    ok = (along > -1) & (along < onto.size[hit] + 1) & (off < left) & (off > -right) & (np.abs(same) > .85) & (onto.open[hit] == bridge)
    order = np.lexsort([np.abs(off[ok]), q[ok]])
    for i, o, l, rt, s, h in zip(*(a[ok][order] for a in (q, off, left, right, same, onto.lift[hit]))):
        lo, hi = (-rt - o, l - o) if s > 0 else (o - l, o + rt)
        if near[i] == np.inf:
            near[i], out[i] = h, (lo, hi)
        elif abs(h - near[i]) < 1 and lo < out[i, 1] and hi > out[i, 0]:
            out[i] = min(lo, out[i, 0]), max(hi, out[i, 1])             # a slip road that joins at the same height
    return out


def follow(line, usual, field, origin, oneway, mine, bridge):
    """Offsets of the lanes at even steps along a road, one row per lane, and the metres of it that run through a building."""
    k = max(2, int(np.ceil(line.length / 6)) + 1)
    at = np.linspace(0, line.length, k)
    xy = shapely.get_coordinates(shapely.line_interpolate_point(line, at))
    t = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(at + 1.5, line.length))) - shapely.get_coordinates(shapely.line_interpolate_point(line, np.maximum(at - 1.5, 0)))
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n = np.column_stack([-t[:, 1], t[:, 0]])
    o = np.arange(-SPAN, SPAN + .01, CELL)
    cell = np.floor((xy[:, None] + n[:, None] * o[None, :, None] - origin) / CELL).astype(int)
    seen = field[np.clip(cell[..., 1], 0, field.shape[0] - 1), np.clip(cell[..., 0], 0, field.shape[1] - 1)]
    own, deck = share(xy, *mine), onto(xy, t, bridge)
    if bridge:
        seen = np.zeros_like(seen)                                      # the ground below
    seen = np.where((o[None] > own[:, :1]) & (o[None] < own[:, 1:]), seen, 0)
    marks = across(xy, lanes.tree, lanes.kinds)
    order = np.argsort(usual)
    want = np.asarray(usual, float)[order]
    out, room = np.tile(want, (k, 1)), np.full((k, len(want), 2), np.nan)
    inside = 0
    for i in range(k):
        edges = sorted(m for m, _ in marks[i])
        mid = np.array([(a + b) / 2 for a, b in zip(edges, edges[1:]) if 2.5 <= b - a <= 4.6])
        if len(mid):
            for j, w in enumerate(want):
                c = mid[np.abs(mid - w).argmin()]
                if abs(c - w) < 1.3:
                    out[i, j] = c
        for allowed in ((1,), (1, 3)):
            ok = np.isin(seen[i], allowed)
            step = np.flatnonzero(np.diff(np.r_[0, ok, 0]))
            runs = [(o[a] - CELL / 2, o[b - 1] + CELL / 2) for a, b in zip(step[::2], step[1::2]) if (b - a) * CELL >= 2.4]
            if runs:
                break
        if not np.isnan(deck[i, 0]):
            runs = [tuple(deck[i])]
        inside += any(seen[i, np.abs(o - w).argmin()] == 2 for w in want)
        if not runs:
            continue
        if oneway:                                                      # the mapped line is on the right side of every island
            aside = [max(a, -b, 0) for a, b in runs]
            if min(aside) < 2:
                runs = [runs[int(np.argmin(aside))]]
        for j in range(len(want)):
            gap = [max(a - out[i, j], out[i, j] - b, 0) for a, b in runs]
            if min(gap) < (12 if oneway else 5):
                room[i, j] = runs[int(np.argmin(gap))]
            else:                                                       # beside the road altogether: back onto what lies under the mapped line
                room[i, j] = next((r for r in runs if r[0] <= 0 <= r[1]), (np.nan, np.nan))
        keep(out[i], room[i], 1.25)
    for _ in range(2):
        p = np.pad(out, ((2, 2), (0, 0)), mode="edge")
        out = (p[:-4] + 2 * p[1:-3] + 3 * p[2:-2] + 2 * p[3:-1] + p[4:]) / 9
    for i in range(k):
        keep(out[i], room[i], 1.1)
    return out[:, np.argsort(order)].T, inside * line.length / k


def keep(p, room, rim):
    """Moves the lanes at one place, from right to left, into the room there is, and apart from each other."""
    for a in {tuple(r) for r in room if not np.isnan(r[0])}:
        j = np.flatnonzero((room == a).all(1))
        lo, hi, n = a[0] + rim, a[1] - rim, len(j)
        if hi < lo:
            lo = hi = (lo + hi) / 2
        apart = 2.6
        if (n - 1) * apart > hi - lo:
            p[j] = np.linspace(lo, hi, n) if n > 1 else (lo + hi) / 2
            continue
        q = np.clip(p[j], lo, hi)
        for i in range(1, n):
            q[i] = max(q[i], q[i - 1] + apart)
        q[-1] = min(q[-1], hi)
        for i in range(n - 2, -1, -1):
            q[i] = min(q[i], q[i + 1] - apart)
        p[j] = q


def stops(path, line, w):
    """Where traffic halts on a path: (metres along the line, point, direction, light). The best line at each light wins."""
    found = {}
    for j in cut.stops.query(path, predicate="intersects"):
        p = shapely.get_coordinates(shapely.intersection(path, cut.stops.geometries[j]))[0]
        near = cut.lights.query(shapely.Point(p), predicate="dwithin", distance=32)
        if not len(near):
            continue
        s = shapely.line_locate_point(path, shapely.Point(p))
        a, b = (shapely.get_coordinates(shapely.line_interpolate_point(path, v))[0] for v in (max(s - 2, 0), min(s + 2, path.length)))
        way = (b - a) * w / max(np.hypot(*(b - a)), 1e-6)
        c = shapely.get_coordinates(cut.stops.geometries[j])
        if abs((c[-1] - c[0]) @ way) > .6 * np.hypot(*(c[-1] - c[0])):
            continue                                                    # runs along the road
        good = near[(cut.face[near] @ way < -0.75) & ((cut.xy[near] - p) @ way > -4)]
        if not len(good):
            continue
        k = good[np.hypot(*(cut.xy[good] - p).T).argmin()]
        # A real stop line first, then the crossing lines, and of those the one reached first
        rank = (cut.rank[j], s * w)
        for old in [o for o in found if abs(o - s) < 25]:
            if found[old][0] <= rank:
                break
            del found[old]
        else:
            found[s] = (rank, p, way, k)
    return [(float(np.clip(shapely.line_locate_point(line, shapely.Point(p)), 0, line.length)), p, way, k) for _, p, way, k in found.values()]


def cut(key):
    tx, ty = map(int, key.split("_"))
    _, s = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
    centre = np.array([tx + 0.5, ty + 0.5]) * TILE_M
    pts = s["e_xy"].reshape(-1, 2) / 10 + centre
    spots, halts = [], []
    corner = np.array([tx, ty]) * TILE_M
    whole = free(corner, corner + TILE_M)
    out = {k: [] for k in ("n", "k", "off", "stop_e", "stop_at", "stop_way", "stop_group", "stop_phase")}
    at, known, km = 0, 0.0, 0.0
    for i, n in enumerate(s["e_n"]):
        raw = pts[at:at + n]
        at += int(n)
        flags, cls = int(s["e_flags"][i]), int(s["e_cls"][i])
        line = shapely.LineString(raw)
        if not flags & CAR or line.length < 1:
            out["n"] += [0, 0]
            out["k"].append(0)
            continue
        oneway, up = not flags & BACK, bool(flags & BRIDGE or s["e_level"][i] > 5)     # level 5 is the street
        xy = stations(line, 8)
        ahead, back, real = lanes(xy, s["e_half"][i] / 10, oneway)
        name = f"{key}:{i}"
        if len(xy) > 1:
            # Lanes past the middle between this road and the one beside it belong to that one
            half = float(s["e_half"][i]) / 10
            lo, hi = np.median(share(xy, name, half, s["e_level"][i]), axis=0)
            many, ahead, back = len(ahead), [o for o in ahead if lo < o < hi], [o for o in back if lo < o < hi]
            if many and not ahead:
                ahead = [(max(lo, -half) + min(hi, half)) / 2 if oneway else min(1.5, hi / 2)]
            if not oneway and not back:
                back = [max(-1.5, lo / 2)]
        if cls <= 5:
            km += line.length
            known += line.length * real
        # A long road leaves its tile. Beyond the rim it needs a map of its own
        inner = (raw.min(0) > corner - RIM + SPAN).all() and (raw.max(0) < corner + TILE_M + RIM - SPAN).all()
        field, origin = whole if inner else free(raw.min(0), raw.max(0))
        paths, inside = follow(line, ahead + back, field, origin, oneway, (name, s["e_half"][i] / 10, s["e_level"][i]), up)
        if inside > 3 and cls >= 5 and not up:
            out["n"] += [0, 0]                                          # a driveway into a building
            out["k"].append(0)
            continue
        if np.ptp(paths, axis=1).max() < .3:
            paths = paths.mean(1, keepdims=True)
        paths = np.clip(np.rint(paths * 10), -127, 127).astype(int)
        out["n"] += [len(ahead), len(back)]
        out["k"].append(paths.shape[1])
        out["off"] += paths.ravel().tolist()
        mid = np.median(paths, axis=1) / 10
        ahead, back = mid[:len(ahead)].tolist(), mid[len(ahead):].tolist()
        # Lines across the lanes of either direction, where a light faces that traffic
        t = np.gradient(xy, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        for w, side in ((1, ahead), (-1, back)):
            if not side or s["e_level"][i] < 5:       # a light above a tunnel is not for those in it
                continue
            path = shapely.LineString(xy + np.column_stack([-t[:, 1], t[:, 0]]) * np.mean(side))
            halts += [(i, d, w, p, way, k) for d, p, way, k in stops(path, line, w)]
    # Past the first line of a junction nobody stops again, though the far lights face the same way
    for i, d, w, p, way, k in halts:
        behind = [(p - q) for _, _, _, q, to, o in halts if cut.group[o] == cut.group[k] and to @ way > .8]
        if any(4 < b @ way < 70 and abs(b[0] * way[1] - b[1] * way[0]) < 8 for b in behind):
            continue
        for name, v in (("e", i), ("at", round(d * 10)), ("way", int(w > 0)), ("group", cut.group[k]), ("phase", cut.phase[k])):
            out["stop_" + name].append(int(v))
        spots.append((*p, np.arctan2(*way)))
    kinds = dict(n="u1", k="u2", off="i1", stop_e="u2", stop_at="u2", stop_way="u1", stop_group="u2", stop_phase="u1")
    out["off"] = [o + 128 for o in out["off"]]
    kinds["off"] = "u1"
    return known, km, spots, {k: (kinds[k], v) for k, v in out.items()}


def main():
    rows, g = geojson("lta_lane")
    code = np.array([r["TYP_CD"] for r in rows])
    g, row = shapely.get_parts(g, return_index=True)
    code = code[row]
    along = np.isin(code, list(DIVIDERS))
    edge = np.concatenate(kerbs())
    # Traffic keeps out of the parking lots along the road, as if they were kerbs
    lots = shapely.get_exterior_ring(outlines()[0])
    lanes.tree = STRtree(np.concatenate([g[along], edge, lots]))
    free.lots = STRtree(outlines()[0])
    lanes.kinds = np.r_[np.isin(code[along], list(MIDDLE)).astype(int), np.full(len(edge), 2), np.full(len(lots), 3)]
    # LTA draws stop lines as J, but at many junctions as another solid line, or only the dots of the crossing
    cross = np.isin(code, list(RANK)) & (shapely.length(g) < 30) & (shapely.length(g) > 2)
    cut.stops, cut.rank = STRtree(g[cross]), np.array([RANK[c] for c in code[cross]])
    xy, kind, face, group, phase = signals()
    ground = np.isin(kind, [0, 2])
    cut.xy, cut.face, cut.group, cut.phase = xy[ground], face[ground], group[ground], phase[ground]
    cut.lights = STRtree(shapely.points(cut.xy))
    keys = json.loads((OUT / "nav" / "index.json").read_text())["tiles"]
    every_road(keys)
    flyovers()
    with multiprocessing.get_context("fork").Pool(4) as pool:
        known, km, spots, files = zip(*pool.map(cut, keys, chunksize=2))
    print(f"lanes measured on {sum(known) / sum(km):.0%} of {sum(km) / 1000:.0f} km")
    at = np.array([s for part in spots for s in part])
    sources = [open_data(name, "Land Transport Authority", GOV[f], data_gov(GOV[f], f)[1]) for f, name in USED.items()]
    sources.append(open_data("URA Parking Lot", "Urban Redevelopment Authority", LOTS, data_gov(LOTS, "ura_lots.geojson")[1]))
    publish(
        "traffic", "Moving traffic", at[:, :2], heading=at[:, 2] % (2 * np.pi), extra={f"lanes_{k}.bin": f for k, f in zip(keys, files)},
        sources=sources + [dict(name="Overture Maps transportation", publisher="OpenStreetMap contributors, Overture Maps Foundation", url="https://docs.overturemaps.org/attribution/", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])],
        measured="the lanes, the directions, the speed limits that are signed, and where the stop lines and traffic lights are",
        estimated="every vehicle, its colours and where it goes, the mix of vehicles, how busy a road is, when the lights change, and lanes on small roads without markings",
        checks=[dict(name=n, lat=lat, lon=lon, within=60, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in JUNCTIONS])


if __name__ == "__main__":
    main()
