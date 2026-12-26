"""Hedges, shrubs and ground cover on road verges, in medians, along footpaths and around HDB blocks, added to the files of planting.py.

    python pipeline/city/verges.py

The satellites cannot tell a bed one metre wide from the lawn around it and nobody maps them, so these are an estimate: real streets
have them, and which stretch has one is drawn by lot. They stand only in ground that the app paints as grass, clear of everything.
Run it after beds.py and after a change to the streets, footpaths, trees or anything that stands beside a road. It replaces its own
plants and changes nothing when run again.
"""
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from PIL import Image
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
import cover  # noqa: E402
import keepclear  # noqa: E402
from beds import RUN, VERGE as GRASS, painted, plants, walls  # noqa: E402
from common import DEST, publish  # noqa: E402
from config import OUT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402
from gardens import chance, rectangle  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import base, files, footpaths, lots, network, stops  # noqa: E402
from shopfronts import bays  # noqa: E402
from space import items as placed, polygons  # noqa: E402
from waters import feet, pillars  # noqa: E402

HEDGE, SHRUBS, BED, COVER = range(4)       # added to RUN in p_kind, see runOf() in src/city/planting/bed.ts: a trimmed hedge; a row of one shrub; a hedge with flowers in front; low ground cover
LONG = 6.                                  # metres of one run
LAWN, WILD = (2, 4, 17), (3, 11, 12)          # a_kind: parks, grass and the lawns between HDB blocks; forest, wetland and golf, where nobody plants a hedge
HDB = (1, 2, 3, 4)                         # b_style of blocks of flats
KERB, PATH, WALL = 1.6, 1.35, 2.1          # metres from the edge to the middle of the bed. An HDB block has a drain and an apron along its wall
STRETCH = 36.                              # metres that share one choice
KEEP = {"median": .85, "kerb": .3, "path": .3, "block": .42, "pier": .8}


