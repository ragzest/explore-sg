"""Loading bays, containers, pallets and skips on the free ground beside factories and warehouses.

    python pipeline/city/yards.py

Nobody publishes what stands in these yards. What is recorded is where the buildings, roads, trees and fences are, and things are
put only where all of these leave room. Run it again after any of them changes. See docs/city/yards.md.
"""
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import publish  # noqa: E402
from container import unpack  # noqa: E402
from config import OUT, TILE_M  # noqa: E402
from decks import Ground  # noqa: E402
from fences import land  # noqa: E402
from gardens import chance, fronts, rectangle, turn_rest  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import asphalt, base, files, footpaths, lots, network  # noqa: E402
from space import items as placed, polygons  # noqa: E402

BAYS, BOXES, PALLETS, SKIP = range(4)                   # p_kind
SHED, FACTORY, INDUSTRY = 14, 15, 8                     # b_style, b_style, b_cat
BAY, LONG, MOST = 3.6, 7.5, 6                           # metres a bay is wide and long, and the most of them in a row
TURN = 6.                                               # metres kept free of buildings in front of the bays
GREEN = (2, 3, 4, 5, 6, 7, 8, 9, 11, 12)                # a_kind: parks, woods, grass, water, sand, pitches, pools, plazas, wetland, golf
REACH = 45.                                             # metres from the bays to a road that vehicles use, at the most


def green():
    """Mapped parks, grass and water, where no yard is."""
    out = []
    for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        g = polygons(s["a_xy"].reshape(-1, 2) / 10, s["a_n"], s["a_rings"], (np.array(t[:2]) + .5) * TILE_M)
        out.append(g[np.isin(s["a_kind"], GREEN)])
    return shapely.make_valid(np.concatenate(out))


