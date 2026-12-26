"""What riders and drivers have under their wheels: decks, footbridges, streets and land, but never water or the gap beside a deck.

Usage: python pipeline/footing.py, after nav.py, decks.py, streets.py, and city/walkways.py and city/piers.py.

Reads only files that the app loads, and changes public/data/nav in place: the clear width of each road and path (e_half) ends
where the ground or the deck ends, or the asphalt of a street does, stretches that lie on open water are closed, paths that run along the edge of a canal are moved onto its bank, roads in a tunnel end at its walls, and paths over a bridge get its height.
Paths that run into the stairs, ramps, piers or lifts of a footbridge bend round them, or end there.
Two sections are added, with a tenth of a metre for every point of e_xy: e_room, the clear width to each side, and e_up, the height.
The number and order of the roads stay as they are, so what is made from them stays valid. Running it twice changes nothing more.
`python pipeline/footing.py slopes` takes only the paths at the slopes that lead up to bridges, that run into a part of a bridge, or whose deck has another height now, and moves no road. Use it when nothing but those changed.
"""
import collections
import json
import multiprocessing
import sys
from functools import cache

import numpy as np
import shapely
from shapely.strtree import STRtree

from config import OUT, TILE_M
from container import pack, unpack
from placement import BRIDGE, CITY, SLACK, base, files, firm, lines, metres_in, polygons, walls

RIDE = 3                       # e_flags of roads that anyone may use
STEP = .25                     # metres between two points that are looked at, across the road
SAME = 1.2                     # metres between two surfaces that count as one
EDGE = .15                     # metres of the edge of a deck or bank that are forgiven
REACH, SLOPE = 5, .4           # metres that a path may be moved to get off the water, and how fast it bends away
DRAIN = 3                      # metres of a drain that a path may cross without a deck. Such drains are lines in the map, and their width is an estimate
STAIRS = 2                     # bit of p_kind in city/walkways.py
APPROACH = 64                  # the same: a slope laid on the path that leads to a bridge
STEP_UP, HEAD = .5, 2.3        # metres. Whatever is between these heights above the wheels stops a rider, and stairs do from the first step. Low decks lie .4 above the water
POSTS = {16: .5, 32: 1.4}      # half the size of a pier and a lift tower, by the bit of p_kind in city/walkways.py
WALL_GAP = .3                  # metres that a vehicle keeps from the wall of a tunnel
CELL = .25                     # metres of a square in the map of the asphalt
KERB = .1                      # metres that a wheel keeps from the kerb
TAPER = .25                    # how fast the clear width of a street may change, so that nobody swerves for a bay or a kerb that steps out
ROOMY, LEAN = 1.8, .2          # metres of asphalt that a street needs on each side of its line, and how fast the line moves over to get them
LOOSE = .3                     # metres that the clear width of a street may differ from the kerb, to save points
WALL = -9                      # where a path that was moved would run into a building


@cache
def decks():
    """Pieces of the road bridges as drawn, with metres above the ground at both ends, direction, and whether they are open below."""
    _, s = unpack((OUT / "decks.bin").read_bytes())
    n = s["d_n"].astype(int)
    xy, of = s["d_xy"].reshape(-1, 2) / 10, np.repeat(np.arange(len(n)), n)
    first = np.cumsum(n) - n
    k = np.arange(len(xy))
    way = xy[np.minimum(k + 1, (first + n - 1)[of])] - xy[np.maximum(k - 1, first[of])]
    way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
    left = np.column_stack([-way[:, 1], way[:, 0]])
    a, b = xy + left * (s["d_left"] / 10)[:, None], xy - left * (s["d_right"] / 10)[:, None]
    i = np.flatnonzero(of[:-1] == of[1:])
    shape = shapely.make_valid(shapely.polygons(np.stack([a[i], a[i + 1], b[i + 1], b[i]], 1)))
    return surfaces(shape, xy[i], xy[i + 1], s["d_lift"][i] / 100, s["d_lift"][i + 1] / 100, s["d_open"][of[i]] == 1)


@cache
def footbridges():
    """The same for footbridges and low decks of the walkways part, without their stairs, piers and lifts."""
    got = []
    for at, s in files(CITY / "walkways"):
        use = (s["p_kind"] & 50) == 0
        mid, half = s["p_xy"].reshape(-1, 2) / 40 + at, np.column_stack([s["p_dx"], s["p_dy"]]) / 40
        got.append([v[use] for v in (mid - half, mid + half, s["p_za"] / 10, s["p_zb"] / 10, s["p_w"] / 20, (s["p_kind"] & APPROACH) > 0)])
    a, b, za, zb, half, slope = (np.concatenate(v) for v in zip(*got))
    # Square ends, so that two spans meet without a gap where a path bends
    shape = np.concatenate([shapely.buffer(shapely.linestrings(np.stack([a, b], 1))[half == h], h, cap_style="square") for h in np.unique(half)])
    order = np.concatenate([np.flatnonzero(half == h) for h in np.unique(half)])
    return surfaces(shape, a[order], b[order], za[order], zb[order], np.ones(len(a), bool)) | dict(slope=slope[order])


