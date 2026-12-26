"""Walls and gates of the houses that gardens.py gives no front yard, and of apartment blocks and condominiums without a mapped fence.

    python pipeline/city/plots.py

Nobody publishes where the wall of a private house stands. URA's land use plan does draw where land for homes ends and
the street begins, and the wall follows that edge. Run it again after gardens.py, and after all that has gardens.py run again.
See docs/city/plots.md.
"""
import json
import multiprocessing
import sys
from pathlib import Path

import numpy as np
import shapely
import shapely.ops
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import DEST, data_gov, open_data, publish, scene  # noqa: E402
from fences import clear, pieces  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import asphalt, base, files, footpaths, lots, network  # noqa: E402
from spans import items, spans  # noqa: E402

LANDUSE = "d_a8c3546b26712e35021f3a681d0353ae"
WALL, GATE = 0, 1                                      # p_kind
TOWER, FLATS, HOUSE, ROW = 6, 7, 8, 9                  # b_style
INSIDE = 40.                                           # metres from the edge to the building it belongs to, at the most
YARD_WALL = 1                                          # a bit of p_kind in gardens.py
STEP, SHORT = 9., 2.                                   # longest piece, and the shortest that is worth drawing
FAR = 45.                                              # metres from a house to its own wall, at the most
OPEN = 3.8                                             # metres a gate is wide
ASIDE = (0, -.8, .8, -1.6, 1.6, 2.4)                   # metres the wall may stand off the edge, to come off a pavement. Minus is into the plot


def homes():
    """Land for homes, one shape for each block of plots between streets."""
    path, on = data_gov(LANDUSE, "ura_landuse.geojson")
    zone = [shapely.geometry.shape(f["geometry"]) for f in json.loads(path.read_text())["features"] if f["geometry"] and f["properties"]["LU_DESC"] == "RESIDENTIAL"]
    zone = shapely.make_valid(shapely.transform(np.array(zone, object), lambda p: scene(p[:, 0], p[:, 1])))
    whole = shapely.buffer(shapely.union_all(shapely.buffer(zone, .3, join_style="mitre")), -.3, join_style="mitre")
    return np.array([p for p in shapely.get_parts(whole) if p.area > 200], object), on


def private(edge, of, block, b):
    """Which edges have a house or an apartment block that is not HDB's as their nearest building on the same land."""
    tree = STRtree(b["geom"])
    where = STRtree(block).query(b["geom"], predicate="intersects")[::-1]
    lies = {(int(z), int(i)) for z, i in where.T}
    i, j = tree.query(edge, predicate="dwithin", distance=INSIDE)
    ok = np.array([(int(of[k]), int(m)) in lies for k, m in zip(i, j)], bool)
    i, j = i[ok], j[ok]
    order = np.lexsort((shapely.distance(edge[i], b["geom"][j]), i))
    i, first = np.unique(i[order], return_index=True)
    return i[np.isin(b["style"][j[order[first]]], (HOUSE, ROW, FLATS, TOWER))]


def yards():
    """The front yards of gardens.py that have a wall of their own."""
    out = []
    for at, s in files(DEST / "gardens"):
        on = s["p_kind"] & YARD_WALL > 0
        turn = (s["p_dir"][on] + s["p_turn"][on] / 100) / 256 * 2 * np.pi
        way, mid = np.column_stack([np.sin(turn), np.cos(turn)]), s["p_xy"].reshape(-1, 2)[on] / 40 + at
        side, w, d = np.column_stack([-way[:, 1], way[:, 0]]), s["p_wide"][on, None] / 20, s["p_deep"][on, None] / 20
        out.append(shapely.polygons(np.stack([mid + side * w * a + way * d * b for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))], 1)))
    return np.concatenate(out)


def share(*things):
    global SHARED
    SHARED = things


def moved(aside):
    """What is free of each edge when it is moved aside this far."""
    edge, trees = SHARED
    t = np.array([shapely.offset_curve(q, aside, join_style="mitre") for q in edge], object) if aside else edge
    for tree, gap in trees:
        t = clear(t, tree, gap)
    return t


