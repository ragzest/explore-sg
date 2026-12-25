"""Mapped fences, walls and hedges around condominiums, schools and factories, and the lift gates at their entrances.

    python pipeline/city/fences.py

Run it again after the streets, the footpaths, the building tiles, the lots or the trees change, and before gardens.py. See docs/city/fences.md.
"""
import sys
from pathlib import Path

import numpy as np
import pyarrow.compute as pc
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import OUT_LAND, publish  # noqa: E402
from container import unpack  # noqa: E402
from mapped import OSM, layer, title  # noqa: E402
from obstacles import discs, fences as hoardings  # noqa: E402
from placement import asphalt, base, footpaths, lots, network  # noqa: E402
from spans import items, spans  # noqa: E402

RAILING, MESH, WALL, HEDGE, LIFT = range(5)                                # p_kind
KIND = {"fence": RAILING, "wall": WALL, "retaining_wall": WALL, "hedge": HEDGE}
USUAL = {RAILING: 2.1, MESH: 2.4, WALL: 1.9, HEDGE: 1.2, LIFT: 1.}         # metres high where nothing is recorded
STEP, SHORT = 9., 1.2                                                      # longest piece, and the shortest that is worth drawing
ASIDE = 1.6                                                                # metres a line may move to come off a pavement


def barriers():
    """[(line, kind, height, name)] as mapped. An outline that two neighbours share is drawn once."""
    out, done = [], shapely.GeometryCollection()
    for r in layer("infrastructure", None, lambda t: pc.equal(t["subtype"], "barrier")):
        tags, g = dict(r["source_tags"] or ()), r["shape"]
        if r["class"] not in KIND or g.geom_type == "Point" or tags.get("landuse") == "construction" or (r["level"] or 0) > 0:
            continue                                                       # sites.py draws hoardings round building sites
        kind = KIND[r["class"]]
        if kind == RAILING:
            how = tags.get("fence_type", "")
            kind = WALL if how in ("wall", "concrete", "brick") else MESH if how in ("chain_link", "wire", "barbed_wire", "net") or tags.get("landuse") in ("industrial", "military", "port", "railway") else RAILING
        high = r["height"] or USUAL[kind]
        out.append((shapely.boundary(g) if "Polygon" in g.geom_type else g, kind, min(max(high, .6), 4.), title(r)))
    return out


def land():
    """Singapore's own ground. The map data runs on into Johor."""
    _, s = unpack(OUT_LAND.read_bytes())
    first = np.r_[0, np.cumsum(s["a_rings"].astype(int))][:-1]
    ring = np.split(s["a_xy"].reshape(-1, 2).astype(float), np.cumsum(s["a_n"].astype(int))[:-1])
    return shapely.union_all(shapely.make_valid([shapely.Polygon(ring[k]) for k in first[s["a_kind"] == 0]]))


def clear(lines, tree, gap):
    """Each line without what lies nearer than `gap` to something in the tree."""
    out = np.array(lines, object)
    i, j = tree.query(out, predicate="dwithin", distance=max(gap, .001))
    order = np.argsort(i, kind="stable")
    i, j = i[order], j[order]
    for k, near in zip(*(lambda u, s: (u, np.split(j, s[1:])))(*np.unique(i, return_index=True))) if len(i) else ():
        out[k] = shapely.difference(out[k], shapely.union_all(shapely.buffer(tree.geometries[near], gap, quad_segs=2)))
    return out


def pieces(g):
    g = shapely.line_merge(g) if g.geom_type == "MultiLineString" else g
    return [p for p in shapely.get_parts(g) if p.geom_type == "LineString" and p.length > SHORT]