@cache
def hurdles():
    """What a footbridge puts in the way of those below it: its stairs, ramps and low spans, and then its piers and lift towers with their height."""
    made, stand, top = [], [], []
    for at, s in files(CITY / "walkways"):
        mid, half = s["p_xy"].reshape(-1, 2) / 40 + at, np.column_stack([s["p_dx"], s["p_dy"]]) / 40
        made.append((mid - half, mid + half, s["p_za"] / 10, s["p_zb"] / 10, s["p_w"] / 20, (s["p_kind"] & STAIRS) > 0)) if len(mid) else None
        for bit, size in POSTS.items():
            use = (s["p_kind"] & bit) > 0
            stand.append(shapely.buffer(shapely.points(mid[use]), size, quad_segs=2))
            top.append(s["p_za"][use] / 10)
    a, b, za, zb, half, stairs = (np.concatenate(v) for v in zip(*made))
    use = (np.hypot(*(b - a).T) > .01) & (np.minimum(za, zb) < HEAD) & (stairs | (np.maximum(za, zb) > STEP_UP))
    a, b, za, zb, half, stairs = (v[use] for v in (a, b, za, zb, half, stairs))
    shape = [shapely.buffer(shapely.linestrings([p, q]), h, cap_style="flat") for p, q, h in zip(a, b, half)]
    return surfaces(np.array(shape, object), a, b, za, zb, stairs), STRtree(np.concatenate(stand)), np.concatenate(top)


def barred(xy, up):
    """Would a rider `up` metres above the ground hit stairs, a ramp, a pier or a lift there?"""
    out, (low, stand, top) = np.zeros(len(xy), bool), hurdles()
    i, j, h = heights(low, xy)
    out[i[(h - up[i] > np.where(low["bridge"][j], .02, STEP_UP)) & (h - up[i] < HEAD)]] = True
    i, j = stand.query(shapely.points(xy), predicate="intersects")
    out[i[up[i] < top[j] - 1]] = True
    return out


@cache
def tubes():
    """Ramps and tunnels as drawn by city/tunnels.py: each piece of their middle, its direction, metres to the wall, and whether it has a roof."""
    s = unpack((CITY / "tunnels" / "roads.bin").read_bytes())[1]
    n = s["l_n"].astype(int)
    xy, of = s["l_xy"].reshape(-1, 2) / 10, np.repeat(np.arange(len(n)), n)
    i = np.flatnonzero(of[:-1] == of[1:])
    way = xy[i + 1] - xy[i]
    return STRtree(shapely.linestrings(np.stack([xy[i], xy[i + 1]], 1))), way / np.maximum(np.hypot(*way.T), 1e-6)[:, None], s["l_half"][of[i]] / 10, s["l_cover"][of[i]] > 0


def walled(xy, way, level, open_):
    """Metres to the wall of the ramp or tunnel that a road is in, and nan for all others, and where `open_` says so. As NetworkCourse.under in the app decides it."""
    tree, dirs, half, roof = tubes()
    i, j = tree.query(shapely.points(xy), predicate="dwithin", distance=1.2)
    ok = (np.abs((dirs[j] * way[i]).sum(1)) > .8) & ((level[i] < 0) | ~roof[j])
    out = np.full(len(xy), np.inf)
    np.minimum.at(out, i[ok], half[j[ok]] - WALL_GAP)
    return np.where(np.isfinite(out) & ~open_, out, np.nan)


def surfaces(shape, a, b, za, zb, bridge):
    way = b - a
    long = np.maximum(np.hypot(*way.T), 1e-6)
    return dict(tree=STRtree(shapely.buffer(shape, EDGE, quad_segs=1)), a=a, way=way / long[:, None], long=long, za=za, zb=zb, bridge=bridge)


def heights(s, xy):
    """(which point, which surface, metres above the ground) for every surface at each point."""
    i, j = s["tree"].query(shapely.points(xy), predicate="intersects")
    t = np.clip(((xy[i] - s["a"][j]) * s["way"][j]).sum(1) / s["long"][j], 0, 1)
    return i, j, s["za"][j] * (1 - t) + s["zb"][j] * t


@cache
def land():
    """Islands as drawn in the overview."""
    _, s = unpack((OUT / "overview.bin").read_bytes())
    g = polygons(s["a_xy"].reshape(-1, 2).astype(float), s["a_n"], s["a_rings"], np.zeros(2))
    return shapely.make_valid(g[s["a_kind"] == 0])


def cells(shapes, most=60):
    """The same area in pieces with few corners each, which makes looking up a point a thousand times faster."""
    out, todo = [], list(shapes)
    while todo:
        g = todo.pop()
        if g.geom_type != "Polygon":
            todo += [p for p in shapely.get_parts(g) if p.geom_type in ("Polygon", "MultiPolygon")]
        elif shapely.get_num_coordinates(g) <= most:
            out.append(g)
        else:
            a, b, c, d = g.bounds
            x, y = (a + c) / 2, (b + d) / 2
            todo += [shapely.clip_by_rect(g, *box) for box in (((a, b, x, d), (x, b, c, d)) if c - a > d - b else ((a, b, c, y), (a, y, c, d)))]
    return np.array(out, object)