def along(edge, step=LONG):
    """Places every few metres along lines, and which way each line runs there."""
    edge = shapely.get_parts(edge)
    edge = edge[shapely.length(edge) > step]
    n = (shapely.length(edge) // step).astype(int)
    k = np.repeat(np.arange(len(n)), n)
    at = (np.arange(len(k)) - np.repeat(np.cumsum(n) - n, n) + .5) * shapely.length(edge)[k] / n[k]
    a, m, b = (shapely.get_coordinates(shapely.line_interpolate_point(edge[k], at + d)) for d in (-step / 2, 0, step / 2))
    way = b - a
    size = np.hypot(*way.T)
    ok = size > step * .96                                           # no beds round a corner
    return m[ok], way[ok] / size[ok, None]


def beside(shapes, gap):
    """Places at one distance from the shapes. Those that touch count as one."""
    group = shapely.get_parts(shapely.union_all(shapely.buffer(shapes, gap, quad_segs=3)))
    return along(shapely.simplify(shapely.boundary(group), .15))


def main():
    b, water = base()
    b = {k: v[b["base"] < 3.5] for k, v in b.items()}
    names = [f.stem for f in sorted((OUT / "streets").glob("*_*.bin"))]
    street = [(polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], at), s["p_kind"], polygons(s["a_xy"].reshape(-1, 2) / 40, s["a_n"], s["a_rings"], at)) for at, s in files(OUT / "streets")]
    blocks = b["geom"][np.isin(b["style"], HDB) & (shapely.area(b["geom"]) > 200)]
    home = set(json.loads((DEST / "trees" / "manifest.json").read_text())["tiles"])      # Singapore, without the roads across the border
    # On both sides of the columns of viaducts, which town councils and NParks like to hide
    foot = [(np.asarray(p) + s * np.array([-t[1], t[0]]) * (w + 1.15), t) for p, t, w, _ in feet() if "%d_%d" % tuple(np.floor(np.asarray(p) / TILE_M)) in home for s in (-1, 1)]
    got = [("pier", *(np.array(v) for v in zip(*foot)))]
    for f, (paving, kind, tarmac) in zip(names, street):
        if f not in home:
            continue
        # A tile at a time, or the union takes for ever
        for name, shapes, gap in (("kerb", tarmac, KERB), ("path", paving[np.isin(kind, keepclear.PATHS)], PATH)):
            shapes = shapes[~shapely.is_empty(shapes)]
            if len(shapes):
                got.append((name, *beside(shapes, gap)))
    got.append(("block", *beside(blocks, WALL)))
    where, at, way = np.concatenate([[n] * len(m) for n, m, _ in got]), np.concatenate([m for _, m, _ in got]), np.concatenate([w for *_, w in got])
    paving, kind, tarmac = (np.concatenate(v) for v in zip(*street))
    P = shapely.points(at)
    print(len(at), "places")

    # ---- the lot, first, because it leaves the least to check
    roads = STRtree(tarmac)
    out = np.column_stack([-way[:, 1], way[:, 0]])
    i = roads.query_nearest(P, max_distance=9, all_matches=False)
    v = shapely.get_coordinates(shapely.shortest_line(P[i[0]], tarmac[i[1]])).reshape(-1, 2, 2)
    v = v[:, 1] - v[:, 0]
    out[i[0]] *= np.where((v * out[i[0]]).sum(1) > 0, -1, 1)[:, None]            # the back of a bed is on the far side of the road
    over = np.zeros(len(at), bool)                                              # a road on the other side as well: a median
    look = shapely.linestrings(np.stack([at, at + out * 5], 1))
    over[np.unique(roads.query(look, predicate="intersects")[0])] = True
    where = np.where((where == "kerb") & over, "median", where)
    cell = np.floor(at / STRETCH)
    ok = chance(cell, 1) < np.vectorize(KEEP.get)(where).astype(float)
    ok &= chance(np.floor(at / 9), 2) > .1                                      # a gap here and there
    at, way, out, where, cell = (x[ok] for x in (at, way, out, where, cell))
    u = chance(cell, 3)
    mix = np.select([where == "pier", where == "median", where == "block"], [np.where(u < .5, SHRUBS, np.where(u < .8, HEDGE, COVER)), np.where(u < .35, HEDGE, np.where(u < .75, SHRUBS, COVER)), np.where(u < .4, HEDGE, np.where(u < .7, BED, SHRUBS))],
                    np.where(u < .3, HEDGE, np.where(u < .6, SHRUBS, np.where(u < .75, BED, COVER))))

    # ---- grass under all of it
    soft, kept = painted(LAWN)
    wild = painted(WILD)[0]
    grass = np.asarray(Image.open(DEST / "cover" / "cover.webp").convert("RGB"))[..., 0] / 255
    verge = STRtree(paving[kind == GRASS])
    ok = np.ones(len(at), bool)
    for a, o in ((0, 0), (-2.9, 0), (2.9, 0), (0, .6), (0, -.6)):
        q = at + way * a + out * o
        x, y = ((q - [cover.X0, cover.Y1]) / [cover.CELL, -cover.CELL]).astype(int).T
        lawn = grass[np.clip(y, 0, cover.H - 1), np.clip(x, 0, cover.W - 1)] > .45
        for tree in (soft, verge):
            lawn[np.unique(tree.query(shapely.points(q), predicate="intersects")[0])] = True
        lawn[np.unique(wild.query(shapely.points(q), predicate="intersects")[0])] = False
        ok &= lawn
    at, way, out, where, mix = (x[ok] for x in (at, way, out, where, mix))
    print(len(at), "of them chosen and in grass")

    # ---- clear of everything
    half = np.where(mix == BED, .95, .5)
    bed = rectangle(at, way, out, np.full(len(at), -LONG / 2), np.full(len(at), LONG / 2), -half, half)
    ok = np.ones(len(at), bool)
    line, flags, _, level, wide = network()
    ride = shapely.buffer(line[level == 0], np.maximum(wide[level == 0], .8), cap_style="flat")
    paths = np.concatenate([keepclear.ground(tuple(int(v) for v in f.stem.split("_"))) for f in (OUT / "streets").glob("*_*.bin")])
    walk, sort = footpaths()
    spot, radius, leaves = discs()
    old = plants((RUN, 256))
    shop = bays()
    shop = shop[0][shop[1]]                            # nobody plants a hedge before the door of a shop, where its goods and tables stand
    parking = np.concatenate([polygons(s["s_xy"].reshape(-1, 2) / 20, s["s_n"], s["s_rings"], (np.array([int(v) for v in f.stem[1:].split("_")]) + .5) * TILE_M)
                              for f in sorted((DEST / "carparks").glob("a*.bin")) for s in [unpack(f.read_bytes())[1]]])       # the asphalt of HDB car parks
    shelter = np.concatenate([np.ravel(np.asarray(s, object)) for s in stops()])
    for what, gap in ((b["geom"], .9), (paths, .55), (tarmac, .6), (paving[kind != GRASS], .45), (ride, .5), (walk[sort == 0], .9), (walk[(sort > 0) & (sort < 9)], 5.), (walk[sort == 9], 1.5),
                      (lots(), .8), (parking, .5), (water, 1.), (shapely.get_parts(pillars()), .45), (np.concatenate([hoardings(), boundaries(), walls()]), .5), (shelter, 6.), (shapely.points(old[old[:, 3] > 0, :2]), 1.),
                      (shapely.buffer(shapely.points(spot[~leaves]), radius[~leaves], quad_segs=2), .25),
                      (shapely.points(np.concatenate([placed(p)[0] for p in ("everyday", "furniture", "roadside", "carparks", "taxistands")])), 1.2),
                      (shapely.points(np.concatenate([placed(p)[0] for p in ("utilities", "tanks", "petrol", "chargers", "sites", "gardens", "pools", "exits", "play")])), 4.), (kept.geometries, .8),
                      (shapely.points(shop[:, :2] + shop[:, 2:4] * 2), 2.6)):
        what = what[~shapely.is_empty(what) & ~shapely.is_missing(what)]
        left = np.flatnonzero(ok)
        ok[left[np.unique(STRtree(what).query(bed[left], predicate="dwithin", distance=gap)[0])]] = False
    at, out, where, mix, bed = (x[ok] for x in (at, out, where, mix, bed))
    # Where two beds would share ground, the first one stays
    a, c = STRtree(bed).query(shapely.buffer(bed, -.1), predicate="intersects")
    keep = np.ones(len(at), bool)
    for i, j in sorted(zip(a[a < c].tolist(), c[a < c].tolist())):
        if keep[i]:
            keep[j] = False
    # A plain hedge or patch of 6 m alone in a lawn looks forgotten
    a, c = STRtree(shapely.points(at[keep])).query(shapely.points(at[keep]), predicate="dwithin", distance=LONG * 1.3)
    keep[np.flatnonzero(keep)[(np.bincount(a, minlength=keep.sum()) < 2) & np.isin(mix[keep], (HEDGE, COVER)) & (where[keep] != "pier")]] = False
    at, out, where, mix = (x[keep] for x in (at, out, where, mix))
    print(len(at), "beds:", dict(zip(*np.unique(where, return_counts=True))), np.bincount(mix).tolist())
    high = np.select([mix == COVER, where == "median"], [5, 7], 8) + 2 * (chance(np.floor(at / STRETCH), 5) * 1.99).astype(int)      # tenths of a metre; low enough to see over
    new = np.column_stack([at, np.arctan2(out[:, 0], out[:, 1]) % (2 * np.pi), RUN + mix, high])
    c = np.concatenate([old, new])
    m = json.loads((DEST / "planting" / "manifest.json").read_text())
    more = "the hedges and beds on verges, in medians, along footpaths, around HDB blocks and beside the columns of viaducts"
    publish("planting", m["name"], c[:, :2], heading=c[:, 2], kind=c[:, 3].astype(int), items={"p_h": ("u1", c[:, 4].astype(int))}, sources=m["sources"], checks=m["checks"],
            measured=m["measured"], estimated=f"{m['estimated'].split(', and the hedges and beds')[0]}, and {more}")


if __name__ == "__main__":
    main()
