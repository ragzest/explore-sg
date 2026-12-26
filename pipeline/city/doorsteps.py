"""Where people walk into void decks: steps, a ramp with handrails, and a path with brick edges to the nearest footpath.

    python pipeline/city/doorsteps.py

The floor of a void deck is level and the land is not, so on most sides it stands above the grass. The blocks, the footpaths and the
heights are real. Nobody records where the steps are, so they stand where a footpath or car park comes closest. Run it again after the
buildings, footpaths, trees, planting or street furniture change. See docs/city/doorsteps.md.
"""
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from chargers import rows  # noqa: E402
from common import UNIT, publish  # noqa: E402
from everyday import CHECKS, COVER, DRAIN, HDB, RACK, SIZE, SUMP, floors, parking, rectangle, strips, ways  # noqa: E402
from hawkers import buildings  # noqa: E402
from mapped import OSM  # noqa: E402
from names import ground  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import CAR, CITY, asphalt, base, files, footpaths, lots, network, red, stops  # noqa: E402
from space import items as placed  # noqa: E402

HOMES = (1, 2, 3, 4)            # b_style of blocks of flats with a void deck
LIP, FLOOR = .25, .14           # how far the floor reaches beyond the wall, and how high it lies: extrude() in src/engine/solids.ts
GAP = 6.2                       # metres between two columns there
RISER, TREAD = .15, .3          # of a step
WIDE, RAMP, DEEP = 1.8, 1.3, 1.4    # width of the steps and of the ramp, and depth of the landing between them and the floor
SLOPE = 12                      # a ramp rises 1 m in 12, the usual limit for wheelchairs
LOW, HIGH = .17, 1.5            # lower floors need no step, and higher ones stand on a wall
FAR = 11.                       # longest new path to a footpath
APART = 17.                     # metres between two entrances of a block
MOST = 5


def levels(G, A, lay):
    """Ground floor of every outline, as footing() in src/engine/solids.ts works it out for blocks on a deck."""
    _, whole = np.unique(A[:, 0] * 10**6 + A[:, 1], return_inverse=True)
    c, own = shapely.get_coordinates(shapely.get_exterior_ring(G), return_index=True)
    keep = np.r_[own[1:] == own[:-1], False]
    h, own, n = lay(c[keep]), whole[own[keep]], whole.max() + 1
    high, top = np.full(n, -np.inf), np.zeros(n)
    np.maximum.at(high, own, h)
    np.maximum.at(top, whole, A[:, 2] / 10)
    mean = np.bincount(own, h, n) / np.maximum(np.bincount(own, minlength=n), 1)
    return np.maximum(np.maximum(mean, high + 1.5 - top), high - .3)[whole]


def openings(G, k):
    """The middle of each gap between two columns: block, point on the edge of the floor, and the way out."""
    out = []
    for i in k:
        ring = shapely.get_coordinates(shapely.geometry.polygon.orient(G[i]).exterior)
        a, v = ring[:-1], np.diff(ring, axis=0)
        size = np.hypot(*v.T)
        for j in np.flatnonzero(size > 2.4):
            n = max(1, round(size[j] / GAP))
            f, t = (np.arange(n) + .58) / n if n > 1 else np.array([.54]), v[j] / size[j]
            off = np.array([t[1], -t[0]])
            out.append(np.column_stack([np.full(n, i), a[j] + f[:, None] * v[j] + off * LIP, np.tile(off, (n, 1))]))
    return np.concatenate(out)