@cache
def trees():
    """Land, open water, what covers it, and walls."""
    return [STRtree(cells(shapely.make_valid(g))) for g in (land(), base()[1], firm())] + [STRtree(walls())]


def dry(xy):
    """Is there ground at a point, or something on the ground that covers the water? The last metre before a bank is forgiven."""
    p = shapely.points(xy)
    hit = lambda tree, far=0: np.isin(np.arange(len(p)), tree.query(p, **(dict(predicate="dwithin", distance=far) if far else dict(predicate="intersects")))[0])
    ground, water, cover, _ = trees()
    return hit(ground) & ~hit(water) | hit(cover, EDGE)


def under_wheel(xy, up):
    """Does a point carry a wheel that is `up` metres above the ground?"""
    good = np.zeros(len(xy), bool)
    for s in (decks(), footbridges()):
        i, _, h = heights(s, xy)
        good[i[np.abs(h - up[i]) < SAME]] = True
    low = np.flatnonzero(~good & (up < SAME))
    good[low] = dry(xy[low])
    return good & ~barred(xy, up)


def sampled(line):
    """Points every 2 m along each line: (which line, metres along, position, direction)."""
    long = shapely.length(line)
    many = np.maximum(np.ceil(long / 2).astype(int), 1) + 1
    of = np.repeat(np.arange(len(line)), many)
    s = (np.arange(len(of)) - np.repeat(np.cumsum(many) - many, many)) / (many[of] - 1) * long[of]
    at = lambda t: shapely.get_coordinates(shapely.line_interpolate_point(line[of], np.clip(t, 0, long[of])))
    way = at(s + .2) - at(s - .2)
    return of, s, at(s), way / np.maximum(np.hypot(*way.T), 1e-6)[:, None]


def surface(xy, way, over, path, level):
    """Metres above the ground of the bridge that a road runs on: the one that points the same way and is nearest in level, as in Decks.at."""
    up, found = np.zeros(len(xy)), np.zeros(len(xy), bool)
    for s, use in ((footbridges(), path), (decks(), over)):
        k = np.flatnonzero(use & ~found)
        i, j, h = heights(s, xy[k])
        i = k[i]
        ok = (np.abs((s["way"][j] * way[i]).sum(1)) > .7) & (s["bridge"][j] | (h < SAME))
        if "slope" in s:
            ok &= over[i] | s["slope"][j]        # a path on the ground only goes up the slope that was laid on it
        i, h = i[ok], h[ok]
        order = np.lexsort((np.abs(h - 6.2 * np.maximum(level[i], 1)), i))
        first = order[np.unique(i[order], return_index=True)[1]]
        up[i[first]], found[i[first]] = h[first], True
    return up


def clear(*points):
    """clear_part() on four processors. The maps are read first, so that all four share them."""
    if len(points[0]) < 20000:
        return clear_part(points)
    trees(), decks(), footbridges(), hurdles()
    with multiprocessing.get_context("fork").Pool(4) as pool:
        return np.concatenate(pool.map(clear_part, list(zip(*(np.array_split(v, 32) for v in points))), chunksize=1))


def clear_part(points):
    """Metres to each side of each point that carry a wheel, up to `half`. -1 where the point itself does not."""
    xy, way, up, half = points
    side, out, going = np.column_stack([-way[:, 1], way[:, 0]]), np.full(len(xy), -1.), np.arange(len(xy))
    for d in np.arange(0, half.max() + STEP, STEP):
        for sign in (1, -1) if d else (1,):
            going = going[under_wheel(xy[going] + side[going] * d * sign, up[going])]
        out[going] = d
        going = going[d < half[going]]
        if not len(going):
            break
    return np.minimum(out, half)


@cache
def rings(key):
    """The asphalt of a tile as drawn: (size, outer ring and holes) of each piece."""
    f = OUT / "streets" / f"{key[0]}_{key[1]}.bin"
    if not f.exists():
        return []
    s = unpack(f.read_bytes())[1]
    parts = np.split(s["a_xy"].reshape(-1, 2) / 40 + (np.array(key) + .5) * TILE_M, np.cumsum(s["a_n"].astype(int))[:-1])
    last = np.cumsum(s["a_rings"].astype(int))
    return [(np.ptp(parts[a], axis=0).prod(), parts[a:b]) for a, b in zip(np.r_[0, last], last)]


