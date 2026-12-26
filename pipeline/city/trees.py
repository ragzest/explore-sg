"""Trees, found one by one in a satellite map of the canopy. Usage: python pipeline/city/trees.py
`python pipeline/city/trees.py grove` puts palms round the Supertrees. Run it after the trees were found again.
After a change of paths or roads, `python pipeline/city/trees.py clear` moves the trees and shrubs that now stand in the way, or takes them out.

Needs public/data (tiles, streets, decks), because trunks are kept out of the buildings and roads that are drawn.
The method and its limits are in docs/city/trees.md.
"""
import json
import multiprocessing
import re
import sys

import numpy as np
import shapely
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

import canopy
import keepclear
from common import DEST, OUT_LAND, RAW, TILE_M, UNIT, data_gov, open_data, publish, scene
from config import OUT, OVERTURE_RELEASE, ROOT
from container import pack, unpack

# Shapes the renderer can draw. The order is shared with src/city/trees/species.ts
RAIN, ANGSANA, FLAME, BROAD, PINK, PALM, FOREST, MANGROVE, SMALL, CONIFER, FIG = range(11)
CLUMP = 64                                   # added for four forest trees stored as one
KNOWN = 128                                  # added to the shape when the species is on record
# First match wins. Botanical and common names, as NParks and OpenStreetMap write them
NAMES = [(r"samanea|rain ?tree|albizia|pithecellobium|enterolobium|pseudalbizzia|parkia", RAIN), (r"pterocarpus|angsana|dalbergia", ANGSANA),
         (r"peltophorum|yellow flame|delonix|flame.of|libidibia|xanthostemon|cassia", FLAME), (r"ficus|banyan|fig\b", FIG),
         (r"tabebuia|trumpet|lagerstroemia|plumeria|frangipani|bougainvillea|cratoxylum", PINK),
         (r"arec|palm|phoenix|cocos|coconut|roystonea|livistona|palm", PALM), (r"sonneratia|rhizophora|avicennia|bruguiera|mangrove", MANGROVE),
         (r"casuarina|araucaria|podocarpus|dacrycarpus|pinus|needle", CONIFER),
         (r"dipterocarpus|dryobalanops|shorea|hopea|koompassia|dyera|alstonia|jelutong|ceiba|kapok|durio|artocarpus", FOREST),
         (r"[a-z]", BROAD)]
SIZE = {RAIN: (18, 10), ANGSANA: (17, 7), FLAME: (12, 5), BROAD: (13, 4.5), PINK: (8, 3), PALM: (10, 2.2), FOREST: (28, 8), MANGROVE: (8, 3),
        SMALL: (5, 2), CONIFER: (14, 2.5), FIG: (18, 9)}
IMAGES = 2018                                # the satellite pictures are from 2017 to 2019
MARGIN = 40
ASIDE, VERGE, LEAFY = 2.5, .3, .45           # metres: how far `clear` may move a trunk, the grass between it and a path, and what a shrub keeps from the edge
LOT_W, LOT_L = 2.4, 4.8                      # a car parking lot, as in carparks.py
CLUMP_M = 22                                 # side of the square that a forest clump covers
A_WATER, A_PARK, A_FOREST, A_WETLAND, A_GOLF = 5, 2, 3, 11, 12
GREEN = {A_PARK: 1, A_FOREST: 2, A_WETLAND: 3, A_GOLF: 1}
BARE = (5, 7, 8, 10)                         # water, pitches, pools, runways
NO_POINTS = np.empty((0, 2))


def areas(s, name, step, at):
    """Polygons of one section group, with their kind."""
    xy, counts, kinds = s[f"{name}_xy"].reshape(-1, 2) * step + at, s[f"{name}_n"].astype(int), s.get(f"{name}_kind")
    start, out, r = np.concatenate([[0], np.cumsum(counts)]), [], 0
    for rings in s[f"{name}_rings"].astype(int):
        ring = [xy[start[i]:start[i + 1]] for i in range(r, r + rings) if counts[i] > 2]
        out.append(shapely.Polygon(ring[0], ring[1:]) if ring else shapely.Polygon())
        r += rings
    out = shapely.make_valid(np.array(out, object))
    odd = ~np.isin(shapely.get_type_id(out), (3, 6))
    out[odd] = shapely.buffer(out[odd], 0)                          # leaves out stray lines
    return out, kinds if kinds is not None else np.zeros(len(out), int)


def lanes(tile):
    """The asphalt of the HDB car parks of a tile without the rows of lots."""
    p = DEST / "carparks" / f"a{tile[0]}_{tile[1]}.bin"
    if not p.exists():
        return np.empty(0, object)
    _, s = unpack(p.read_bytes())
    at = (np.array(tile) + .5) * TILE_M
    g, _ = areas(s, "s", .05, at)
    turn = s["w_dir"] / 65536 * 2 * np.pi
    along, into = np.column_stack([np.cos(turn), -np.sin(turn)]), np.column_stack([np.sin(turn), np.cos(turn)])
    start, end = s["w_xy"].reshape(-1, 2) * .05 + at - 1.3 * along, (s["w_n"] * LOT_W + 2.6)[:, None] * along     # a lot left out for a trunk is no lane
    rows = shapely.polygons(np.stack([start, start + end, start + end + LOT_L * into, start + LOT_L * into], 1))
    taken = np.array([shapely.union_all(rows[s["w_of"] == i]) for i in range(len(g))], object)
    return shapely.buffer(shapely.buffer(shapely.difference(g, taken), -1.6), 1.6)     # nor are the gaps between lots


