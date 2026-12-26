"""Yellow tactile tiles and lowered kerbs where people cross at lights and zebras. Usage, last of all, after streets.py paint and city/people.py: python pipeline/crossings.py

Where people cross is mapped (OpenStreetMap and LTA's lights, see city/people.py). That each of these places has tiles 60 cm deep
and a kerb that comes down over 2.4 m is an estimate, after the usual layout here. The tiles go into public/data/streets as marking
29. The pieces of kerb that it takes out stay in the files as c_xy and c_n, which the app ignores, so running it again starts from
whole kerbs and replaces everything.
"""
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree

sys.path.append(str(Path(__file__).parent / "city"))
from config import OUT, TILE_M  # noqa: E402
from container import pack, unpack  # noqa: E402
from placement import asphalt, footpaths, walls  # noqa: E402
from streets import SCALE  # noqa: E402

TILES = 29                  # the marking in src/engine/streets.ts
SIGNAL, ZEBRA = 1, 2        # kinds of path in city/people.py
BEHIND = .2 + .1 + .3       # metres from the kerb line to the middle of the tiles: the kerbstone, a joint, half their depth
HALF, LOW = .9, 1.2         # half the width of the tiles, and of the lowered kerb
RING = 160                  # metres: a shorter closed kerb is an island painted black and white, which must stay whole


def spots(kerbs):
    """Where a crossing meets a kerb: the point on the kerb, and a unit vector from the road to the pavement."""
    line, kind = footpaths()
    line = line[np.isin(kind, (SIGNAL, ZEBRA))]
    line = line[shapely.length(line) > 2]
    road = STRtree(asphalt())
    tree, out = STRtree(kerbs), []
    for back in (False, True):
        g = shapely.reverse(line) if back else line
        end, near = (shapely.get_coordinates(shapely.line_interpolate_point(g, d)) for d in (0, np.minimum(3, shapely.length(g) / 2)))
        way = end - near
        way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
        # A little past the end, because a path may stop right at the kerb
        look = shapely.linestrings(np.stack([near, end + way * 1.5], 1))
        q, k = tree.query(look, predicate="intersects")
        cross = shapely.intersection(look[q], kerbs[k])
        for i, j, p in zip(q, k, cross):
            p = shapely.get_coordinates(p)[-1:]
            a, b = (shapely.get_coordinates(kerbs[j].interpolate(kerbs[j].project(shapely.Point(p[0])) + d))[0] for d in (-.3, .3))
            t = b - a
            if np.hypot(*t) < .1:
                continue
            t /= np.hypot(*t)
            n = np.array([-t[1], t[0]])
            n = n if n @ way[i] > 0 else -n
            if n @ way[i] > .5:         # not along the kerb
                out.append((*p[0], *n, j))
    v = np.array(out)
    mid = v[:, :2] + v[:, 2:4] * BEHIND
    side = np.column_stack([-v[:, 3], v[:, 2]]) * HALF
    tiles = shapely.linestrings(np.stack([mid - side, mid + side], 1))
    # On paving behind the kerb, not on the road beyond a narrow island or against a wall
    bad = np.zeros(len(v), bool)
    room = shapely.buffer(tiles, .28, cap_style="flat")
    for tree in (road, STRtree(walls())):
        i, j = tree.query(room, predicate="intersects")
        over = shapely.area(shapely.intersection(room[i], tree.geometries[j]))
        bad[i[over > .12]] = True
    # Two paths may cross at the same place
    order, kept, seen = np.flatnonzero(~bad), [], {}
    for i in order:
        key = tuple(np.floor(mid[i] / 1.6).astype(int))
        if all(np.hypot(*(mid[i] - mid[o])) > 1.9 for a in (-1, 0, 1) for b in (-1, 0, 1) for o in seen.get((key[0] + a, key[1] + b), ())):
            seen.setdefault(key, []).append(i)
            kept.append(i)
    print(f"{len(line)} crossings, {len(v)} places at a kerb, {len(kept)} get tiles")
    return v[kept], tiles[kept]