def kerbed_part(job):
    """Metres of asphalt to the left and right of points in one tile, up to `half`. nan where the point itself is not on asphalt."""
    from PIL import Image, ImageDraw        # the checks that read this file run without it
    key, xy, way, half = job
    rim = half.max() + 1
    origin, size = np.array(key) * TILE_M - rim, int((TILE_M + 2 * rim) / CELL)
    img = Image.new("L", (size, size))
    pen = ImageDraw.Draw(img)
    near = [r for i in (-1, 0, 1) for j in (-1, 0, 1) for r in rings((key[0] + i, key[1] + j))]
    for _, piece in sorted(near, key=lambda r: -r[0]):
        for k, ring in enumerate(piece):
            q = (ring - origin) / CELL
            if len(q) > 2 and (q.max(0) > 0).all() and (q.min(0) < size).all():
                pen.polygon([tuple(v) for v in q], fill=0 if k else 1)
    road = np.asarray(img)
    side, out = np.column_stack([-way[:, 1], way[:, 0]]), np.full((len(xy), 2), np.nan)
    for k, sign in enumerate((1, -1)):
        going = np.arange(len(xy))
        for d in np.arange(0, half.max() + KERB + CELL, CELL):
            c = np.clip(((xy[going] + side[going] * d * sign - origin) / CELL).astype(int), 0, size - 1)
            going = going[road[c[:, 1], c[:, 0]] > 0]
            out[going, k] = d
            going = going[d < half[going] + KERB]
            if not len(going):
                break
    return np.minimum(out - KERB, half[:, None])


def kerbs_beside(xy, way, half):
    """The same for streets all over the island."""
    tile = np.floor(xy / TILE_M).astype(int)
    order = np.lexsort(tile.T)
    parts = [i for i in np.split(order, np.flatnonzero((np.diff(tile[order], axis=0) != 0).any(1)) + 1) if len(i)]
    out = np.empty((len(xy), 2))
    with multiprocessing.get_context("fork").Pool(4) as pool:
        for i, room in zip(parts, pool.imap(kerbed_part, [(tuple(tile[i[0]].tolist()), xy[i], way[i], half[i]) for i in parts])):
            out[i] = room
    return out


def centred(line, half):
    """Streets whose line runs along one kerb, moved over until a car fits on both sides of it. Their ends stay, because other streets meet them there."""
    of, s, xy, way = sampled(line)
    room = kerbs_beside(xy, way, half[of])
    less, more = np.nanmin(room, 1, initial=np.inf), np.nanmax(room, 1, initial=-np.inf)
    want = np.where(np.isfinite(less) & (less < ROOMY), np.minimum(ROOMY - less, (more - less) / 2), 0) * np.where(room[:, 0] > room[:, 1], 1, -1)
    out, first = line.copy(), np.searchsorted(of, np.arange(len(line) + 1))
    for k in np.unique(of[np.abs(want) > .2]):
        i = slice(first[k], first[k + 1])
        rest = LEAN * np.minimum(s[i], s[i][-1] - s[i])
        go = np.clip(eased(s[i], want[i], LEAN), -rest, rest)
        if np.abs(go).max() > .2:
            out[k] = shapely.simplify(shapely.linestrings(xy[i] + np.column_stack([-way[i, 1], way[i, 0]]) * go[:, None]), .05)
    # Not where a building stands in the way
    moved = np.flatnonzero(~shapely.equals_exact(out, line, 1e-9))
    hit = moved[np.unique(trees()[3].query(out[moved], predicate="dwithin", distance=.5)[0])]
    out[hit] = line[hit]
    return out


def kerbed(e, s, xy, way, half):
    """Metres of asphalt to each side of streets, without sudden steps. `half` where a street has no asphalt under its middle."""
    out = kerbs_beside(xy, way, half).min(1)
    out = np.maximum(np.where(np.isnan(out), half, out), 0)
    for step in range(1, 9):           # 2 m each
        for a, b in ((slice(step, None), slice(None, -step)), (slice(None, -step), slice(step, None))):
            same = e[a] == e[b]
            limit = np.where(same, out[b] + TAPER * np.abs(s[a] - s[b]), np.inf)
            out[a] = np.minimum(out[a], limit)
    return out


def watched(line, flags):
    """Roads on bridges, in tunnels, near water and near the stairs and piers of footbridges. All others have ground on both sides."""
    over = (flags & BRIDGE) > 0
    near = np.zeros(len(line), bool)
    i = np.flatnonzero(~over)
    for tree in (trees()[1], STRtree(cells_of_shore())):
        near[i[np.unique(tree.query(line[i], predicate="dwithin", distance=8)[0])]] = True
    for tree in (hurdles()[0]["tree"], hurdles()[1]):
        near[i[np.unique(tree.query(line[i], predicate="dwithin", distance=4)[0])]] = True
    near[i[np.unique(tubes()[0].query(line[i], predicate="dwithin", distance=1.2)[0])]] = True
    return np.flatnonzero((over | near) & ((flags & RIDE) > 0))


def cells_of_shore():
    xy, of = shapely.get_coordinates(shapely.boundary(land()), return_index=True)
    k = np.flatnonzero(of[:-1] == of[1:])
    return shapely.linestrings(np.stack([xy[k], xy[k + 1]], 1))