def main():
    G, A = buildings()
    lay = ground()
    drawn = base()[0]
    here = STRtree(drawn["geom"]).query(shapely.point_on_surface(G), predicate="intersects")[0]
    deck = (shapely.get_type_id(G) == 3) & np.isin(A[:, 4], HOMES) & (A[:, 3] == 0) & (A[:, 5] == 0) & (A[:, 2] > 120) & np.isin(np.arange(len(G)), here)
    level = levels(G, A, lay) + FLOOR
    o = openings(G, np.flatnonzero(deck))
    own, at, out = o[:, 0].astype(int), o[:, 1:3], o[:, 3:]
    side = np.column_stack([out[:, 1], -out[:, 0]])      # to the right of somebody who walks out
    rise = level[own] - lay(at)
    turn = np.arctan2(*out.T) % (2 * np.pi)

    # ---- what has to stay clear, as in everyday.py
    line, flags, cls, flat, half = network()
    flat = flat == 0
    foot, narrow = ways()
    cars = parking()[0]
    spot, radius, _ = discs()
    walk, sort = footpaths()
    things = shapely.points(np.concatenate([placed(p)[0] for p in ("furniture", "pavilions", "utilities", "exits", "taxistands", "chargers", "hawkers", "interchanges")]))
    goods = []
    for mid, s in files(CITY / "everyday"):
        size = np.array([(0, 0) if q in (DRAIN, COVER, SUMP) else SIZE.get(q, (1.6, 1.6)) for q in s["p_kind"]], float) + ((s["p_kind"] == RACK) * 1.)[:, None]
        g = rectangle(s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_dir"] / 256 * 2 * np.pi, size[:, 0], size[:, 1])
        goods.append(g[size[:, 0] > 0])
    solid = drawn["geom"][drawn["base"] < 3]
    hard = [(STRtree(solid), -.02), (STRtree(np.concatenate([asphalt(), cars, base()[1]])), .3), (STRtree(lots()), .3),
            (STRtree(shapely.buffer(line[flat & (flags & CAR > 0)], np.maximum(half[flat & (flags & CAR > 0)], 1.5), cap_style="flat")), .3),
            (STRtree(np.concatenate([floors(), stops(), red()])), .2), (STRtree(shapely.buffer(shapely.points(spot), radius, quad_segs=2)), .1),
            (STRtree(np.concatenate([hoardings(), boundaries()])), .3), (STRtree(things), 1.), (STRtree(np.concatenate(goods)), .15), (STRtree(strips("plots", .2)), .3)]
    # Steps also keep off the ways that people and riders use, but a new path may meet them
    ways_ = [(STRtree(np.concatenate([foot, narrow])), .05), (STRtree(walk), .6), (STRtree(line[flat & (flags & CAR == 0)]), .9)]
    street = STRtree(np.concatenate([foot, narrow, cars]))

    def free(shape, trees):
        ok = np.ones(len(shape), bool)
        for tree, gap in trees:
            left = np.flatnonzero(ok)
            g = shape[left] if gap >= 0 else shapely.buffer(shape[left], gap)
            ok[left[np.unique(tree.query(g, predicate="dwithin", distance=max(gap, 0))[0])]] = False
        return ok

    def box(k, from_, to, left, right):
        """Rectangles in front of the openings k, from so far out to so far out, and so far to the left and right."""
        e = lambda a, b: at[k] + out[k] * np.reshape(a, (-1, 1)) + side[k] * np.reshape(b, (-1, 1))
        return shapely.polygons(np.stack([e(from_, left), e(to, left), e(to, right), e(from_, right)], 1))

    # ---- steps: from the landing down to the ground, which may fall away or rise in front of it
    stepped = rise > LOW
    n = np.where(stepped, np.ceil(rise / RISER), 0)
    for _ in range(3):
        n = np.where(stepped, np.clip(np.ceil((level[own] - lay(at + out * (DEEP + np.maximum(n - 1, 0) * TREAD)[:, None])) / RISER - .1), 1, 12), 0)
    reach = np.where(stepped, DEEP + (n - 1) * TREAD, 0.)
    foot_at = at + out * reach[:, None]
    ok = (rise < HIGH) & (rise > -.05)
    print(len(at), "openings between columns,", ok.sum(), "with a floor at a height that steps can reach")
    k = np.flatnonzero(ok)
    ok[k] = free(box(k, .05, np.maximum(reach[k], .8), -WIDE / 2 - .1, WIDE / 2 + .1), hard + ways_)
    print(ok.sum(), "of those have room")

    # ---- the new path from there to the nearest drawn footpath or car park, straight on
    k = np.flatnonzero(ok)
    ray = shapely.linestrings(np.stack([foot_at[k], foot_at[k] + out[k] * FAR], 1))
    i, j = street.query(ray, predicate="intersects")
    far = np.full(len(k), np.inf)
    np.minimum.at(far, i, shapely.distance(shapely.points(foot_at[k[i]]), shapely.intersection(ray[i], street.geometries[j])))
    ok[k[far > FAR]] = False
    k, far = k[far <= FAR], far[far <= FAR]
    ok[k] = free(box(k, reach[k], reach[k] + np.maximum(far - .35, .05), -.8, .8), hard)
    # Nobody leads people in between parked cars
    full = STRtree(rows()[0]).query(shapely.points(foot_at[k] + out[k] * (far + 1.)[:, None]), predicate="dwithin", distance=.5)[0]
    ok[k[full]] = False
    long = np.zeros(len(at))
    long[k] = far

    # ---- the shortest ways first, then others round the same block
    kept = []
    order = [q for q in np.lexsort((long + reach, own)) if ok[q]]
    mine = {}
    for q in order:
        had = mine.setdefault(own[q], [])
        if len(had) < MOST and all(np.hypot(*(at[q] - at[p])) > APART for p in had):
            had.append(q)
            kept.append(q)
    k = np.array(kept)

    # Two blocks may face each other over the same path or lawn
    shape = box(k, 0, reach[k] + long[k], -WIDE / 2, WIDE / 2)
    i, j = STRtree(shape).query(shape, predicate="intersects")
    bad = np.zeros(len(k), bool)
    for p, q in zip(i, j):
        bad[p] |= p > q and not bad[q]
    k = k[~bad]

    # ---- a ramp along the wall, down to the side where it finds room. One for each block
    long_ramp, which = np.zeros(len(k)), np.zeros(len(k), int)
    for way in (1, -1):
        size = rise[k] * SLOPE
        for _ in range(6):
            end = at[k] + out[k] * (DEEP / 2) + side[k] * (way * (WIDE / 2 + size))[:, None]
            size = np.clip((level[own[k]] - lay(end)) * SLOPE, 0, 40)
        use = (n[k] > 0) & (size > 1.2) & (size < 13.) & (long_ramp == 0)
        a, z = way * (WIDE / 2 + .02), way * (WIDE / 2 + size + 1.1)
        use[use] = free(box(k[use], .06, DEEP, np.minimum(a, z)[use], np.maximum(a, z)[use]), hard + ways_)
        long_ramp[use], which[use] = size[use], way
    first = np.zeros(len(k), bool)
    r = np.flatnonzero(long_ramp > 0)
    first[r[np.unique(own[k[r]], return_index=True)[1]]] = True
    long_ramp[~first] = 0
    # Nor may a ramp run into the steps or the path of the next entrance
    r = np.flatnonzero(long_ramp > 0)
    a, z = which * WIDE / 2, which * (WIDE / 2 + long_ramp + 1.1)
    i, j = STRtree(box(k, 0, reach[k] + long[k] + .1, -WIDE / 2 - .1, WIDE / 2 + .1)).query(box(k[r], .06, DEEP, np.minimum(a, z)[r], np.maximum(a, z)[r]), predicate="intersects")
    long_ramp[r[i[r[i] != j]]] = 0
    i, j = STRtree(box(k[r], .06, DEEP, np.minimum(a, z)[r], np.maximum(a, z)[r])).query(box(k[r], .06, DEEP, np.minimum(a, z)[r], np.maximum(a, z)[r]), predicate="intersects")
    long_ramp[r[i[i > j]]] = 0

    # An entrance on level ground needs no mark if the footpath already touches the block
    use = (n[k] > 0) | (long[k] > .4)
    k, long_ramp, which = k[use], long_ramp[use], which[use]
    print(f"{len(k)} entrances of {len(np.unique(own[k]))} of {deck.sum()} blocks, {(n[k] > 0).sum()} with steps, {(long_ramp > 0).sum()} with a ramp, {long[k].sum() / 1000:.1f} km of path")
    publish("doorsteps", "Steps to void decks", at[k], heading=turn[k], kind=np.where(n[k] > 0, 1, 0),
            items={"p_turn": ("u2", np.rint(turn[k] / (2 * np.pi) * 65536).astype(int) % 65536), "p_rise": ("i2", np.rint(rise[k] * 100)), "p_steps": ("u1", n[k]),
                   "p_path": ("u1", np.ceil(long[k] * 20)), "p_ramp": ("i2", np.rint(long_ramp * which * 20))},
            sources=[HDB, OSM], measured="the blocks, the footpaths and the height of the land",
            estimated="where each entrance is, its steps, ramp and handrails, and the short paths with brick edges that lead there",
            checks=[c for c in CHECKS if "Bishan" not in c["name"]])       # no void deck is that near to it


if __name__ == "__main__":
    main()