def main():
    b, water = base()
    low = b["base"] < 3.5
    b = {k: v[low] for k, v in b.items()}
    ours = shapely.buffer(land(), -5)
    shapely.prepare(ours)
    works = np.flatnonzero(np.isin(b["style"], (SHED, FACTORY)) & (b["cat"] == INDUSTRY) & (b["base"] == 0) & (b["top"] > 5) & (shapely.area(b["geom"]) > 250)
                           & (shapely.get_type_id(b["geom"]) == 3) & shapely.contains(ours, b["geom"]))
    line, flags, _, level, half = network()
    flat = level == 0
    ride = shapely.buffer(line[flat], np.maximum(half[flat], .8), cap_style="flat")
    drive = STRtree(line[flat & (flags & 1 > 0)])
    spot, radius, soft = discs()
    others = np.concatenate([placed(p)[0] for p in ("utilities", "tanks", "petrol", "chargers", "gardens", "pools", "sites", "ports")])
    solid = STRtree(b["geom"])
    pavement = np.concatenate([polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], at) for at, s in files(OUT / "streets")])
    trees = [(STRtree(np.concatenate([asphalt(), pavement])), .4), (STRtree(np.concatenate([ride, lots()])), .4), (STRtree(footpaths()[0]), .9), (STRtree(np.concatenate([water, green()])), .1),
             (STRtree(shapely.buffer(shapely.points(spot), radius, quad_segs=2)), .5), (STRtree(np.concatenate([hoardings(), boundaries()])), .7), (STRtree(shapely.points(others)), 2.5)]
    ground = Ground()

    def free(shape, own):
        """Which shapes meet nothing. Their own building may be as near as they like, but not under them."""
        ok = np.ones(len(shape), bool)
        for tree, gap in trees:
            ok[np.unique(tree.query(shape, predicate="dwithin", distance=gap)[0])] = False
        i, j = solid.query(shape, predicate="dwithin", distance=.6)
        ok[i[j != own[i]]] = False
        i, j = solid.query(shape, predicate="intersects")
        ok[i[j == own[i]]] = False
        return ok

    # ---- every place along each long wall that a bay would fit
    k, way, along, at, size = fronts(b["geom"][works], None, None, None, 2 * BAY + 1, False)
    own = works[k]
    n = ((size - .8) // BAY).astype(int)
    e = np.repeat(np.arange(len(n)), n)
    slot = np.arange(len(e)) - np.repeat(np.cumsum(n) - n, n)
    u = (slot - (n[e] - 1) / 2) * BAY
    mid = at[e] + along[e] * u[:, None]
    one = np.full(len(e), 1.)
    ok = free(rectangle(mid, along[e], way[e], one * -BAY / 2, one * BAY / 2, one * .25, one * (LONG + .3)), own[e])
    room = rectangle(mid, along[e], way[e], one * -BAY / 2, one * BAY / 2, one * .25, one * (LONG + TURN))
    ok[np.unique(solid.query(room, predicate="intersects")[0])] = False
    h = ground.at(mid + way[e] * .5)
    ok &= np.abs(ground.at(mid + way[e] * LONG) - h) < .5
    print(len(works), "factories and warehouses,", len(n), "long walls,", int(ok.sum()), "of", len(ok), "bays have room")
    runs = []                                                             # wall, first slot, how many
    order = np.flatnonzero(ok)
    split = np.flatnonzero((np.diff(e[order]) != 0) | (np.diff(slot[order]) != 1)) + 1
    for g in np.split(order, split):
        if len(g) >= 2:
            many = min(len(g), MOST, 2 + int(chance(mid[g[:1]], 1)[0] * 5))
            first = g[(len(g) - many) // 2]
            if np.ptp(h[first:first + many]) < .5:
                runs.append((e[first], first, many))
    wall, first, many = map(np.array, zip(*runs))
    centre = (mid[first] + mid[first + many - 1]) / 2
    # The side that is nearest to a road that vehicles use, and one row for each building, or two for a big one
    away = np.full(len(centre), 999.)
    i, d = drive.query_nearest(shapely.points(centre + way[wall] * LONG), max_distance=REACH, return_distance=True, all_matches=False)
    away[i[0]] = d
    use = np.flatnonzero(away < REACH)
    use = use[np.argsort(away[use] - 4 * many[use], kind="stable")]
    count, kept, taken = {}, [], []
    for r in use:
        o = own[wall[r]]
        if count.get(o, 0) < (2 if shapely.area(b["geom"][o]) > 4000 else 1):
            g = rectangle(centre[r:r + 1], along[wall[r]][None], way[wall[r]][None], np.full(1, -many[r] * BAY / 2 - .6), np.full(1, many[r] * BAY / 2 + .6), np.zeros(1), np.full(1, LONG + TURN))[0]
            if not any(g.intersects(t) for t in taken[-400:]) and not (len(taken) and STRtree(taken).query(g, predicate="intersects").size):
                count[o] = count.get(o, 0) + 1
                kept.append(r), taken.append(g)
    kept = np.array(kept)
    rows = [(centre[r], way[wall[r]], BAYS, int(many[r]), 0) for r in kept]

    # ---- containers, pallets and skips: along what is left of the walls and on open ground a little way off them
    busy = list(taken)
    step = 13.4
    m = np.maximum(1, (size // step).astype(int))
    e = np.repeat(np.arange(len(m)), m)
    u = (np.arange(len(e)) - np.repeat(np.cumsum(m) - m, m) - (m[e] - 1) / 2) * step
    foot = at[e] + along[e] * u[:, None]
    pick, big = chance(foot, 2), chance(foot, 3) < .45
    off = np.where(chance(foot, 4) < .6, 1.2, 9.)
    kind = np.where(pick < .16, BOXES, np.where(pick < .30, PALLETS, np.where(pick < .36, SKIP, -1)))
    wide = np.where(kind == BOXES, np.where(big, 12.19, 6.06), np.where(kind == PALLETS, 5.2, 3.8))
    deep = np.where(kind == BOXES, 2.44, np.where(kind == PALLETS, 1.3, 1.9))
    c = [foot + along[e] * (a * wide / 2)[:, None] + way[e] * (off + deep * q)[:, None] for a, q in ((-1, 0), (1, 0), (1, 1), (-1, 1))]
    shape = shapely.polygons(np.stack(c, 1))
    good = (kind >= 0) & free(shape, own[e])
    a, z = ground.at(c[0]), ground.at(c[1])
    good &= (np.abs(a - z) < .35) & (away_from(shape, drive) < 60)
    i = np.unique(STRtree(busy).query(shape, predicate="dwithin", distance=1.)[0])
    good[i] = False
    good = np.flatnonzero(good)
    i, j = STRtree(shape[good]).query(shape[good], predicate="dwithin", distance=1.)
    good = np.delete(good, np.unique(i[i > j]))
    for g in good:
        high = 1 + int(chance(foot[g:g + 1], 5)[0] < .35) if kind[g] == BOXES else 1 + int(chance(foot[g:g + 1], 5)[0] * 3)
        rows.append((np.mean([q[g] for q in c], 0), way[e[g]], int(kind[g]), int(big[g]) if kind[g] == BOXES else 0, high))
    at, face, kind, many, high = map(np.array, zip(*rows))
    print({n: int((kind == k).sum()) for n, k in dict(rows=BAYS, containers=BOXES, pallets=PALLETS, skips=SKIP).items()}, int(many[kind == BAYS].sum()), "bays")
    publish("yards", "Factory yards", at, heading=np.arctan2(face[:, 0], face[:, 1]) % (2 * np.pi), kind=kind, items={"p_n": ("u1", many), "p_high": ("u1", high), "p_turn": ("i2", turn_rest(face))},
            sources=[OSM], measured="where the factories, warehouses, roads, trees and fences beside each yard are",
            estimated="everything in the yard: loading bays, their doors and roofs, containers, pallets, skips and which bays have a lorry",
            checks=[dict(name=n, lat=la, lon=lo, within=m, url=u) for n, la, lo, m, u in CHECKS])


def away_from(shape, tree):
    out = np.full(len(shape), 999.)
    i, d = tree.query_nearest(shape, max_distance=100, return_distance=True, all_matches=False)
    out[i[0]] = d
    return out


# Industrial estates in JTC's own record of their edges
CHECKS = [(n, la, lo, 100, "https://data.gov.sg/datasets/d_0e6c5a63613b812b7240612c5d837a82/view") for n, la, lo in (
    ("Senoko Industrial Estate", 1.46319, 103.80578), ("Tuas Industrial Estate", 1.32577, 103.64471), ("Changi South Industrial Estate", 1.33526, 103.97015),
    ("Mandai Industrial Estate", 1.40958, 103.75729), ("Kallang Basin Industrial Estate", 1.31508, 103.86197))]

if __name__ == "__main__":
    main()
