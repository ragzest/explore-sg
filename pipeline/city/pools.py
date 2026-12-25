"""Decks, loungers and lanes around the swimming pools of condominiums, hotels, clubs and houses. The water itself is part of the ground.

    python pipeline/city/pools.py

Run it again after the building tiles, the streets, the footpaths, the trees or fences.py change. See docs/city/pools.md.
"""
import sys
from pathlib import Path

import numpy as np
import pyarrow.compute as pc
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import publish  # noqa: E402
from fences import land  # noqa: E402
from mapped import OSM, layer  # noqa: E402
from obstacles import boundaries, discs, fences  # noqa: E402
from placement import asphalt, base, footpaths, lots, network  # noqa: E402

DECK, EDGE, LOUNGER, SHADE, LADDER, RING, LANE = range(7)                  # p_kind
UNIT = .025                                                                # of outlines, in metres
SMALL, LARGE = 90, 900                                                     # square metres: a pool with loungers, and one for the public
LONG = 48.                                                                 # metres: a pool for races, which gets lanes


def biggest(g, least):
    return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > least]


def main():
    pools = shapely.make_valid(np.array([r["shape"] for r in layer("water", None, lambda t: pc.equal(t["class"], "swimming_pool")) if "Polygon" in r["shape"].geom_type and not (r["level"] or 0)], object))
    ground = land()
    shapely.prepare(ground)
    pools = pools[shapely.contains(ground, shapely.centroid(pools))]
    b, water = base()
    solid = STRtree(b["geom"])
    i, j = solid.query(pools, predicate="intersects")
    hidden = np.bincount(i, shapely.area(shapely.intersection(pools[i], b["geom"][j])), len(pools)) / shapely.area(pools)
    print(len(pools), "pools,", int((hidden > .3).sum()), "of them indoors or on a roof")
    pools = pools[hidden <= .3]
    # Pools that share an edge or lie inside one another are one piece of water
    pools = np.array(biggest(shapely.simplify(shapely.union_all(shapely.buffer(pools, .02)), .06), 6), object)

    line, _, _, level, half = network()
    flat = level == 0
    ride = shapely.buffer(line[flat], np.maximum(half[flat], .8), cap_style="flat")
    walk, _ = footpaths()
    line = np.concatenate([boundaries(), fences()])
    others = STRtree(water)
    spot, radius, soft = discs()
    post, thick = STRtree(shapely.points(spot[~soft])), radius[~soft]
    site = STRtree([r["shape"] for r in layer("land_use", None, lambda t: pc.equal(t["class"], "construction"))])
    keep = [(solid, .05), (STRtree(asphalt()), .2), (STRtree(np.concatenate([ride, lots()])), .1), (STRtree(walk), .6), (STRtree(line), .15)]
    area = shapely.area(pools)
    wide = np.where(area > LARGE, 5., np.where(area > SMALL, 3.6, 1.4))

    rows, rings = [], []                                                   # x, y, kind, a, b, c and the outlines, in the same order as the decks
    left = 0

    def outline(kind, g, look):
        """Rings against the clock, the outer one first."""
        mid = np.array(g.representative_point().coords[0])
        g = shapely.orient_polygons(g)
        rows.append((*mid, 0, kind, len(rings), look, 1 + len(g.interiors)))
        for r in (g.exterior, *g.interiors):
            rings.append(np.rint((shapely.get_coordinates(r)[:-1] - mid) / UNIT).astype(int))

    for n, (pool, w) in enumerate(zip(pools, wide)):
        # Its own rim of 35 cm goes first, then the deck beyond it
        around = shapely.buffer(pool, w, quad_segs=2)
        if len(site.query(pool, predicate="intersects")):
            left += 1                                                      # a building site has taken it over
            continue
        near = []
        for tree, gap in keep:
            k = tree.query(around, predicate="dwithin", distance=gap)
            if len(k):
                near.append(shapely.buffer(shapely.union_all(tree.geometries[k]), gap, quad_segs=1))
        k = [m for m in others.query(around, predicate="intersects") if not water[m].intersects(shapely.buffer(pool, -.5))]
        near += [shapely.buffer(water[m], .3) for m in k]
        taken = shapely.union_all(near) if near else shapely.Polygon()
        free = shapely.buffer(shapely.buffer(shapely.difference(around, taken), -.3), .3, quad_segs=1, join_style="mitre")
        look = n * 7 % 5
        rim = shapely.difference(shapely.buffer(pool, .35, join_style="mitre", mitre_limit=2), pool)
        for g in biggest(shapely.difference(rim, taken) if near else rim, .3):
            outline(EDGE, g, look)
        deck = shapely.simplify(shapely.difference(free, shapely.buffer(pool, .33, join_style="mitre", mitre_limit=2)), .05)
        deck = [d for d in biggest(deck, 1.5)]
        for d in deck:
            outline(DECK, d, look)
        if area[n] < SMALL or not deck:
            continue
        k = post.query(around, predicate="intersects")
        room = shapely.difference(shapely.union_all(deck), shapely.union_all(shapely.buffer(post.geometries[k], thick[k] + .15, quad_segs=2)) if len(k) else shapely.Polygon())
        ring = shapely.get_coordinates(shapely.orient_polygons(shapely.simplify(pool, .3)).exterior)
        v = np.diff(ring, axis=0)
        size = np.hypot(*v.T)
        seats, most, long = 0, min(16, int(area[n] / 25)), np.argsort(-size)
        for e in long:                                                     # loungers in pairs, their feet towards the water
            if size[e] < 5 or seats >= most:
                break
            along = v[e] / size[e]
            out = np.array([along[1], -along[0]])
            turn = np.arctan2(-out[0], -out[1])
            for s in np.arange(2.2, size[e] - 2, 4.4):
                at = ring[e] + along * s + out * 2.05
                spots = [at + along * o for o in (-.75, .75)]
                body = shapely.convex_hull(shapely.MultiPoint([p + out * d + along * c for p in spots for d in (-.98, .98) for c in (-.38, .38)]))
                if seats >= most or not shapely.covers(room, body):
                    continue
                rows += [(*p, turn, LOUNGER, look, 0, 0) for p in spots]
                rows.append((*(at + out * .55), turn, SHADE, look, 0, 0))
                seats += 2
        for m, e in enumerate(long[:4 if area[n] > LARGE else 2]):         # a ladder where the rim is straight
            at = ring[e] + v[e] * (.12 if m % 2 else .88)
            if size[e] > 3 and not taken.intersects(shapely.Point(at).buffer(.6)):
                rows.append((*at, np.arctan2(-v[e][1], v[e][0]), LADDER, 0, 0, 0))
        e = long[0]
        at = ring[e] + v[e] * .5 + np.array([v[e][1], -v[e][0]]) / size[e] * .75
        if shapely.covers(room, shapely.Point(at).buffer(.3)):
            rows.append((*at, np.arctan2(-v[e][1], v[e][0]), RING, 0, 0, 0))
        box = shapely.minimum_rotated_rectangle(pool)
        c = shapely.get_coordinates(box)
        one, two = np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1]))
        if not taken.intersects(shapely.buffer(pool, -.5)) and max(one, two) > LONG and min(one, two) > 12 and area[n] > .93 * box.area:
            u, w2 = (c[1] - c[0], c[2] - c[1]) if one > two else (c[2] - c[1], c[1] - c[0])
            many = int(round(np.hypot(*w2) / 2.5))
            for q in range(1, many):
                at = box.centroid.coords[0] + w2 * (q / many - .5)
                rows.append((*at, np.arctan2(u[0], u[1]), LANE, round((np.hypot(*u) - .6) * 10), 0, 0))

    r = np.array(rows, float)
    kind = r[:, 3].astype(int)
    print(left, "pools on building sites left out;", {k: int((kind == n).sum()) for n, k in enumerate(("decks", "rims", "loungers", "shades", "ladders", "lifebuoys", "lane lines"))})
    size = np.array([len(c) for c in rings])
    xy = np.concatenate(rings)
    assert np.abs(xy).max() < 32767
    publish("pools", "Swimming pools", r[:, :2], heading=r[:, 2], kind=kind,
            items={"c_a": ("u2", r[:, 4].astype(int)), "c_look": ("u1", r[:, 5].astype(int)), "c_n": ("u1", np.minimum(r[:, 6], 255).astype(int)), "c_dir": ("u2", np.rint(r[:, 2] / (2 * np.pi) * 65536).astype(int) % 65536)},
            extra={"outlines.bin": {"f_n": ("u2", size), "f_xy": ("i2", xy.ravel())}},
            sources=[OSM], measured="the outline of every pool", estimated="decks, loungers, sunshades, ladders, lifebuoys and lanes",
            checks=[dict(name=n, lat=la, lon=lo, within=m, url="https://data.gov.sg/datasets/d_654e22f14e5bb817423f0e0c9ac4f632/view") for n, la, lo, m in CHECKS])


# Hotels with a pool on the ground, where the register of the Hotels Licensing Board puts them: latitude, longitude, metres
CHECKS = [("Amara Sanctuary Resort, Sentosa", 1.25213, 103.82202, 100), ("Capella Hotel, Singapore", 1.24948, 103.82438, 120), ("JEN Singapore Tanglin by Shangri-La", 1.30427, 103.82391, 100),
          ("Shangri-La Rasa Sentosa, Singapore", 1.25780, 103.80980, 120), ("W Singapore Sentosa Cove Hotel", 1.24617, 103.84243, 120)]

if __name__ == "__main__":
    main()
