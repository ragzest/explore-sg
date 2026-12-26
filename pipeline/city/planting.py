"""Shrubs, hedges, undergrowth and tree pits. Usage: python pipeline/city/planting.py, after trees.py

Low plants come from the same canopy map as the trees: patches where nothing within a few metres is taller than a person or so.
"""
import json
import multiprocessing
import sys

import numpy as np
import shapely
from scipy import ndimage
from shapely.strtree import STRtree

from PIL import Image

import canopy
import cover
import trees
from common import DEST, TILE_M, UNIT, publish
from config import OUT
from container import unpack

PIT, SHRUB, HEDGE, FLOWER, FERN, BRIDGE = range(6)
ESPLANADE = [(2288, -8100), (2340, -7815)]   # the middle of the bridge
STEP = 5.5                                   # one plant per square of this side
GREEN = (2, 3, 4, 11, 12)                    # park, forest, grass, wetland, golf
ESTATE = 17                                  # estate ground, painted as grass and paving mixed
SOIL = (*GREEN, ESTATE)
PAVED = (9, 13)                              # plaza, built-up plot


def grid(key):
    """Every tree of a tile as x, y, crown radius, shape, clump."""
    path = DEST / "trees" / f"{key[0]}_{key[1]}.bin"
    if not path.exists():
        return np.empty((0, 5))
    _, s = unpack(path.read_bytes())
    xy = s["p_xy"].reshape(-1, 2) * UNIT + (np.array(key) + .5) * TILE_M
    return np.column_stack([xy, s["p_r"] / 2, s["p_kind"] % trees.CLUMP, (s["p_kind"] & trees.CLUMP) > 0])


def inside(points, shapes):
    out = np.zeros(len(points), bool)
    if len(shapes) and len(points):
        out[STRtree(points).query(shapes, predicate="intersects")[1]] = True
    return out


def soil(q, A, green):
    """Where the app paints something a plant can grow in: a park, a verge, or plain land that the satellites saw green."""
    P = shapely.points(q)
    kind = np.zeros(len(q), int)
    if len(A.area):
        i, j = STRtree(A.area).query(P, predicate="intersects")
        order = np.argsort(-shapely.area(A.area[j]), kind="stable")      # the smallest shape lies on top
        kind[i[order]] = A.area_kind[j[order]]
    x, y = ((q - [cover.X0, cover.Y1]) / [cover.CELL, -cover.CELL]).astype(int).T
    seen = GROWN[np.clip(y, 0, cover.H - 1), np.clip(x, 0, cover.W - 1)] > .5
    return np.isin(kind, green) | (kind == 0) & seen | inside(P, A.beside[A.beside_kind == 2])


def bridges():
    """Bougainvillea in the median of Esplanade Bridge, one bed every 2 m, as photos show it. Medians come from decks.bin."""
    _, s = unpack((OUT / "decks.bin").read_bytes())
    p, start, out = s["d_xy"].reshape(-1, 2) / 10, np.concatenate([[0], np.cumsum(s["d_n"].astype(int))]), []
    near = shapely.dwithin(shapely.LineString(ESPLANADE), shapely.points(p), 14) & (s["d_midr"] > 0) & (s["d_fit"] & 2 > 0)
    for a, b in zip(start[:-1], start[1:]):
        k = np.arange(a, b)[near[a:b]]
        if len(k) < 2 or p[k[-1], 1] < p[k[0], 1]:                  # the northbound deck, so that the bed is planted once
            continue
        way = np.gradient(p[k], axis=0)
        way /= np.hypot(*way.T)[:, None]
        line = shapely.LineString(p[k] + way @ [[0, -1], [1, 0]] * ((s["d_right"][k] + s["d_midr"][k]) / 10 + .35)[:, None])
        at = np.arange(1, line.length - 1, 2)
        q, ahead = (shapely.get_coordinates(shapely.line_interpolate_point(line, at + d)) for d in (0, .5))
        out.append(np.column_stack([q, np.arctan2(*(ahead - q).T) % (2 * np.pi), np.full(len(q), BRIDGE), np.full(len(q), 8)]))
    return np.concatenate(out)