def aside(xy, way, up):
    """Metres to the left (or right, below 0) to the nearest place with half a metre of ground on both sides. nan where there is none."""
    o = np.arange(-REACH - .5, REACH + .51, STEP)
    side = np.column_stack([-way[:, 1], way[:, 0]])
    q = (xy[:, None] + side[:, None] * o[None, :, None]).reshape(-1, 2)
    good = under_wheel(q, np.repeat(up, len(o)))
    good[np.unique(trees()[3].query(shapely.points(q), predicate="intersects")[0])] = False
    good = good.reshape(-1, len(o))
    good = good[:, :-4] & good[:, 1:-3] & good[:, 2:-2] & good[:, 3:-1] & good[:, 4:]
    cost = np.where(good, np.abs(o[2:-2]), np.inf)
    best = cost.argmin(1)
    return np.where(np.isfinite(cost.min(1)), o[2:-2][best], np.nan)


def eased(s, o, slope=SLOPE):
    """Sideways shifts along one path, spread so that it bends and does not jump."""
    know = np.flatnonzero(np.isfinite(o))
    if not len(know):
        return np.zeros(len(o))
    o = np.interp(s, s[know], o[know])
    gap = np.abs(s[:, None] - s[None, :]) * slope
    right, left = (np.maximum(np.maximum(sign * o, 0)[None, :] - gap, 0).max(1) for sign in (1, -1))
    return right - left


def shifted(line, ends, move, e, s, xy, way, up, room):
    """The points of paths that leave the ground, moved onto it. Paths that meet stay together, and do not move where they meet a road."""
    long = shapely.length(line)
    want = np.zeros(len(xy))
    bad = np.flatnonzero(move[e] & (room < .5))
    want[bad] = aside(xy[bad], way[bad], up[bad])
    out, node = xy.copy(), {}
    first = np.flatnonzero(np.r_[True, e[1:] != e[:-1]])
    last = np.r_[first[1:], len(e)]
    fixed = {n for k in np.flatnonzero(~move) for n in ends[k]}
    own = {}
    for a, b in zip(first, last):
        if not move[e[a]] or not (want[a:b] != 0).any():
            continue
        v = np.column_stack([-way[a:b, 1], way[a:b, 0]]) * eased(s[a:b], want[a:b])[:, None]
        own[e[a]] = v
        for n, w in zip(ends[e[a]], (v[0], v[-1])):
            if n not in fixed and np.hypot(*w) > np.hypot(*node.get(n, (0, 0))):
                node[n] = w
    for a, b in zip(first, last):
        k = e[a]
        if not move[k] or not (k in own or ends[k][0] in node or ends[k][1] in node):
            continue
        v, far = own.get(k, np.zeros((b - a, 2))), max(min(8, long[k] / 2), .1)
        zero = np.zeros(2)
        for n, w, d in ((ends[k][0], v[0].copy(), s[a:b]), (ends[k][1], v[-1].copy(), long[k] - s[a:b])):
            v = v + (node.get(n, zero) - w) * np.maximum(1 - d / far, 0)[:, None]
        out[a:b] = xy[a:b] + v
    return out


def banked(line):
    """Footpaths as they are drawn, moved off the water in the same way as the paths that riders use. Lines that are dry come back as they are."""
    near = np.unique(trees()[1].query(line, predicate="dwithin", distance=1)[0])
    if not len(near):
        return line
    of, s, xy, way = sampled(line[near])
    flat, old = np.zeros(len(xy)), xy.copy()
    for _ in range(3):
        want = np.zeros(len(xy))
        bad = np.flatnonzero(clear(xy, way, flat, np.full(len(xy), .5)) < .5)
        want[bad] = aside(xy[bad], way[bad], flat[bad])
        for k in np.unique(of[bad]):
            i = np.flatnonzero(of == k)
            xy[i] = xy[i] + np.column_stack([-way[i, 1], way[i, 0]]) * eased(s[i], want[i])[:, None]
        way = ways(xy, of)
    out = line.copy()
    for k in np.unique(of[np.hypot(*(xy - old).T) > .1]):
        out[near[k]] = shapely.simplify(shapely.linestrings(xy[of == k]), .05)
    return out


def thinned(v, keep, most=.1):
    """Which rows of a line are needed to stay within `most` of all of them, in every column."""
    need, todo = np.zeros(len(v), bool), []
    corner = np.unique(np.r_[0, np.flatnonzero(keep), len(v) - 1])
    need[corner] = True
    todo = list(zip(corner[:-1], corner[1:]))
    t = np.r_[0, np.cumsum(np.hypot(*np.diff(v[:, :2], axis=0).T))]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        f = ((t[a:b + 1] - t[a]) / max(t[b] - t[a], 1e-6))[:, None]
        gone = np.abs(v[a:b + 1] - (v[a] * (1 - f) + v[b] * f)).max(1)
        k = a + int(gone.argmax())
        if gone.max() > most and a < k < b:
            need[k] = True
            todo += [(a, k), (k, b)]
    return need