def lots(tile):
    """The whole asphalt of the HDB car parks in and around a tile."""
    out = [np.empty(0, object)]
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            p = DEST / "carparks" / f"a{tile[0] + x}_{tile[1] + y}.bin"
            if p.exists():
                out.append(areas(unpack(p.read_bytes())[1], "s", .05, (np.array(tile) + [x, y] + .5) * TILE_M)[0])
    return np.concatenate(out)


class Around:
    """What is drawn on and next to one tile."""
    def __init__(self, tx, ty):
        box = shapely.box(tx * TILE_M - MARGIN, ty * TILE_M - MARGIN, (tx + 1) * TILE_M + MARGIN, (ty + 1) * TILE_M + MARGIN)
        got = {k: ([], []) for k in ("build", "area", "road", "beside")}
        years, tops = [], []
        def add(k, g, kind):
            keep = shapely.intersects(g, box)
            got[k][0].append(g[keep])
            got[k][1].append(np.asarray(kind)[keep])
            return keep
        big = np.sort(BIG[0].query(box, predicate="intersects"))
        add("area", BIG[0].geometries[big], BIG[1][big])
        for x in (tx - 1, tx, tx + 1):
            for y in (ty - 1, ty, ty + 1):
                at = (np.array([x, y]) + .5) * TILE_M
                if (x, y) in TILES:
                    _, s = unpack((OUT / "tiles" / f"{TILES[x, y]}.bin").read_bytes())
                    g, _ = areas(s, "b", .1, at)
                    keep = add("build", g, s["b_cat"])
                    years.append(s["b_year"][keep])
                    tops.append(np.column_stack([s["b_base"], s["b_top"]])[keep] / 10)
                    add("area", *areas(s, "a", .1, at))
                p = OUT / "streets" / f"{x}_{y}.bin"
                if p.exists():
                    _, s = unpack(p.read_bytes())
                    add("road", *areas(s, "a", .025, at))
                    add("beside", *areas(s, "p", .025, at))
        for k, (g, kind) in got.items():
            setattr(self, k, np.concatenate(g) if g else np.empty(0, object))
            setattr(self, k + "_kind", np.concatenate(kind).astype(int) if kind else np.empty(0, int))
        self.lane = np.concatenate([lanes((x, y)) for x in (tx - 1, tx, tx + 1) for y in (ty - 1, ty, ty + 1)])
        self.lane = self.lane[shapely.intersects(self.lane, box) & ~shapely.is_empty(self.lane)]
        self.tall = np.concatenate(tops) if tops else np.empty((0, 2))      # metres from the ground to the underside and the roof
        self.year = np.concatenate(years).astype(int) if years else np.empty(0, int)