def main():
    block, on = homes()
    b, water = base()
    low = b["base"] < 3.5
    solid = b["geom"][low]
    home = b["geom"][low & np.isin(b["style"], (FLATS, HOUSE, ROW)) & (b["top"] > 4) & (shapely.area(b["geom"]) > 60)]
    yard = yards()
    bare = home[np.setdiff1d(np.arange(len(home)), STRtree(yard).query(home, predicate="dwithin", distance=.6)[0])]
    print(len(block), "blocks of plots,", len(home), "houses and low apartment blocks,", len(bare), "of them without a front wall")

    line, flags, _, level, half = network()
    flat = level == 0
    ride = shapely.buffer(line[flat], np.maximum(half[flat], .8), cap_style="flat")
    walk, _ = footpaths()
    spot, radius, soft = discs()
    tar = STRtree(asphalt())
    trees = [(STRtree(solid), .9), (tar, .35), (STRtree(np.concatenate([ride, lots()])), .3), (STRtree(walk), .6), (STRtree(water), .2),
             (STRtree(shapely.points(spot[~soft])), .4), (STRtree(np.concatenate([hoardings(), boundaries()])), .8), (STRtree(yard), .8)]
    # Only the edges that a street runs along, beside a private home. Those with a front yard or a mapped fence drop out below
    found = [(q, k) for k, p in enumerate(block) for g in shapely.get_parts(shapely.boundary(p)) for q in cut(shapely.simplify(g, .15), 24.)]
    edge, of = np.array([q for q, _ in found], object), np.array([k for _, k in found])
    beside = np.unique(tar.query(edge, predicate="dwithin", distance=9.)[0])
    edge, of = edge[beside], of[beside]
    edge = edge[private(edge, of, block, {k: b[k][low] for k in ("geom", "style")})]
    with multiprocessing.get_context("fork").Pool(3, share, (edge, trees)) as pool:
        left = pool.map(moved, ASIDE, chunksize=1)
    long = np.array([shapely.length(t) for t in left])
    long -= np.abs(np.array(ASIDE))[:, None] * .04 * shapely.length(edge)
    best = long.argmax(0)
    kept = [left[best[k]][k] for k in range(len(edge))]
    print(round(sum(q.length for q in edge) / 1000), "km of edge beside them,", round(sum(g.length for g in kept) / 1000), "km of it free")
    # Pieces that lie on one another, where two blocks touch
    tree, wall = STRtree(np.array(kept, object)), []
    for n, g in enumerate(kept):
        twin = [kept[m] for m in tree.query(g, predicate="dwithin", distance=.5) if m < n and edge[m].distance(edge[n]) > 0] if not g.is_empty else []
        g = shapely.difference(g, shapely.buffer(shapely.union_all(np.array(twin, object)), .5, cap_style="flat")) if twin else g
        wall += [p for p in pieces(g) if p.length > SHORT]
    wall = np.array([p for g in shapely.get_parts(shapely.line_merge(shapely.union_all(np.array(wall, object)))) for p in pieces(g)], object)

    # ---- a gate for each house, where its wall comes nearest to it and has a road in front
    tree, gates, where = STRtree(wall), [[] for _ in wall], []
    i, j = tree.query_nearest(bare, max_distance=FAR, all_matches=False)
    for h, w in sorted(zip(i, j), key=lambda p: wall[p[1]].distance(bare[p[0]])):
        g = wall[w]
        if g.length < OPEN + 1:
            continue
        for want in (shapely.line_locate_point(g, bare[h].centroid), .25 * g.length, .75 * g.length):
            at = float(np.clip(want, OPEN / 2 + .4, g.length - OPEN / 2 - .4))
            p = g.interpolate(at)
            ends = [g.interpolate(at + s * OPEN / 2) for s in (-1, 1)]
            straight = ends[0].distance(ends[1]) > OPEN - .03
            if straight and all(abs(at - o) > 9 for o in gates[w]) and len(tar.query(p, predicate="dwithin", distance=7)):
                gates[w].append(at)
                where.append((shapely.get_coordinates(ends), h))
                break
    rows, extra = [], []
    for w, g in enumerate(wall):
        stops = [0.] + [x for at in sorted(gates[w]) for x in (at - OPEN / 2, at + OPEN / 2)] + [g.length]
        own = int(abs(g.coords[0][0]) + abs(g.coords[0][1])) % 251
        for a, z in zip(stops[::2], stops[1::2]):
            if z - a > .3:
                s = spans(shapely.ops.substring(g, a, z).coords, lambda _: 0., STEP)
                rows += s
                extra += [(WALL, own)] * len(s)
    for (p, q), h in where:
        rows.append(((p + q) / 2, (q - p) / 2, 0., 0., 0., 0.))
        extra.append((GATE, h % 251))
    kind, own = map(np.array, zip(*extra))
    half = np.array([np.hypot(*r[1]) for r in rows])
    print(round(half[kind == WALL].sum() * 2 / 1000), "km of wall in", int((kind == WALL).sum()), "pieces,", len(where), "gates")
    s = items(rows)
    del s["p_za"], s["p_zb"]
    publish("plots", "Garden walls", np.array([r[0] for r in rows]), kind=kind, items={**s, "p_own": ("u1", own)},
            sources=[open_data("URA Master Plan Land Use", "Urban Redevelopment Authority", LANDUSE, on), OSM],
            measured="where land for homes ends at the street, and where the houses and apartment blocks stand",
            estimated="that a wall stands on that edge, its height and look, and where each gate is. Walls between neighbours are not drawn, because the edges of single plots are not in open data",
            checks=[dict(name=n, lat=la, lon=lo, within=m, url=u) for n, la, lo, m, u in CHECKS])


def cut(g, most):
    """A line in pieces of at most so many metres."""
    n = max(1, int(np.ceil(g.length / most)))
    return [shapely.ops.substring(g, k / n, (k + 1) / n, normalized=True) for k in range(n)]


# Housing estates, as in gardens.py
CHECKS = [("Serangoon Gardens", 1.3636, 103.8659, 300, "https://en.wikipedia.org/wiki/Serangoon_Gardens"), ("Opera Estate", 1.3178, 103.9247, 300, "https://en.wikipedia.org/wiki/Opera_Estate"),
          ("Sembawang Hills Estate", 1.3727, 103.8290, 300, "https://en.wikipedia.org/wiki/Sembawang_Hills_Estate")]

if __name__ == "__main__":
    main()