def read():
    """Every road of public/data/nav with the file it is in."""
    got, where = collections.defaultdict(list), []
    for f in sorted((OUT / "nav").glob("*_*.bin")):
        _, s = unpack(f.read_bytes())
        at = (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        got["line"].append(lines(s["e_xy"].reshape(-1, 2) / 10 + at, s["e_n"].astype(int)))
        for k in ("a", "b", "flags", "cls", "level", "half"):
            got[k].append(s[f"e_{k}"].astype(int))
        where.append((f, s, at))
    g = {k: np.concatenate(v) for k, v in got.items()}
    return where, g["line"], np.column_stack([g["a"], g["b"]]), g["flags"], g["cls"], g["level"] - 5, g["half"] / 10


def ways(xy, of):
    """Direction of travel at each point of many lines."""
    k = np.arange(len(of))
    before, after = np.maximum(k - 1, 0), np.minimum(k + 1, len(k) - 1)
    before, after = np.where(of[before] == of, before, k), np.where(of[after] == of, after, k)
    v = xy[after] - xy[before]
    return v / np.maximum(np.hypot(*v.T), 1e-6)[:, None]


def dry_part(room, s):
    """(first, last + 1) of the longest part of a path that never runs over water for more than a drain's width."""
    off = np.flatnonzero(room < 0)
    if not len(off):
        return 0, len(room)
    parts = np.split(off, np.flatnonzero(np.diff(off) > 1) + 1)
    wide = [(p[0], p[-1]) for p in parts if s[p[-1]] - s[p[0]] > DRAIN or room[p].min() <= WALL]
    start, stop = [0] + [b + 1 for _, b in wide], [a for a, _ in wide] + [len(room)]
    return max(zip(start, stop), key=lambda v: s[max(v[1] - 1, v[0])] - s[v[0]] if v[1] > v[0] else -1)


def adrift():
    """(roads and paths, metres of each where a vehicle that keeps to the clear width would be over water or beside a deck)."""
    where, line, ends, flags, cls, level, half = read()
    wide = np.concatenate([s["e_room"] / 10 for _, s, _ in where])
    own = np.repeat(np.arange(len(line)), shapely.get_num_coordinates(line))
    pick = watched(line, flags)
    of, s, xy, way = sampled(line[pick])
    e = pick[of]
    # The width at each point, between the points of the map. Every line gets its own stretch of one long ruler
    corner = shapely.get_coordinates(line)
    far = np.r_[0, np.cumsum(np.where(own[1:] == own[:-1], np.hypot(*np.diff(corner, axis=0).T), 1.))]
    start = far[np.r_[0, np.flatnonzero(own[1:] != own[:-1]) + 1]]
    room = np.interp(start[e] + s, far, wide)
    # Roads take their height from the deck below them, paths the one that is stored. That is what the app does
    high = np.concatenate([s["e_up"] / 10 for _, s, _ in where])
    up = np.where(cls[e] > 6, np.interp(start[e] + s, far, high), surface(xy, way, (flags[e] & BRIDGE) > 0, cls[e] > 6, level[e]))
    side, ok = np.column_stack([-way[:, 1], way[:, 0]]), np.ones(len(xy), bool)
    for part in (0, -1, -.5, .5, 1):
        ok &= under_wheel(xy + side * (np.maximum(room - .3, 0) * part)[:, None], up)
    hit, wall = barred(xy, up), walled(xy, way, level[e], (cls[e] > 6) | ((flags[e] & BRIDGE) > 0))
    inside = ~np.isnan(wall)
    ok[inside], hit[inside] = room[inside] < wall[inside] + .15, False
    # Drains that a path crosses are left out, as in main()
    off = np.flatnonzero(~ok)
    bad = np.zeros(len(line))
    for run in np.split(off, np.flatnonzero((np.diff(off) > 1) | (e[off[1:]] != e[off[:-1]])) + 1):
        long = s[run[-1]] - s[run[0]] if len(run) else 0
        if len(run) and hit[run].any():
            long = max(long, DRAIN + .5)
        if long > DRAIN:
            bad[e[run[0]]] += long
    return line, bad


def trips():
    """(stretches of the preset trips that no deck or ground carries at the height the app gives them, metres of each). A trip is ridden as Path.surface in the app does."""
    out, metres = [], []
    for trip in (t for mode in json.loads((OUT / "nav" / "tours.json").read_text()).values() for t in mode):
        p = np.array(trip["points"]).reshape(-1, 2)
        keep = np.r_[np.hypot(*np.diff(p, axis=0).T) > .01, True]
        p, level, high = p[keep], np.array(trip["levels"])[keep], np.array(trip["up"] or [-1] * len(keep), float)[keep]
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        at = np.arange(0, s[-1], 1)
        i = np.clip(np.searchsorted(s, at, side="right") - 1, 0, len(p) - 2)
        xy = np.column_stack([np.interp(at, s, p[:, 0]), np.interp(at, s, p[:, 1])])
        way = (p[i + 1] - p[i]) / np.maximum(np.hypot(*(p[i + 1] - p[i]).T), 1e-6)[:, None]
        up = np.where(high[i] >= 0, np.interp(at, s, np.maximum(high, 0)), surface(xy, way, level[i] > 0, np.zeros(len(xy), bool), level[i]))
        off = np.flatnonzero(~under_wheel(xy, up))
        for run in np.split(off, np.flatnonzero(np.diff(off) > 1) + 1):
            if len(run):
                out.append(shapely.linestrings(np.vstack([xy[run], xy[run[-1:]] + way[run[-1:]]])))
                metres.append(len(run))
    return np.array(out, object), np.array(metres, float)


def by_slopes(line):
    """The lines that come within 3 m of a slope up to a bridge."""
    s = footbridges()
    a = s["a"][s["slope"]]
    return np.unique(STRtree(line).query(shapely.linestrings(np.stack([a, a + (s["way"] * s["long"][:, None])[s["slope"]]], 1)), predicate="dwithin", distance=3)[1])


def through(line):
    """True for lines that run through a building for over half a metre."""
    return metres_in(line, walls(), -SLACK) > .5


def main(slopes=False):
    where, line, ends, flags, cls, level, half = read()
    count = shapely.get_num_coordinates(line)
    stored = [np.split(np.concatenate([s[k] for _, s, _ in where]) / 10, np.cumsum(count)[:-1]) for k in ("e_room", "e_up")] if slopes else None
    mapped, pick = line.copy(), watched(line, flags)
    if slopes:
        # And those that run into a pier or a lift that stands elsewhere now
        of, s, xy, way = sampled(line[pick])
        e = pick[of]
        now = surface(xy, way, (flags[e] & BRIDGE) > 0, cls[e] > 6, level[e])
        # Or that a deck carried at another height the last time
        long = [np.r_[0, np.cumsum(np.hypot(*np.diff(shapely.get_coordinates(line[k]), axis=0).T))] for k in pick]
        first = np.r_[np.flatnonzero(np.r_[True, of[1:] != of[:-1]]), len(of)]
        then = np.concatenate([np.interp(s[a:b], long[of[a]], stored[1][pick[of[a]]]) for a, b in zip(first, first[1:])])
        hit = barred(xy, now) | (np.abs(now - then) > STEP_UP) & (cls[e] > 6)
        near = np.union1d(np.union1d(by_slopes(line), e[hit]), np.flatnonzero((cls > 5) & through(line)))
        pick = near[(cls[near] > 5) & ((flags[near] & RIDE) > 0)]
    of, s, xy, way = sampled(line[pick])
    e, path, old = pick[of], cls > 6, xy
    look = lambda: surface(xy, way, (flags[e] & BRIDGE) > 0, path[e], level[e])

    def tunnel(room):
        wall = walled(xy, way, level[e], path[e] | ((flags[e] & BRIDGE) > 0))
        return np.where(np.isnan(wall), room, np.minimum(wall, half[e]))

    def width():
        room = clear(xy, way, up, half[e])
        i = np.unique(trees()[3].query(shapely.points(xy), predicate="dwithin", distance=.5)[0])
        room[i[path[e[i]] & (np.hypot(*(xy - old)[i].T) > .1)]] = WALL
        room[barred(xy, up)] = WALL
        return tunnel(room)

    up = look()
    room = width()
    stats = dict(looked_at=len(pick), path_km_over_water=round(2 * ((room < 0) & path[e]).sum() / 1000, 1))
    for _ in range(3):
        xy = shifted(line, ends, path, e, s, xy, way, up, room)
        way = ways(xy, of)
        up = look()
        room = width()
    far = np.hypot(*(xy - old).T)
    stats["moved_km"] = round(2 * (far > .1).sum() / 1000, 1)
    # Measured afresh on the new lines, because a path that was pulled aside is longer
    moved = np.zeros(len(pick))
    np.maximum.at(moved, of, far)
    here = np.where(moved > .05, shapely.linestrings(xy, indices=of), line[pick])
    line[pick] = here
    # One that was pushed into the corner of a building goes back to where it was mapped, or closes when that is no better
    bad = pick[(cls[pick] > 5) & through(here)]
    if len(bad):
        line[bad] = mapped[bad]
        shut = bad[through(line[bad])]
        flags[shut] &= ~RIDE
        stats["put_back"], stats["shut_at_wall"] = len(bad) - len(shut), len(shut)
    # And from here on also the streets that have kerbs, and nothing else beside them
    paved = (cls < 6) & (level == 0) & ((flags & BRIDGE) == 0) & ((flags & RIDE) > 0)
    streets = np.setdiff1d(np.flatnonzero(paved & (not slopes)), pick)
    count, pick, moved = len(pick), np.r_[pick, streets], np.r_[moved, np.zeros(len(streets))]
    if len(streets):
        line[streets] = centred(line[streets], half[streets])
    here = line[pick]
    of, s, xy, way = sampled(here)
    e, moved = pick[of], moved > .05
    up = look()
    room, first = half[e], of < count
    room[first] = clear(xy[first], way[first], up[first], room[first])
    i = np.unique(trees()[3].query(shapely.points(xy), predicate="dwithin", distance=.5)[0])
    room[i[moved[of[i]]]] = WALL
    room[barred(xy, up)] = WALL
    # The width is looked at in steps, which can miss a slit between a path and its verge. So it is tried where adrift() looks
    side = np.column_stack([-way[:, 1], way[:, 0]])
    todo = np.flatnonzero((room > 0) & first)
    for _ in range(int(half.max() / STEP)):
        ok = np.ones(len(todo), bool)
        for part in (-1, -.5, .5, 1):
            ok &= under_wheel(xy[todo] + side[todo] * (np.maximum(room[todo] - .3, 0) * part)[:, None], up[todo])
        todo = todo[~ok & (room[todo] > .3)]
        if not len(todo):
            break
        room[todo] = np.maximum(room[todo] - STEP, .3)
    room = tunnel(room)
    i = np.flatnonzero(paved[e] & (room > 0) & np.isnan(walled(xy, way, level[e], path[e])))
    room[i] = np.minimum(room[i], kerbed(e[i], s[i], xy[i], way[i], half[e[i]]))
    stats["left_km"] = round(2 * ((room < 0) & path[e]).sum() / 1000, 1)

    # Between two points the width is never more than at either of them
    k = np.arange(len(e))
    p, q = np.maximum(k - 1, 0), np.minimum(k + 1, len(k) - 1)
    safe = np.minimum(room, np.minimum(np.where(e[p] == e, room[p], np.inf), np.where(e[q] == e, room[q], np.inf)))
    first = np.flatnonzero(np.r_[True, e[1:] != e[:-1]])
    last = np.r_[first[1:], len(e)]
    spare, done = int(ends.max()) + 1, {}
    for a, b in zip(first, last):
        k, d, i, j = e[a], s[a:b], 0, b - a
        if cls[k] > 5:
            i, j = dry_part(room[a:b], d)
            if (i, j) != (0, b - a) and d[max(j - 1, i)] - d[i] < 4:
                flags[k] &= ~RIDE
                stats["closed"] = stats.get("closed", 0) + 1
                continue
            stats["cut_short"] = stats.get("cut_short", 0) + ((i, j) != (0, b - a))
            if i:
                ends[k, 0], spare = spare, spare + 1
            if j < b - a:
                ends[k, 1], spare = spare, spare + 1
        high = up[a:b] * path[k]
        if (i, j) == (0, b - a) and not moved[of[a]] and safe[a:b].min() > half[k] - .06 and high.max() < .05 and not slopes:
            continue
        # The points of the line stay, with more between them where the width or the height changes
        own = shapely.get_coordinates(line[k])
        at = np.r_[0, np.cumsum(np.hypot(*np.diff(own, axis=0).T))]
        t = np.unique(np.r_[d, at].round(3))
        t = t[(t >= d[i] - .001) & (t <= d[j - 1] + .001)]
        v = np.column_stack([np.interp(t, x, y) for x, y in ((at, own[:, 0]), (at, own[:, 1]), (d, np.maximum(safe[a:b], 0)), (d, high))])
        done[k] = v[thinned(v / [1, 1, LOOSE / .1 if of[a] >= count else 1, 1], np.isin(t, at.round(3)) & ~path[k])]
    stats["changed"] = len(done)

    k = 0
    for f, sec, at in where:
        n = len(sec["e_n"])
        got = [done.get(i) for i in range(k, k + n)]
        if slopes:
            got = [np.column_stack([shapely.get_coordinates(line[i]), stored[0][i], stored[1][i]]) if v is None else v for i, v in zip(range(k, k + n), got)]
        got = [np.column_stack([shapely.get_coordinates(line[i]), np.full(shapely.get_num_coordinates(line[i]), half[i]), np.zeros(shapely.get_num_coordinates(line[i]))]) if v is None else v for i, v in zip(range(k, k + n), got)]
        v = np.concatenate(got)
        new = dict(e_xy=("i2", np.rint((v[:, :2] - at) * 10).ravel()), e_n=("u2", [len(g) for g in got]), e_a=("u4", ends[k:k + n, 0]), e_b=("u4", ends[k:k + n, 1]), e_flags=("u1", flags[k:k + n]),
                   e_room=("u1", np.floor(v[:, 2] * 10 + .01)), e_up=("u1", np.rint(v[:, 3] * 10)))
        kind = {"uint8": "u1", "uint16": "u2", "int16": "i2", "uint32": "u4"}
        f.write_bytes(pack({**{q: (kind[str(sec[q].dtype)], sec[q]) for q in sec}, **new}))
        k += n
    print(json.dumps({q: int(v) if v == int(v) else float(v) for q, v in stats.items()}))


if __name__ == "__main__":
    main("slopes" in sys.argv)