def crowns(h):
    """Treetops of a height map, as x, y, height and crown radius in metres from its south-west corner.

    A treetop is the highest point within a window that grows with height, because taller trees have wider crowns.
    """
    a = ndimage.gaussian_filter(h, 1.1)
    a += np.random.default_rng(1).uniform(0, 1e-3, a.shape, )      # breaks ties on flat crowns
    leafy = h > 2.4
    top = np.zeros(h.shape, bool)
    for low, high, size in ((2.4, 6, 5), (6, 10, 7), (10, 16, 9), (16, 99, 11)):
        top |= (a >= low) & (a < high) & (ndimage.maximum_filter(a, size) == a)
    top &= leafy
    y, x = np.nonzero(top)
    if not len(x):
        return np.empty((0, 4))
    # Rows of trees that grew into one another leave long ridges. Stand another tree wherever a crown would be too long
    p = np.column_stack([x, y])
    gy, gx = np.nonzero(leafy)
    cells = np.column_stack([gx, gy])
    tall = a[gy, gx]
    for _ in range(4):
        d, near = cKDTree(p).query(cells)
        reach = 3.5 + .38 * tall
        far = np.nonzero(d > reach)[0]
        if not len(far):
            break
        far = far[np.argsort(-d[far] / reach[far], kind="stable")]
        # one per 8 m cell and round, so that new ones do not crowd each other
        _, first = np.unique((cells[far] // 8) @ np.array([1, 100000]), return_index=True)
        p = np.concatenate([p, cells[far[np.sort(first)]]])
    d, near = cKDTree(p).query(cells)
    area = np.bincount(near, minlength=len(p))
    peak = np.zeros(len(p))
    np.maximum.at(peak, near, h[gy, gx])
    ok = area >= np.where(peak < 5, 20, 11)                         # smaller ones are shrubs
    return np.column_stack([p + .5, peak, np.sqrt(area / np.pi) * 1.12])[ok]


def noise(xy, cell, seed):
    """A steady number from 0 to 1 for each patch of ground, so neighbours along a road share a species."""
    c = np.floor(np.asarray(xy) / cell).astype(np.int64)
    v = (c[:, 0] * 73856093 ^ c[:, 1] * 19349663 ^ seed * 83492791) & 0xffffffff
    v = (v ^ v >> 13) * 1274126177 & 0xffffffff
    return ((v ^ v >> 16) & 0xffff) / 65536


def pick(u, table):
    """Chooses from [(share, shape), ...] with u from 0 to 1."""
    share = np.cumsum([s for s, _ in table])
    return np.array([k for _, k in table])[np.searchsorted(share / share[-1], u, side="right").clip(0, len(table) - 1)]


def guess(xy, h, r, zone, road, sea):
    """The likely shape of a tree from its size and surroundings. An estimate: no open dataset lists the species."""
    n = len(xy)
    own, block = noise(xy, .5, 1), np.where(road < 16, noise(xy, 260, 2), noise(xy, 45, 3))
    u = np.where(noise(xy, .5, 5) < .82, block, own)              # most of a row matches, a few do not
    out = pick(u, [(4, BROAD), (2, ANGSANA), (2, FLAME), (1, FIG)])
    big, small = r > 5.6, (r < 2.6) | (h < 6)
    out = np.where(big, pick(u, [(6, RAIN), (2, ANGSANA), (1, FIG), (1, BROAD)]), out)
    out = np.where(small, pick(u, [(4, SMALL), (3, PINK), (2, BROAD)]), out)
    out = np.where((r < 3) & (h > 6), pick(u, [(3, PALM), (4, BROAD), (1, CONIFER), (1, PINK)]), out)
    wild = zone == 2
    out = np.where(wild, np.where((h > 19) | (own < .35), FOREST, BROAD), out)
    out = np.where(wild & (h < 6), SMALL, out)
    shore = (sea < 160) & (r < 7) & (h > 5) & (h < 22) & (zone < 3)
    out = np.where(shore & (own < .42), PALM, np.where(shore & (own > .84), CONIFER, out))
    out = np.where(zone == 3, MANGROVE, out)
    return out


def clear_of_walls(c, build, tall):
    """Crown radii that reach no more than a metre into a building. A roof below the lowest branches is not in the way."""
    out = c[:, 3].copy()
    if len(build):
        q, hit = STRtree(build).query(shapely.points(c[:, :2]), predicate="dwithin", distance=c[:, 3])
        met = (tall[hit, 1] > .4 * c[q, 2]) & (tall[hit, 0] < c[q, 2])
        q, hit = q[met], hit[met]
        np.minimum.at(out, q, np.maximum(1.5, 1 + shapely.distance(shapely.points(c[q, :2]), build[hit])))
    return out


def in_the_way(c, tx, ty):
    """Trees whose trunk leaves no room for a bicycle in the middle of a road or path of public/data/nav."""
    lines = []
    for x in (tx - 1, tx, tx + 1):
        for y in (ty - 1, ty, ty + 1):
            p = OUT / "nav" / f"{x}_{y}.bin"
            if p.exists():
                _, s = unpack(p.read_bytes())
                n = s["e_n"].astype(int)
                g = shapely.linestrings(s["e_xy"].reshape(-1, 2) / 10 + (np.array([x, y]) + .5) * TILE_M, indices=np.repeat(np.arange(len(n)), n))
                lines.append(g[(s["e_flags"] & 16 == 0) & (s["e_level"] == 5)])      # on the ground: levels are stored with 5 added
    out = np.zeros(len(c), bool)
    if lines:
        out[STRtree(np.concatenate(lines)).query(shapely.points(c[:, :2]), predicate="dwithin", distance=.4 + .07 * c[:, 3])[0]] = True
    return out & (c[:, 4] != 1)


def tile(key):
    tx, ty = key
    side = TILE_M + 2 * MARGIN
    corner = np.array([tx * TILE_M - MARGIN, ty * TILE_M - MARGIN])
    c = crowns(canopy.read(tx, ty, MARGIN))
    c = np.column_stack([c, np.zeros(len(c))]) if len(c) else np.empty((0, 5))
    c[:, :2] += corner
    A = Around(tx, ty)
    walls, tall = A.build, A.tall
    # Built after the pictures were taken: the wood that stood there is gone, and its new trees are not in the map yet
    new = A.build[(A.year + 1900 >= IMAGES) & (A.year > 0)]
    if len(new) and len(c):
        p = shapely.points(c[:, :2])
        gone = np.zeros(len(c), bool)
        gone[STRtree(p).query(new, predicate="dwithin", distance=55)[1]] = True
        old = A.build[(A.year + 1900 < IMAGES) | (A.year == 0)]
        near_old = np.zeros(len(c), bool)
        near_old[STRtree(p).query(old, predicate="dwithin", distance=30)[1]] = True
        c = c[~(gone & ~near_old)]
    if len(SITES) and len(c):
        c = c[~np.isin(np.arange(len(c)), STRtree(shapely.points(c[:, :2])).query(SITES, predicate="intersects")[1])]
    if len(new):
        verge = A.beside[A.beside_kind == 2]
        verge = verge[np.unique(STRtree(verge).query(new, predicate="dwithin", distance=90)[1])] if len(verge) else verge
        for g in verge:                                             # young trees every 9 m on the verges beside new blocks
            if g.is_empty or g.area < 12:
                continue
            x0, y0, x1, y1 = np.floor(np.array(g.bounds) / 9) * 9
            gx, gy = np.meshgrid(np.arange(x0, x1 + 9, 9), np.arange(y0, y1 + 9, 9))
            q = np.column_stack([gx.ravel(), gy.ravel()]) + 4.5
            q = q[shapely.dwithin(g, shapely.points(q), 3)]
            if len(q):
                q = shapely.get_coordinates(shapely.shortest_line(shapely.buffer(g, -.6) if shapely.buffer(g, -.6).area > 0 else g, shapely.points(q)))[::2]
                c = np.concatenate([c, np.column_stack([q, np.full(len(q), 7.), np.full(len(q), 2.7), np.full(len(q), 2)])])
    inside = lambda q: ((q >= [tx * TILE_M, ty * TILE_M]) & (q < [(tx + 1) * TILE_M, (ty + 1) * TILE_M])).all(1)
    # Trees on record replace the nearest one found from above
    kind = np.full(len(c), -1)
    m = MAPPED[((MAPPED[:, :2] >= corner) & (MAPPED[:, :2] < corner + side)).all(1)]
    if len(m):
        if len(c):
            d, i = cKDTree(c[:, :2]).query(m[:, :2])
            order, used = np.argsort(d, kind="stable"), set()
            for j in order:
                if d[j] > max(4, .7 * c[i[j], 3]) or i[j] in used:
                    continue
                used.add(i[j])
                m[j, 2:4] = np.maximum(c[i[j], 2:4], m[j, 2:4] * m[j, 5])     # heritage trees keep a worthy size
            keep = np.ones(len(c), bool)
            keep[list(used)] = False
            c, kind = c[keep], kind[keep]
        c, kind = np.concatenate([c, np.column_stack([m[:, :4], np.ones(len(m))])]), np.concatenate([kind, m[:, 4].astype(int)])
    if not len(c):
        return None
    P = shapely.points(c[:, :2])
    ok = np.ones(len(c), bool)
    # A crown often reaches over the road or a roof, and then its top is not where the trunk is. Step back to open ground
    # Forecourts of petrol stations reach 5 m past the canopy, which is a mapped building
    if len(A.build) and len(PETROL):
        court = np.unique(STRtree(A.build).query(PETROL, predicate="intersects")[1])
        A.build = np.concatenate([A.build, shapely.buffer(A.build[court], 5, join_style="mitre")])
    A.build = np.concatenate([A.build, SHELTERS[shapely.intersects(SHELTERS, shapely.box(*corner, *(corner + side)))]])
    A.build, A.road = A.build[~shapely.is_empty(A.build)], A.road[~shapely.is_empty(A.road)]
    solid = np.concatenate([A.build, A.road, A.lane, A.beside[np.isin(A.beside_kind, (0, 1, 5)) & ~shapely.is_empty(A.beside)]])
    if len(solid):
        wall = np.concatenate([np.full(len(A.build), .9), np.full(len(A.road) + len(A.lane), .9), np.full(len(solid) - len(A.build) - len(A.road) - len(A.lane), .35)])
        # A thick trunk needs more room beside a path, or it would stand in the way of whoever uses it
        room = lambda q, hit: np.maximum(wall[hit], np.clip(.07 * c[q, 3] + .1, 0, .9))
        T = STRtree(solid)
        for _ in range(3):
            q, hit = T.query(P, predicate="dwithin", distance=.9)
            bad = shapely.distance(P[q], solid[hit]) < room(q, hit) - .02
            q, hit = q[bad], hit[bad]
            if not len(q):
                break
            first = np.unique(q, return_index=True)[1]
            q, hit = q[first], hit[first]
            edge = shapely.boundary(solid[hit])
            to = shapely.get_coordinates(shapely.shortest_line(P[q], edge)).reshape(-1, 2, 2)
            way = to[:, 1] - to[:, 0]
            length = np.hypot(*way.T)
            within = shapely.contains(solid[hit], P[q])
            unit = way / np.maximum(length, 1e-6)[:, None] * np.where(within, 1, -1)[:, None]
            c[q, :2] = to[:, 1] + unit * (room(q, hit) + .05)[:, None]
            ok[q[length > np.where(within, 1.6 + .55 * c[q, 3], 9)]] = False
            P = shapely.points(c[:, :2])
        q, hit = T.query(P, predicate="dwithin", distance=.9)
        ok[q[shapely.distance(P[q], solid[hit]) < np.minimum(wall[hit], .6) - .3]] = False
    bare = A.area[np.isin(A.area_kind, BARE)]
    if len(bare):
        q, _ = STRtree(P).query(bare, predicate="intersects")[::-1]
        ok[q[c[q, 4] != 1]] = False
    if len(DECKS):
        ok[DECKS.query(P, predicate="intersects")[0]] = False
    ok &= inside(c[:, :2]) & (shapely.distance(LAND, P) < 5)
    c, kind = c[ok], kind[ok]
    if not len(c):
        return None
    # Trunks that ended up on the same spot: the larger crown stays, trees on record first
    order = np.argsort(-(c[:, 3] + 100 * (c[:, 4] == 1)), kind="stable")
    c, kind = c[order], kind[order]
    q, near = cKDTree(c[:, :2]).query(c[:, :2], k=2, distance_upper_bound=2.2) if len(c) > 1 else (np.full((len(c), 2), np.inf), None)
    if near is not None:
        drop = np.isfinite(q[:, 1]) & (near.min(1) < np.arange(len(c))) & (c[:, 4] != 1)
        c, kind = c[~drop], kind[~drop]
    P = shapely.points(c[:, :2])
    zone, road = np.zeros(len(c), int), np.full(len(c), 99.)
    for k, z in GREEN.items():
        g = A.area[A.area_kind == k]
        if len(g):
            zone[STRtree(P).query(g, predicate="intersects")[1]] = z
    if len(HABITAT):
        zone[HABITAT.query(P, predicate="intersects")[0]] = 3
    if len(A.road):
        i, d = STRtree(A.road).query_nearest(P, max_distance=20, return_distance=True, all_matches=False)
        road[i[0]] = d
    zone[(road < 9) & (zone == 2)] = 1
    sea = shapely.distance(SHORE, P)
    rest = kind < 0
    kind[rest] = guess(c[rest, :2], c[rest, 2], c[rest, 3], zone[rest], road[rest], sea[rest])
    plain = kind % KNOWN
    slim = np.isin(plain, (PALM, CONIFER))
    c[slim, 3] = np.minimum(c[slim, 3], 3.4)                        # what else their patch of canopy holds is not known
    # To keep the files small, closed forest is stored as clumps that the renderer unfolds into four trees each, where nothing
    # drawn is near. Elsewhere only the tallest tree of each square is kept, widened to cover what it stands for
    free = c[:, 4] == 0
    wood = np.isin(zone, (2, 3)) & free
    if wood.any():
        cell = np.floor(c[:, :2] / CLUMP_M)
        key_ = cell @ np.array([1, 100000])
        near = np.zeros(len(c), bool)
        centre = shapely.points((cell + .5) * CLUMP_M)
        if len(solid):
            near[np.unique(T.query(centre, predicate="dwithin", distance=12)[0])] = True
        _, back, n = np.unique(np.where(wood & ~near, key_, np.arange(len(c)) + .5), return_inverse=True, return_counts=True)
        inner = wood & ~near & (n[back] >= 3) & inside((cell + .5) * CLUMP_M)
        order = np.argsort(-c[:, 2], kind="stable")
        order = order[inner[order]]
        lead = order[np.unique(key_[order], return_index=True)[1]]
        c[lead, :2] = (cell[lead] + .5) * CLUMP_M
        c[lead, 3] = CLUMP_M * .3
        kind[lead] += CLUMP
        keep = ~inner
        keep[lead] = True
        c, kind, plain, zone, wood, free = c[keep], kind[keep], plain[keep], zone[keep], wood[keep], free[keep]
    room = np.where(wood, 12., np.where(plain == PALM, 4., 7.))
    order = np.argsort(-c[:, 2], kind="stable")
    cell = np.floor(c[order, :2] / room[order, None]) @ np.array([1, 100000]) + room[order] * 1e10
    single = (free & (kind & CLUMP == 0))[order]
    names, first, back = np.unique(np.where(single, cell, np.arange(len(c)) + .5), return_index=True, return_inverse=True)
    keep = order[first]
    covered = np.sqrt(np.bincount(back, weights=c[order, 3] ** 2))
    c[keep, 3] = np.minimum(covered, np.maximum(c[keep, 3], room[keep] * .55))
    c[:, :2] = np.where((c[:, 4] == 1)[:, None], c[:, :2], np.floor(c[:, :2] * 2) / 2 + .25)
    keep = np.sort(keep[~in_the_way(c[keep], tx, ty) | (kind[keep] & CLUMP > 0)])
    one = keep[kind[keep] & CLUMP == 0]
    c[one, 3] = clear_of_walls(c[one], walls, tall)
    return key, c[keep, :4], kind[keep], plain[keep], c[keep, 4], zone[keep]


def recorded():
    """Heritage trees from NParks and trees in OpenStreetMap: x, y, height, crown radius, shape, 1 for heritage."""
    import pyarrow.parquet as pq
    path, date = data_gov("d_644ff187b6d14d6316f47284a4a6c81f", "heritage_trees.geojson")
    out, names = [], []
    for f in json.loads(path.read_text())["features"]:
        lon, lat = f["geometry"]["coordinates"][:2]
        text = f["properties"]["NAME"] + " " + f["properties"]["DESCRIPTION"]
        k = next(k for p, k in NAMES if re.search(p, text.lower()))
        h, r = SIZE[k]
        out.append([*scene(lon, lat)[0], h * 1.25, r * 1.25, k + KNOWN, 1])
        names.append(text)
    table = pq.read_table(RAW / "land.parquet", columns=["class", "geometry", "source_tags"], filters=[("class", "in", ["tree", "tree_row"])]).to_pylist()
    seen = cKDTree(np.array(out)[:, :2])
    for t in table:
        g = shapely.from_wkb(t["geometry"])
        if g.geom_type not in ("Point", "LineString"):
            continue
        tags = dict(t["source_tags"] or [])
        text = " ".join(str(tags.get(k, "")) for k in ("species", "genus", "species:en", "taxon", "taxon:en", "description")).lower()
        k = next((k for p, k in NAMES if text.strip() and re.search(p, text)), -1)
        if tags.get("leaf_type") == "palm":
            k = PALM
        if g.geom_type == "Point":
            at = np.array(g.coords)[:, :2]
        else:                                                      # a mapped row, with no count: one every 8 m
            line = shapely.LineString(scene(*np.array(g.coords)[:, :2].T))
            at = shapely.get_coordinates(shapely.line_interpolate_point(line, np.arange(1, max(2, line.length), 8)))
        xy = scene(*at.T) if g.geom_type == "Point" else at
        for p in xy:
            if g.geom_type != "Point" and k < 0:
                continue                                            # rows with no species say nothing the canopy map does not
            if seen.query(p)[0] < 8:
                continue
            h, r = SIZE.get(k, (9, 3.2))
            out.append([*p, h * .8, r * .8, k + KNOWN if k >= 0 else -1, 0])
    return np.array(out), date


def grounds():
    """What Around needs, from files that the app loads."""
    global BIG, TILES, LAND
    TILES = {(t[0], t[1]): i for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"])}
    _, s = unpack(OUT_LAND.read_bytes())
    g, kind = areas(s, "a", 1, 0)
    LAND = shapely.union_all(g[kind == 0])
    # Aprons, taxiways and runways as the airport part draws them. They count as runways
    field, _ = areas(unpack((DEST / "airport" / "field.bin").read_bytes())[1], "g", .1, 0)
    g, kind = np.concatenate([g, field]), np.concatenate([kind, np.full(len(field), 10)])
    BIG = STRtree(g[kind > 1]), kind[kind > 1]                      # areas over 2,500 m2. Smaller ones are in the tiles


def prepare():
    global PETROL, SHELTERS, MAPPED, DECKS, SHORE, HABITAT, SITES
    import pyarrow.parquet as pq
    grounds()
    petrol = DEST / "petrol" / "manifest.json"
    PETROL = shapely.points(np.array(json.loads(petrol.read_text())["replaces"]).reshape(-1, 2)) if petrol.exists() else np.empty(0, object)
    stops = json.loads((ROOT / "public" / "bus" / "bus.json").read_text())["stops"]
    SHELTERS = shapely.buffer(shapely.points(np.array([s[3:5] for s in stops], float)), 3.5, quad_segs=2)
    canopy.fetch(LAND)
    SHORE = shapely.simplify(shapely.boundary(LAND), 5)
    shapely.prepare(LAND)
    shapely.prepare(SHORE)
    _, s = unpack((OUT / "decks.bin").read_bytes())
    xy, at, strips = s["d_xy"].reshape(-1, 2) / 10, 0, []
    for n in s["d_n"].astype(int):
        i = np.arange(at, at + n - 1)
        i = i[s["d_lift"][i] > 80]                                  # over 0.8 m up
        half = np.maximum(s["d_left"][i], s["d_right"][i]) / 10 + 1.5
        strips.append(shapely.buffer(shapely.linestrings(np.stack([xy[i], xy[i + 1]], axis=1)), half, quad_segs=2))
        at += n
    DECKS = STRtree(np.concatenate(strips))
    path, coast = data_gov("d_18bcfe0a1b8c77f9b4493cef72ffd717", "coastal_habitat.geojson")
    rows = [shapely.geometry.shape(f["geometry"]) for f in json.loads(path.read_text())["features"] if f["properties"]["HABITAT_TYPE"] == "Mangrove"]
    HABITAT = STRtree(shapely.make_valid(shapely.transform(np.array(rows, object), lambda c: scene(*c[:, :2].T))))
    t = pq.read_table(RAW / "land_use.parquet", columns=["class", "geometry"], filters=[("class", "in", ["construction", "brownfield"])])
    SITES = shapely.make_valid(shapely.transform(shapely.from_wkb(t["geometry"].to_numpy()), lambda c: scene(*c[:, :2].T)))
    MAPPED, tree_date = recorded()
    return coast, tree_date


# Places known for their trees, at positions from OpenStreetMap
CHECKS = [("Tembusu Lawn, Botanic Gardens", 1.3096, 103.8155), ("Rain trees of Connaught Drive", 1.2915, 103.8537), ("Bishan-Ang Mo Kio Park", 1.3630, 103.8450),
          ("East Coast Park", 1.3010, 103.9120), ("Bukit Timah summit", 1.3547, 103.7764), ("Sungei Buloh", 1.4467, 103.7300), ("Orchard Road", 1.3035, 103.8330)]


def step_aside(xy, room, tile, walls, road, own):
    """Moves points that are nearer than `room` metres to a path, or on a road, to the nearest free ground, at most ASIDE metres away.

    Returns the new places and which points found none. `walls` is what else a trunk cannot stand in or within .9 m of."""
    paths = keepclear.around(tile)
    T, S = STRtree(paths), STRtree(walls)
    bad = np.zeros(len(xy), bool)
    if len(xy) and len(paths):
        bad[T.query(shapely.points(xy), predicate="dwithin", distance=room)[0]] = True
    if len(xy) and len(road):
        bad[STRtree(road).query(shapely.points(xy), predicate="intersects")[0]] = True
    out, lost = xy.copy(), np.zeros(len(xy), bool)
    taken = cKDTree(xy) if len(xy) else None
    ring = np.array([(np.sin(a) * r, np.cos(a) * r) for r in np.arange(.25, ASIDE + .01, .25) for a in np.arange(0, 2 * np.pi, np.pi / 12)])
    for i in np.flatnonzero(bad):
        q = np.round((xy[i] + ring) / UNIT) * UNIT
        p = shapely.points(q)
        ok = own(q)
        ok[T.query(p, predicate="dwithin", distance=room[i])[0]] = False
        ok[S.query(p, predicate="dwithin", distance=.9)[0]] = False
        near = taken.query(q, k=2)
        ok &= np.where(near[1][:, 0] == i, near[0][:, 1], near[0][:, 0]) > 2.2
        if ok.any():
            out[i] = q[np.argmax(ok)]
        else:
            lost[i] = True
    return out, lost


def clear_tile(name):
    """One tile of `clear`: how many trees and shrubs moved, and how many went."""
    t = tuple(map(int, name.split("_")))
    mid = (np.array(t) + .5) * TILE_M
    A = Around(*t)
    solid = np.concatenate([A.build, A.road, lots(t), A.area[np.isin(A.area_kind, BARE)]])     # carparks.py has left room for the trunks that stand on its lots now
    solid = solid[~shapely.is_empty(solid)]
    own = lambda q: (np.floor(q / TILE_M) == t).all(1) & (np.abs(q - mid) < TILE_M / 2 - UNIT).all(1)
    f, g = DEST / "trees" / f"{name}.bin", DEST / "planting" / f"{name}.bin"
    _, s = unpack(f.read_bytes())
    xy, kind = s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_kind"].astype(int)
    shape, r = kind % CLUMP, s["p_r"] / 2
    one = kind & CLUMP == 0                                         # a clump unfolds into trees that keep off paths by themselves
    new, lost = step_aside(xy, np.where(one, np.maximum(keepclear.TRUNK[shape] * r, .1) + VERGE, 0), t, solid, A.road, own)
    new[~one], lost[~one] = xy[~one], False
    yard = np.concatenate([keepclear.yards((t[0] + i, t[1] + j)) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    if len(yard):                                                   # the wood that was cut for a bus interchange
        lost |= ~one & np.isin(np.arange(len(xy)), STRtree(yard).query(shapely.points(xy), predicate="dwithin", distance=4)[0])
    blocks = in_the_way(np.column_stack([new, s["p_h"], r, np.zeros(len(xy))]), *t)
    lost |= blocks & one & (kind & KNOWN == 0)
    known = lost & (kind & KNOWN > 0)                               # a tree on record stays where it is recorded
    new[known], lost[known] = xy[known], False
    moved = ~lost & (np.abs(new - xy) > UNIT / 2).any(1)
    save = lambda f, s, at, stay: f.write_bytes(pack({k: ({"int16": "i2", "uint8": "u1"}[str(v.dtype)], (np.rint((at - mid) / UNIT).astype("i2") if k == "p_xy" else v.reshape(len(stay), -1))[stay].ravel()) for k, v in s.items()}))
    if moved.any() or lost.any():
        save(f, s, new, ~lost)
    count = [int(moved.sum()), int(lost.sum()), 0, 0]
    if g.exists():
        _, s = unpack(g.read_bytes())
        at, kind = s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_kind"]
        to, gone = at.copy(), np.zeros(len(at), bool)
        pit = np.flatnonzero(kind == 0)
        if len(pit) and len(xy):                                    # the soil goes with its tree
            d, i = cKDTree(xy).query(at[pit])
            hit = d < .3
            to[pit[hit]], gone[pit[hit]] = new[i[hit]], lost[i[hit]]
        paths, low = keepclear.around(t), np.flatnonzero((kind > 0) & (kind != 5))      # 5 is on Esplanade Bridge
        if len(paths) and len(low):
            gone[low[np.unique(STRtree(paths).query(shapely.points(at[low]), predicate="dwithin", distance=LEAFY)[0])]] = True
        if len(A.road) and len(low):
            gone[low[np.unique(STRtree(A.road).query(shapely.points(at[low]), predicate="intersects")[0])]] = True
        if gone.any() or (to != at).any():
            save(g, s, to, ~gone)
        count[2:] = int((~gone & (to != at).any(1)).sum()), int(gone.sum())
    return count


def clear():
    """Moves trees that stand in the way of a road or path in the files there are, or takes them out. Trees on record stay."""
    grounds()
    made = {part: json.loads((DEST / part / "manifest.json").read_text()) for part in ("trees", "planting")}
    names = sys.argv[2:] or made["trees"]["tiles"]
    with multiprocessing.get_context("fork").Pool(4) as pool:
        n = np.sum(pool.map(clear_tile, names, chunksize=2), axis=0)
    for part, gone in zip(made, (n[1], n[3])):
        made[part].update(count=made[part]["count"] - int(gone), bytes=sum((DEST / part / f"{name}.bin").stat().st_size for name in made[part]["tiles"]))
        (DEST / part / "manifest.json").write_text(json.dumps(made[part], ensure_ascii=False, separators=(",", ":")))
    print(dict(zip(("trees moved", "trees taken out", "pits moved", "shrubs and pits taken out"), n.tolist())))


def grove():
    """The satellite sees the Supertrees and the planting at their feet as one wood. Photographs show palms there, with open ground between them."""
    trees = np.array(json.loads((ROOT / "src" / "engine" / "shapes.json").read_text())["trees"])
    where = shapely.MultiPoint(trees[:, :2]).convex_hull.buffer(30)
    shapely.prepare(where)
    x0, y0, x1, y1 = np.floor(np.array(where.bounds) / TILE_M).astype(int)
    for t in [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]:
        mid, gone = (np.array(t) + .5) * TILE_M, NO_POINTS
        for part in ("trees", "planting"):
            f = DEST / part / f"{t[0]}_{t[1]}.bin"
            if not f.exists():
                continue
            _, s = unpack(f.read_bytes())
            xy, kind = s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_kind"].astype(int)
            if part == "planting":                                  # the soil goes with its tree
                stay = ~((kind == 0) & (cKDTree(gone).query(xy)[0] < .3)) if len(gone) else np.ones(len(xy), bool)
            else:
                inside = shapely.contains_xy(where, xy[:, 0], xy[:, 1]) & (kind & KNOWN == 0) & (kind != PALM)
                u, foot = noise(xy, 1, 5), cKDTree(trees[:, :2]).query(xy)
                stay = ~(inside & ((u > .4) | (foot[0] < trees[foot[1], 3] + 2)))
                gone = xy[~stay]
                kind[inside], s = PALM, {k: v.copy() for k, v in s.items()}
                s["p_kind"], s["p_h"][inside], s["p_r"][inside] = kind.astype(s["p_kind"].dtype), np.rint(6 + 6 * noise(xy, 1, 9))[inside], 5
            if (~stay).any():
                f.write_bytes(pack({k: ({"int16": "i2", "uint8": "u1"}[str(v.dtype)], v.reshape(len(stay), -1)[stay].ravel()) for k, v in s.items()}))
                m = DEST / part / "manifest.json"
                made = json.loads(m.read_text())
                made.update(count=made["count"] - int((~stay).sum()), bytes=sum((DEST / part / f"{name}.bin").stat().st_size for name in made["tiles"]))
                m.write_text(json.dumps(made, ensure_ascii=False, separators=(",", ":")))
                print(part, t, int((~stay).sum()), "taken out")


def main():
    if sys.argv[1:2] == ["grove"]:
        return grove()
    if sys.argv[1:2] == ["clear"]:
        return clear()
    coast, tree_date = prepare()
    keys = sorted(t for t in TILES if LAND.intersects(shapely.box(t[0] * TILE_M, t[1] * TILE_M, (t[0] + 1) * TILE_M, (t[1] + 1) * TILE_M)))
    if len(sys.argv) > 1:
        keys = [tuple(map(int, a.split(","))) for a in sys.argv[1:]]
    with multiprocessing.get_context("fork").Pool(4) as pool:
        done = [r for r in pool.imap(tile, keys, chunksize=2) if r]
    c, kind, plain, source, zone = (np.concatenate([d[i] for d in done]) for i in range(1, 6))
    wood = (zone == 2) & (source == 0)
    # Whole and half metres are as fine as the source can tell
    h, r = np.clip(np.rint(c[:, 2]), 2, 60), np.clip(np.rint(c[:, 3] * 2), 2, 40)
    print({"trees": len(c), "clumps": int((kind & CLUMP > 0).sum()), "forest": int(wood.sum()), "mangrove": int((zone == 3).sum()), "on record": int((source == 1).sum()),
           "species known": int((kind >= KNOWN).sum()), "young": int((source == 2).sum())}, np.bincount(plain, minlength=11).tolist())
    publish(
        "trees", "Trees", c[:, :2], kind=kind, items={"p_h": ("u1", h), "p_r": ("u1", r)}, takes=["trees"],
        measured=f"where trees stand, how tall they are and how wide, worked out from satellite pictures taken between 2015 and 2019, plus {int((kind >= KNOWN).sum()):,} trees whose species is on record",
        estimated="the species of every other tree, which we chose from its size and surroundings; the split of closed forest into single crowns; young trees beside estates built since the pictures. Trees planted or felled after 2019 are not up to date",
        sources=[
            dict(name="Canopy Height Maps v2", publisher="Meta and World Resources Institute", url="https://registry.opendata.aws/dataforgood-fb-forestsv2/", licence="CC BY 4.0", date="2026-01-27",
                 credit="Source imagery © 2016 Vantor"),
            open_data("Heritage Trees", "National Parks Board", "d_644ff187b6d14d6316f47284a4a6c81f", tree_date),
            open_data("Coastal and Marine Habitat Map 2018", "National Parks Board", "d_18bcfe0a1b8c77f9b4493cef72ffd717", coast),
            dict(name="OpenStreetMap trees, through Overture Maps", publisher="OpenStreetMap contributors", url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10]),
            dict(name="Bark Brown 02 (trunks)", publisher="Poly Haven", url="https://polyhaven.com/a/bark_brown_02", licence="CC0 1.0", date="2018-12-21", credit="Rob Tuytel"),
            dict(name="Palm Tree Bark (palm trunks)", publisher="Poly Haven", url="https://polyhaven.com/a/palm_tree_bark", licence="CC0 1.0", date="2021-12-09", credit="Dimitrios Savva, Rico Cilliers")],
        checks=[dict(name=n, lat=lat, lon=lon, within=60, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in CHECKS])


if __name__ == "__main__":
    main()