def tile(key):
    tx, ty = key
    m = trees.MARGIN
    A = trees.Around(tx, ty)
    corner = np.array([tx, ty]) * TILE_M
    solid = np.concatenate([A.build, A.road, A.lane, A.beside[np.isin(A.beside_kind, (0, 1, 3, 5))]])
    solid = solid[~shapely.is_empty(solid)]
    S, roads = STRtree(solid), STRtree(A.road)
    green = A.area[np.isin(A.area_kind, GREEN)]
    out = []
    # ---- pits: single trees on paved ground beside a road or on a square
    t = grid(key)
    t = t[(t[:, 4] == 0) & ((t[:, 2] >= 2.4) | (t[:, 3] == trees.PALM)) & (t[:, 3] != trees.MANGROVE)]
    if len(t):
        P = shapely.points(t[:, :2])
        near = np.zeros(len(t), bool)
        if len(A.road):
            near[roads.query(P, predicate="dwithin", distance=7)[0]] = True
        walk = inside(P, shapely.buffer(A.beside[A.beside_kind == 1], .4)) | inside(P, shapely.buffer(A.beside[A.beside_kind == 0], 1.2))
        square = inside(P, A.area[np.isin(A.area_kind, PAVED)])
        lawn = inside(P, green) | inside(P, A.beside[A.beside_kind == 2])
        pit = (near | walk | square) & ~lawn
        xy, r = t[pit, :2], t[pit, 2]
        turn = np.zeros(len(xy))
        if len(xy) and len(solid):
            # Square to the nearest kerb or wall
            i, _ = S.query_nearest(shapely.points(xy), return_distance=True, all_matches=False)
            line = shapely.get_coordinates(shapely.shortest_line(shapely.points(xy)[i[0]], shapely.boundary(solid[i[1]]))).reshape(-1, 2, 2)
            v = line[:, 1] - line[:, 0]
            turn[i[0]] = np.arctan2(v[:, 0], v[:, 1])
        out.append(np.column_stack([xy, turn % (2 * np.pi), np.full(len(xy), PIT), np.where(r > 4, 18, 14)]))    # side in tenths of a metre
    # ---- low plants
    h = canopy.read(tx, ty, m)
    low = (h >= .9) & (h < 2.6) & (ndimage.maximum_filter(h, 7) < 3.4)
    y, x = np.nonzero(low[m:-m, m:-m])
    cell = np.unique(np.column_stack([x // STEP, y // STEP]), axis=0)
    xy = (cell + .5) * STEP + corner
    # ---- undergrowth at the edge of the forest along roads and paths, where people can see it
    ways = np.concatenate([A.road, A.beside[A.beside_kind == 0]])
    wood = A.area[A.area_kind == 3]
    fern = np.empty((0, 2))
    if len(ways) and len(wood):
        gx, gy = np.meshgrid(np.arange(0, TILE_M, 3.6), np.arange(0, TILE_M, 3.6))
        q = np.column_stack([gx.ravel(), gy.ravel()]) + 1.8 + corner
        q = q + (np.column_stack([trees.noise(q, .5, 11), trees.noise(q, .5, 12)]) - .5) * 2.6
        P = shapely.points(q)
        beside = np.zeros(len(q), bool)
        beside[np.unique(STRtree(P).query(ways[~shapely.is_empty(ways)], predicate="dwithin", distance=11)[1])] = True
        fern = q[beside]
        fern = fern[inside(shapely.points(fern), wood) & (trees.noise(fern, .5, 13) < .42)]
    xy = xy + (np.column_stack([trees.noise(xy, .5, 7), trees.noise(xy, .5, 8)]) - .5) * 1.4 if len(xy) else xy
    q = np.concatenate([xy, fern])
    if len(q):
        P = shapely.points(q)
        ok = shapely.distance(trees.LAND, P) < 1
        if len(solid):
            ok[S.query(P, predicate="dwithin", distance=.8)[0]] = False
        bare = A.area[np.isin(A.area_kind, trees.BARE)]
        ok &= ~inside(P, bare)
        seen = np.zeros(len(q), bool)                              # farther from any road or path nobody comes close enough to see them
        if len(ways):
            seen[STRtree(ways[~shapely.is_empty(ways)]).query(P, predicate="dwithin", distance=22)[0]] = True
        ok &= seen & soil(q, A, SOIL)
        ok[trees.DECKS.query(P, predicate="intersects")[0]] = False
        wild = np.arange(len(q)) >= len(xy)
        u, patch = trees.noise(q, .5, 9), trees.noise(q, 40, 10)
        kind = np.where(wild, np.where(u < .6, FERN, SHRUB), np.where(patch < .3, HEDGE, np.where(patch < .42, FLOWER, SHRUB)))
        tall = np.full(len(q), 11.) + 7 * u
        gx = np.clip((q - corner).astype(int) + m, 0, h.shape[0] - 1)
        tall = np.where(wild, tall, np.clip(h[gx[:, 1], gx[:, 0]] * 10, 8, 24))
        turn = np.zeros(len(q))                                     # the renderer turns the others at random
        run = np.full(len(q), 99.)
        if len(solid):                                             # hedges run along whatever they stand beside
            i = S.query_nearest(P, max_distance=12, all_matches=False)
            line = shapely.get_coordinates(shapely.shortest_line(P[i[0]], solid[i[1]])).reshape(-1, 2, 2)
            v = line[:, 1] - line[:, 0]
            run[i[0]] = np.hypot(*v.T)
            turn[i[0]] = np.where(kind[i[0]] == HEDGE, np.arctan2(v[:, 0], v[:, 1]) % (2 * np.pi), turn[i[0]])
        kind = np.where((kind == HEDGE) & (run > 4), SHRUB, kind)  # one that stands by itself is no hedge
        out.append(np.column_stack([np.round(q * 2) / 2, turn, kind, tall])[ok])
    out = np.concatenate(out) if out else np.empty((0, 5))
    keep = (np.floor(out[:, :2] / TILE_M) == [tx, ty]).all(1)
    return out[keep]


def main():
    global GROWN
    GROWN = np.asarray(Image.open(DEST / "cover" / "cover.webp").convert("RGB")).sum(2) / 255
    coast, date = trees.prepare()
    keys = sorted(trees.TILES)
    keys = [k for k in keys if trees.LAND.intersects(shapely.box(k[0] * TILE_M, k[1] * TILE_M, (k[0] + 1) * TILE_M, (k[1] + 1) * TILE_M))]
    if len(sys.argv) > 1:
        keys = [tuple(map(int, a.split(","))) for a in sys.argv[1:]]
    with multiprocessing.get_context("fork").Pool(4) as pool:
        c = np.concatenate([*(r for r in pool.imap(tile, keys, chunksize=2) if len(r)), bridges()])
    print(dict(zip(("pit", "shrub", "hedge", "flower", "fern", "bridge"), np.bincount(c[:, 3].astype(int), minlength=6).tolist())))
    old = json.loads((DEST / "trees" / "manifest.json").read_text())
    publish(
        "planting", "Shrubs and tree pits", c[:, :2], heading=np.rint(c[:, 2] / (2 * np.pi) * 32) % 32 / 32 * 2 * np.pi, kind=c[:, 3].astype(int), items={"p_h": ("u1", np.rint(c[:, 4] / 2).astype(int) * 2)},
        measured="where low plants grow and how tall they are, worked out from satellite pictures taken between 2015 and 2019",
        estimated="what kind of plant each one is (only the bougainvillea on Esplanade Bridge is known, from a photo of 2012), the undergrowth along forest roads and paths, and the pits around trees that stand on paved ground",
        sources=[s for s in old["sources"] if s["name"].startswith(("Canopy", "OpenStreetMap"))],
        checks=[dict(name=n, lat=lat, lon=lon, within=120, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in trees.CHECKS if n != "Sungei Buloh"])


if __name__ == "__main__":
    main()