def whole(kerbs, pieces):
    """The kerbs with the pieces back in that an earlier run took out."""
    if not len(pieces):
        return kerbs
    ends = lambda g: shapely.multipoints(shapely.get_coordinates([shapely.get_point(g, 0), shapely.get_point(g, -1)]))
    side = STRtree(np.array([ends(g) for g in kerbs], object)).query(np.array([ends(p) for p in pieces], object), predicate="dwithin", distance=.01)[1] if len(kerbs) else []
    near = np.isin(np.arange(len(kerbs)), side)
    return np.concatenate([kerbs[~near], shapely.get_parts(shapely.line_merge(shapely.multilinestrings([*kerbs[near], *pieces])))])


def lines(s, k, at):
    if f"{k}_n" not in s or not len(s[f"{k}_n"]):
        return np.empty(0, object)
    n = s[f"{k}_n"].astype(int)
    return shapely.linestrings(s[f"{k}_xy"].reshape(-1, 2) / SCALE + at, indices=np.repeat(np.arange(len(n)), n))


def store(s, k, g, at):
    s[f"{k}_n"] = shapely.get_num_coordinates(g)
    s[f"{k}_xy"] = np.rint((shapely.get_coordinates(g) - at) * SCALE).astype(int).ravel()


def main():
    folder = OUT / "streets"
    files, kerbs, of = {}, [], []
    for f in sorted(folder.glob("*_*.bin")):
        s = unpack(f.read_bytes())[1]
        at = (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        g = whole(lines(s, "k", at), lines(s, "c", at))
        files[f] = s, at, g
        kerbs.append(g)
    v, tiles = spots(np.concatenate(kerbs))
    where = np.floor(v[:, :2] / TILE_M).astype(int)
    cut = 0
    for f, (s, at, g) in files.items():
        mine = np.flatnonzero((where == [int(x) for x in f.stem.split("_")]).all(1))
        n, old = s["m_n"].astype(int), s["m_style"] == TILES
        if not len(mine) and not old.any() and "c_n" not in s:
            continue
        types = {k: f"{a.dtype.kind}{a.dtype.itemsize}" for k, a in s.items()}
        types |= {"c_xy": types["k_xy"], "c_n": types["k_n"]}
        keep = ~np.repeat(old, n)
        new = np.rint((shapely.get_coordinates(tiles[mine]) - at) * SCALE).astype(int)
        s = dict(s)
        s["m_xy"] = np.concatenate([s["m_xy"].reshape(-1, 2)[keep], new]).ravel()
        s["m_n"], s["m_style"], s["m_up"] = (np.concatenate([s[k][~old], np.full(len(mine), v)]) for k, v in (("m_n", 2), ("m_style", TILES), ("m_up", 0)))
        out = []
        if len(mine) and len(g):
            low = shapely.buffer(shapely.points(v[mine, :2]), LOW, quad_segs=2)
            shut = shapely.is_closed(g) & (shapely.length(g) < RING)
            i, j = STRtree(g).query(low, predicate="intersects")
            for k in np.unique(j):
                if not shut[k]:
                    hole = shapely.union_all(low[i[j == k]])
                    out.append(shapely.intersection(g[k], hole))
                    g[k] = shapely.difference(g[k], hole)
                    cut += 1
        # A crumb that is left between two holes counts as cut
        g, out = shapely.get_parts(g), shapely.get_parts(np.array(out, object))
        crumb = shapely.length(g) <= .3
        store(s, "k", g[~crumb], at)
        store(s, "c", np.concatenate([out[shapely.length(out) > .03], g[crumb & (shapely.length(g) > .03)]]), at)
        f.write_bytes(pack({k: (types[k], s[k]) for k in types}))
    print(cut, "kerbs lowered")


if __name__ == "__main__":
    main()