def main():
    ground = shapely.buffer(land(), 5)
    shapely.prepare(ground)
    found = [(shapely.intersection(g, ground), *rest) for g, *rest in barriers() if shapely.intersects(ground, g)]
    print(len(found), "mapped barriers,", round(sum(g.length for g, *_ in found) / 1000), "km")
    b, water = base()
    solid = b["geom"][b["base"] < 3.5]
    line, flags, _, level, half = network()
    flat = level == 0
    ride = shapely.buffer(line[flat], np.maximum(half[flat], .8), cap_style="flat")
    walk, _ = footpaths()
    spot, radius, soft = discs()
    trees = [(STRtree(solid), .02), (STRtree(asphalt()), .3), (STRtree(np.concatenate([ride, lots()])), .25), (STRtree(walk), .55),
             (STRtree(water), 0), (STRtree(shapely.points(spot[~soft])), .45), (STRtree(hoardings()), .8)]
    # Mapped lines are often a metre or two off, so a fence can lie on the pavement beside it: use the side step that saves the most
    rows, extra, after = [], [], 0
    way = np.array([shapely.simplify(q, .15) for g, *_ in found for q in pieces(g)], object)
    who = np.array([k for k, (g, *_) in enumerate(found) for _ in pieces(g)])
    tries = [way] + [np.array([shapely.offset_curve(q, d, join_style="mitre") for q in way], object) for d in (-.8, .8, -ASIDE, ASIDE)]
    left = []
    for t in tries:
        for tree, gap in trees:
            t = clear(t, tree, gap)
        left.append(t)
    long = np.array([shapely.length(t) for t in left])
    long[0] += .06 * shapely.length(way)                                   # stay where it is mapped unless moving helps
    best = long.argmax(0)
    print("kept in place", int((best == 0).sum()), "moved aside", int((best > 0).sum()))
    order = np.argsort(-shapely.length(way), kind="stable")
    kept = [left[best[k]][k] for k in order]
    # Neighbours that share a boundary: the later one gives way
    whole = STRtree(np.array(kept, object))
    for n, k in enumerate(order):
        g = kept[n]
        if g.is_empty:
            continue
        near = [m for m in whole.query(g, predicate="dwithin", distance=.7) if m < n and not kept[m].is_empty]
        if near:
            g = shapely.difference(g, shapely.buffer(shapely.union_all(np.array([kept[m] for m in near], object)), .7, cap_style="flat"))
        _, kind, high, name = found[who[k]]
        for p in pieces(g):
            s = spans(p.coords, lambda _: 0., STEP)
            rows += s
            extra += [(kind, high, int(who[k]) % 251)] * len(s)
            after += p.length
    print(round(after / 1000), "km drawn as", len(rows), "pieces")

    # ---- lift gates beside the lane they close, with the arm up
    at = np.array([shapely.get_coordinates(r["shape"])[0] for r in layer("infrastructure", None, lambda t: pc.equal(t["class"], "lift_gate")) if r["shape"].geom_type == "Point" and not (r["level"] or 0)])
    lane = np.flatnonzero(flat & (flags & 1 > 0))
    tree = STRtree(line[lane])
    i, j = tree.query_nearest(shapely.points(at), max_distance=6, all_matches=False)
    here = shapely.contains(ground, shapely.points(at[i]))
    at, road = at[i][here], lane[j[here]]
    d = shapely.line_locate_point(line[road], shapely.points(at))
    p, q = (shapely.get_coordinates(shapely.line_interpolate_point(line[road], np.clip(d + s, 0, shapely.length(line[road])))) for s in (-.5, .5))
    v = (q - p) / np.maximum(np.hypot(*(q - p).T), 1e-6)[:, None]
    near, free = (p + q) / 2, np.zeros(len(at), bool)
    place = near.copy()
    posts = STRtree(shapely.points(spot[~soft]))
    walls, tar = trees[0][0], trees[1][0]
    for out in (.35, .8, 1.3, 2., 3.):
        for side in (1, -1):
            x = near + np.column_stack([-v[:, 1], v[:, 0]]) * side * (half[road] + out)[:, None]
            g, ok = shapely.points(x), ~free
            for t, gap in ((walls, .35), (tar, .3), (trees[3][0], .5), (posts, .5)):
                ok[np.unique(t.query(g, predicate="dwithin", distance=gap)[0])] = False
            place[ok], v[ok] = x[ok], v[ok] * side
            free |= ok
    print(int(free.sum()), "of", len(at), "lift gates have room beside their lane")
    # One gate for each side of an entrance can be mapped twice
    use = np.flatnonzero(free)
    twin = STRtree(shapely.points(place[use])).query(shapely.points(place[use]), predicate="dwithin", distance=.8)
    use = np.delete(use, np.unique(twin[1][twin[0] < twin[1]]))
    rows += [(place[k], v[k] / 2, 0., 0., 0., 0.) for k in use]
    extra += [(LIFT, USUAL[LIFT], int(k) % 251) for k in use]

    kind, high, own = map(np.array, zip(*extra))
    s = items(rows)
    del s["p_za"], s["p_zb"]
    publish("fences", "Fences and walls", np.array([r[0] for r in rows]), kind=kind, items={**s, "p_high": ("u1", np.rint(high * 20).astype(int)), "p_own": ("u1", own)},
            sources=[OSM], measured="where fences, walls, hedges and lift gates stand, and what kind some of them are",
            estimated="heights, colours and patterns where the map does not record them. Gaps where a path or road crosses. Many real fences are not mapped yet",
            checks=[dict(name=n, lat=la, lon=lo, within=m, url="https://data.gov.sg/datasets/d_b29c230ec6b609e29ed42f71ca9a8767/view") for n, la, lo, m in CHECKS])


# Monuments in the register of the National Heritage Board whose grounds have a mapped fence or wall: latitude, longitude, metres
CHECKS = [("The Istana and Sri Temasek", 1.30713, 103.84329, 200), ("St. Andrew's Cathedral", 1.29219, 103.85219, 100), ("Sri Perumal Temple", 1.31333, 103.85590, 60),
          ("Former Command House", 1.32560, 103.81915, 100), ("Former Siong Lim Temple", 1.33034, 103.85734, 100)]

if __name__ == "__main__":
    main()
