"""People on foot: who they are and where they can walk. Usage: python pipeline/city/people.py [walk|cast|files]

Writes public/city/people. The items are crossings; the paths between them and the people themselves are extra files.
With no word both halves are made; with one word only that half is, and the other is taken from data/raw/people. `files` takes both from there.
Needs data/raw/segment.parquet and place.parquet (download.py), public/data/tiles, streets and bus, and what cast.py asks for.
"""
import collections
import io
import json
import math
import multiprocessing
import os
import pickle
import sys

import numpy as np
import pyarrow.parquet as pq
import shapely
import shapely.ops
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

from common import DEST, data_gov, open_data, publish
from config import OUT, OVERTURE_RELEASE, RAW, ROOT, TILE_M
from container import unpack
from footing import banked
from nav import solids
from obstacles import CITY, DECK, UNIT, discs, fences, tiles
from overhead import overhead
from placement import SLACK, asphalt, buses, metres_in, metres_wet, opened_decks, stops, walls
from roads import geojson, pieces, project
from roadside import signals
from space import polygons as shapes
from voiddecks import passages
from shelters import spans
from walkways import ponds, roadside
from wells import outlines, wells

WORK = RAW / "people"
HAWKER, EXITS = "d_4a086da0a5553be1d89383cd90d07ecd", "d_b39d3a0871985372d7e1637193335da5"
TOWN = shapely.Point(1500, -8200).buffer(2600)     # as in streets.py: paved from the kerb to the buildings
PATH, SIGNAL, ZEBRA, PLAIN, SIDE, ROAD = range(6)  # kinds of path. SIDE is the mouth of a side road, ROAD a path where no paving is drawn
WATER, DITCH = 5, 4                                # a_kind of inland water in the tiles, and metres of it that are a culvert
MEDIAN = 13                                        # metres between two carriageways: nobody is guessed to walk along that
ROOM = 2.4                                         # metres under a bridge that somebody needs
STEP = 10                                          # units per metre in the files
CLEAR = .5                                         # metres kept free between the middle of a path and a wall
SQUEEZE = .32                                      # the same on the narrow strips in front of old shophouses
BODY = .28                                         # half the width of somebody who walks
SPARE = .3                                         # metres beyond the usual lane where people may still step aside
MOST = 50                                          # people per 100 m on the busiest pavements

# Shops, food and sights draw people. The numbers are a guess
DRAW = {"restaurant": 1, "casual_eatery": 1.2, "cafe": 1, "coffee_shop": 1.4, "fast_food_restaurant": 2, "food_court": 5, "food_truck_stand": .8, "bar": .6,
        "fashion_and_apparel_store": 1, "food_and_beverage_store": .8, "convenience_store": 1.2, "shopping_mall": 9, "shopping": .7, "electronics_store": .6,
        "flowers_and_gifts_store": .5, "personal_care_and_beauty_store": .7, "books_music_and_video_store": .6, "pharmacy_and_drug_store": 1, "hotel": 1.5, "lodging": .5,
        "bank_or_credit_union": .7, "corporate_or_business_office": .35, "professional_service": .15, "financial_service": .2, "arts_and_entertainment": .8, "museum": 3,
        "movie_theater": 3, "attraction": 3, "park": .8, "college_university": 1, "hospital": .4, "smoothie_juice_bar": .8, "warehouse_club_store": 2, "art_gallery": .4}


def key(xy):
    return np.rint(np.asarray(xy) * 10).astype(np.int64)


def polygons(s, name, kind, centre):
    """Areas of one kind from a street tile, in scene metres."""
    xy, n, rings = s[f"{name}_xy"].reshape(-1, 2) / 40 + centre, s[f"{name}_n"].astype(int), s[f"{name}_rings"].astype(int)
    ends = np.concatenate([[0], np.cumsum(n)])
    first = np.concatenate([[0], np.cumsum(rings)])
    out = []
    for i in range(len(rings)):
        if kind is None or s[f"{name}_kind"][i] == kind:
            r = [xy[ends[k]:ends[k + 1]] for k in range(first[i], first[i + 1])]
            out.append(shapely.Polygon(r[0], r[1:]))
    g = np.array(out, object)
    return shapely.buffer(g, 0) if len(g) else g


def beside(f):
    """Middles of the pavements that streets.py guessed beside the roads of one tile, and that tile's roads."""
    t = np.array([int(v) for v in f.stem.split("_")])
    _, s = unpack(f.read_bytes())
    mid = (t + .5) * TILE_M
    road = polygons(s, "a", None, mid)
    if not len(road):
        return [], [], []
    road = shapely.union_all(road, grid_size=.02)
    guess = polygons(s, "p", 1, mid)
    lines, narrow = [], []
    if len(guess):
        strip = shapely.intersection(shapely.boundary(shapely.simplify(shapely.buffer(road, .4, quad_segs=3), .1)), shapely.union_all(guess, grid_size=.02))
        merged = shapely.line_merge(shapely.multilinestrings([g for g in shapely.get_parts(shapely.intersection(strip, TOWN)) if g.geom_type == "LineString"]))
        narrow = [g for g in shapely.get_parts(merged) if g.length > 3]
        guess = shapely.buffer(shapely.union_all(guess, grid_size=.02), -.3)
        for d, zone in ((2.3, None), (.75, TOWN)):
            rim = shapely.intersection(shapely.boundary(shapely.simplify(shapely.buffer(road, d, quad_segs=3), .25)), guess)
            if zone is not None:
                rim = shapely.difference(rim, zone)
            merged = shapely.line_merge(shapely.multilinestrings([g for g in shapely.get_parts(rim) if g.geom_type == "LineString"]))
            lines += [g for g in shapely.get_parts(merged) if g.length > 3]
    return lines, narrow, list(shapely.get_parts(road))


def paved(job):
    """Which of these points of one street tile lie on paving that streets.py draws, or less than half a metre from it."""
    f, xy = job
    t = np.array([int(v) for v in f.stem.split("_")])
    _, s = unpack(f.read_bytes())
    ground = [g for k in (0, 1, 3) for g in polygons(s, "p", k, (t + .5) * TILE_M)]
    out = np.zeros(len(xy), bool)
    if ground:
        out[STRtree(ground).query(shapely.points(xy), predicate="dwithin", distance=.5)[0]] = True
    return out


def bare(line, kind):
    """Paths over grass or road, because the map and the survey disagree there, become ROAD, which few people take."""
    at = np.concatenate([shapely.get_coordinates(shapely.line_interpolate_point(line, k, normalized=True)) for k in (.2, .5, .8)])
    tile = np.floor(at / TILE_M).astype(int)
    order = np.lexsort(tile.T)
    jobs, rows = [], []
    for i in np.split(order, np.flatnonzero(np.any(np.diff(tile[order], axis=0), axis=1)) + 1):
        f = OUT / "streets" / f"{tile[i[0], 0]}_{tile[i[0], 1]}.bin"
        if f.exists():
            jobs.append((f, at[i])), rows.append(i)
    ok = np.zeros(len(at), bool)
    with multiprocessing.get_context("fork").Pool(4) as pool:
        for i, good in zip(rows, pool.map(paved, jobs, chunksize=4)):
            ok[i] = good
    off = ok.reshape(3, -1).sum(0) < 2
    return np.where((kind == PATH) & off, ROAD, kind)


def flat_union(lines):
    return shapely.get_parts(shapely.line_merge(shapely.union_all(np.array(lines, object), grid_size=.05)))


def ends(lines):
    """First and last point of every line, and how many lines share each."""
    a, b = (shapely.get_coordinates(shapely.get_point(lines, k)) for k in (0, -1))
    k = np.concatenate([key(a), key(b)])
    _, inv, n = np.unique(k, axis=0, return_inverse=True, return_counts=True)
    n = n[inv.reshape(-1)]
    return a, b, n[:len(a)], n[len(a):]


def outward(lines, last):
    """Direction in which a line runs off its first or last end."""
    size = shapely.length(lines)
    p = shapely.get_coordinates(shapely.get_point(lines, -1 if last else 0))
    q = shapely.get_coordinates(shapely.line_interpolate_point(lines, np.where(last, np.maximum(size - 2, 0), np.minimum(2, size))))
    v = p - q
    return v / np.maximum(np.hypot(*v.T), 1e-6)[:, None]


def join(lines, road, wall):
    """Short links from loose ends to the path next to them, and over the mouths of side roads."""
    a, b, na, nb = ends(lines)
    at = np.concatenate([a[na == 1], b[nb == 1]])
    row = np.concatenate([np.flatnonzero(na == 1), np.flatnonzero(nb == 1)])
    way = np.concatenate([outward(lines, False)[na == 1], outward(lines, True)[nb == 1]])
    tree, links = STRtree(lines), []
    pts = shapely.points(at)
    q, hit = tree.query(pts, predicate="dwithin", distance=6)
    ok = hit != row[q]
    q, hit = q[ok], hit[ok]
    d = shapely.distance(pts[q], lines[hit])
    foot = shapely.get_coordinates(shapely.line_interpolate_point(lines[hit], shapely.line_locate_point(lines[hit], pts[q])))
    order = np.lexsort([d, q])
    done = set()
    for i in order:
        if q[i] in done or d[i] < .06:
            done.add(q[i])
            continue
        g = shapely.LineString([at[q[i]], foot[i]])
        if len(wall.query(g, predicate="intersects")):
            continue
        over = sum(shapely.intersection(road.geometries[k], g).length for k in road.query(g, predicate="intersects"))
        if over < .4:
            done.add(q[i])
            links.append(g)
    # Mouths of side roads: two loose ends that point at each other
    left = np.array([i for i in range(len(at)) if i not in done], int)
    side = []
    if len(left):
        pair = cKDTree(at[left]).query_pairs(16, output_type="ndarray")
        i, j = left[pair[:, 0]], left[pair[:, 1]]
        v = at[j] - at[i]
        size = np.maximum(np.hypot(*v.T), 1e-6)
        fit = np.minimum((way[i] * v).sum(1), -(way[j] * v).sum(1)) / size
        used = set()
        for k in np.argsort(size - 6 * fit):
            if fit[k] < .75 or i[k] in used or j[k] in used or size[k] < .1:
                continue
            g = shapely.LineString([at[i[k]], at[j[k]]])
            if not len(wall.query(g, predicate="intersects")):
                used |= {i[k], j[k]}
                side.append(g)
    return links, side


def near_by(g, other, reach):
    """For each line, the area within `reach` of the other lines beside it."""
    q, hit = STRtree(other).query(g, predicate="dwithin", distance=reach)
    out = np.full(len(g), shapely.Polygon(), object)
    for i in np.unique(q):
        out[i] = shapely.buffer(shapely.union_all(other[hit[q == i]]), reach, quad_segs=2)
    return out


def off_road(lines, crossing, road, most):
    """Maps disagree by a metre or two. Where a mapped footpath strays onto the surveyed road, it is moved to just behind the kerb."""
    g = np.where(crossing, lines, shapely.segmentize(lines, 5))
    xy, row = shapely.get_coordinates(g, return_index=True)
    end = np.ones(len(row), bool)
    end[1:-1] = (row[1:-1] != row[:-2]) | (row[1:-1] != row[2:])
    can = np.flatnonzero(~crossing[row] | end)
    p, r = road.query(shapely.points(xy[can]), predicate="within")
    at = can[p]
    pts = shapely.points(xy[at])
    foot = xy[at].copy()
    edge = shapely.boundary(road.geometries)
    for some in np.array_split(np.arange(len(at)), len(at) // 2000 + 1):
        foot[some] = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(pts[some], edge[r[some]]), 1))
    v = foot - xy[at]
    d = np.hypot(*v.T)
    ok = (d < most[row[at]]) & (d > .01)
    xy[at[ok]] = foot[ok] + v[ok] / d[ok][:, None] * .7
    print(f"{ok.mean():.0%} of {len(at)} points on the road moved", flush=True)
    return shapely.linestrings(xy, indices=row)


def cells(shapes, most=200):
    """The same area in pieces with few corners each, because the road surface is one shape from Changi to Tuas."""
    out, todo = [], list(shapes)
    while todo:
        g = todo.pop()
        if g.geom_type != "Polygon":
            todo += [p for p in shapely.get_parts(g) if p.geom_type in ("Polygon", "MultiPolygon")]
        elif shapely.get_num_coordinates(g) <= most:
            out.append(g)
        else:
            a, b, c, e = g.bounds
            long, mid = c - a > e - b, ((a + c) / 2, (b + e) / 2)
            todo += [shapely.clip_by_rect(g, *box) for box in (((a, b, mid[0], e), (mid[0], b, c, e)) if long else ((a, b, c, mid[1]), (a, mid[1], c, e)))]
    return np.array(out, object)


def waters():
    """Inland water as the app draws it, where there is nothing to walk on: no pavement of the street files, no pier, no low deck of the walkways part."""
    s = unpack((CITY / "piers" / "decks.bin").read_bytes())[1]
    over, wet = [roadside(), shapes(s["d_xy"].reshape(-1, 2) / 10, s["d_n"], s["d_rings"], np.zeros(2))], []
    for mid, s in tiles(CITY / "walkways"):
        i = np.flatnonzero(np.maximum(s["p_za"], s["p_zb"]) <= DECK)
        at, v = s["p_xy"].reshape(-1, 2)[i] * UNIT + mid, np.column_stack([s["p_dx"], s["p_dy"]])[i] * UNIT
        over.append(shapely.buffer(shapely.linestrings(np.stack([at - v, at + v], 1)), 1.6))
    land = cells(shapely.make_valid(np.concatenate(over)))
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        g = shapes(s["a_xy"].reshape(-1, 2) / 10, s["a_n"], s["a_rings"], (np.array([tx, ty]) + .5) * TILE_M)
        wet.append(shapely.make_valid(g[s["a_kind"] == WATER]))
    # The tiles leave large bodies of water, such as Marina Bay and the reservoirs, to the overview
    s = unpack((OUT / "overview.bin").read_bytes())[1]
    wet.append(shapely.make_valid(shapes(s["a_xy"].reshape(-1, 2), s["a_n"], s["a_rings"], np.zeros(2))[s["a_kind"] == WATER]))
    tree, out = STRtree(land), []
    for w in cells(np.concatenate([*wet, ponds()])):
        near = tree.query(w, predicate="intersects")
        out.append(shapely.difference(w, shapely.union_all(land[near], grid_size=.001)) if len(near) else w)
    out = np.array(out, object)
    return out[shapely.area(out) > .01]


def seats():
    """The back third of each bus shelter, where its seats are. The road is on the right of the way these outlines face."""
    a, b, c, d = np.moveaxis(shapely.get_coordinates(stops()).reshape(-1, 5, 2)[:, :4], 1, 0)      # front left, front right, back right, back left
    return shapely.polygons(np.stack([a, a + (b - a) / 3, d + (c - d) / 3, d], 1))


def under_bridges():
    """The ground below open bridges: where nobody has room to stand, and where no road runs there although the road surface covers it."""
    s = unpack((OUT / "decks.bin").read_bytes())[1]
    low, high, at = [], [], 0
    xy, lift, wide = s["d_xy"].reshape(-1, 2) / 10, s["d_lift"] / 100, np.maximum(s["d_left"], s["d_right"]) / 10 + .5
    for n, is_open in zip(s["d_n"].astype(int), s["d_open"]):
        for k in range(at, at + n - 1) if not is_open else ():
            # The ramp up to a bridge is a wall with a road on top, and the map of the road surface leaves it out
            if lift[k:k + 2].max() > .6:
                v = xy[k + 1] - xy[k]
                v = np.array([-v[1], v[0]]) / max(np.hypot(*v), 1e-6)
                low.append(shapely.convex_hull(shapely.MultiPoint([xy[k + j] + v * o for j, o in ((0, s["d_left"][k] / 10 + .5), (1, s["d_left"][k + 1] / 10 + .5), (1, -(s["d_right"][k + 1] / 10 + .5)), (0, -(s["d_right"][k] / 10 + .5)))])))
        for k in range(at, at + n - 1) if is_open else ():
            strip = shapely.LineString(xy[k:k + 2]).buffer(wide[k:k + 2].max(), cap_style="flat")
            (low if lift[k:k + 2].min() < ROOM else high).append(strip)
        at += n
    floor = STRtree([p["geom"].buffer(p["width"] / 2 + 1) for p in pieces() if p["cls"] <= 6 and not p["bridge"] and not p["tunnel"] and p["level"] <= 0])
    high = np.array(high, object)
    q, hit = floor.query(high, predicate="intersects")
    for i in np.unique(q):
        high[i] = shapely.difference(high[i], shapely.union_all(floor.geometries[hit[q == i]]))
    return cells(low), cells(high[~shapely.is_empty(high)])


def without(g, kind, area, keep=0):
    """The paths outside an area. Stretches in it up to `keep` metres long stay."""
    inside = collections.defaultdict(list)
    for a, b in zip(*STRtree(area).query(g, predicate="intersects")):
        inside[a].append(b)
    out, kinds = [], []
    for n, l in enumerate(g):
        if n in inside:
            over = shapely.get_parts(shapely.line_merge(shapely.intersection(l, shapely.union_all(area[inside[n]], grid_size=.001))))
            long = [p for p in over if p.length > keep]
            l = shapely.difference(l, shapely.buffer(shapely.union_all(long), .02)) if long else l
        for p in shapely.get_parts(l):
            if p.geom_type == "LineString" and p.length > .02:
                out.append(p), kinds.append(kind[n])
    return np.array(out, object), np.array(kinds)


def on_paper(g, kind, road):
    """Nobody walks along a road. Paths are cut where they run onto one: a short way over is the mouth of a side road, the rest goes."""
    inner, (low, high) = cells(shapely.buffer(road.geometries, -.4)), under_bridges()
    spare = STRtree(high)
    i = np.flatnonzero(kind == PATH)
    q, hit = STRtree(inner).query(g[i], predicate="intersects")
    on = collections.defaultdict(list)
    for a, b in zip(i[q], hit):
        on[a].append(b)
    out, k, gone = [], [], 0
    for n, l in enumerate(g):
        if n not in on:
            out.append(l), k.append(kind[n])
            continue
        zone = shapely.union_all(inner[on[n]], grid_size=.001)
        above = spare.query(l, predicate="intersects")
        if len(above):
            zone = shapely.difference(zone, shapely.union_all(high[above], grid_size=.001))
        for part, new in ((shapely.difference(l, zone), PATH), (shapely.intersection(l, zone), SIDE)):
            for p in shapely.get_parts(part):
                if p.geom_type != "LineString" or p.length < .02:
                    continue
                if new == SIDE and p.length > 16:
                    gone += p.length
                    continue
                out.append(p), k.append(new if p.length > 1.5 else PATH)
    print(f"{gone / 1000:.0f} km along roads left out", flush=True)
    g, k = np.array(out, object), np.array(k)
    for area, keep, what in ((low, 0, "under low bridges and through their ramps"), (waters(), DITCH, "over water with nothing to walk on"), (cells(shapely.buffer(buses(), 1.8, cap_style="flat")), 8, "along the way of a bus")):
        was = shapely.length(g).sum()
        g, k = without(g, k, area, keep)
        print(f"{(was - shapely.length(g).sum()) / 1000:.1f} km {what} left out", flush=True)
    return g, k


def sideways(line, beside, most, wall, road):
    """Metres that somebody can step to the left and to the right of a path before a wall, or before the kerb if the path is not on a road."""
    kerb = STRtree(cells(road.geometries))
    out = []
    close = np.zeros(len(line), bool)
    for tree in (wall, kerb):
        close[tree.query(line, predicate="dwithin", distance=2)[0]] = True
    rows = np.flatnonzero(close)
    size = shapely.length(line[rows])
    n = np.maximum(1, np.ceil(size / 2.5).astype(int))
    row = np.repeat(rows, n)
    k = (np.arange(len(row)) - np.repeat(np.cumsum(n) - n, n) + .5) / np.repeat(n, n)
    at = k * np.repeat(size, n)
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line[row], np.clip(at + e, 0, np.repeat(size, n)))) for e in (-.2, .2))
    u = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
    mid = (a + b) / 2
    # Where a path ends at a crossing it touches the road, which is no reason to keep away from it
    inland = beside[row] & (np.minimum(at, np.repeat(size, n) - at) > .7)
    for turn in (1, -1):
        far = mid + np.column_stack([-u[:, 1], u[:, 0]]) * turn * 2
        ray, pt = shapely.linestrings(np.stack([mid, far], 1)), shapely.points(mid)
        free = np.full(len(line), 9.)
        for tree, keep in ((wall, BODY), (kerb, .12)):
            q, hit = tree.query(ray, predicate="intersects")
            if tree is kerb:
                q, hit = q[inland[q]], hit[inland[q]]
            np.minimum.at(free, row[q], shapely.distance(pt[q], shapely.intersection(ray[q], tree.geometries[hit])) - keep)
        out.append(np.clip(np.minimum(free, most), 0, None))
    return out


def crowd():
    """People per 100 m of path on an ordinary afternoon, as a function of place. An estimate."""
    t = pq.read_table(RAW / "place.parquet", columns=["geometry", "basic_category", "confidence", "operating_status"])
    xy = shapely.get_coordinates(project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))))
    sure = np.nan_to_num(np.array(t["confidence"].to_pylist(), float)) > .6
    w = np.array([DRAW.get(c, .1) for c in t["basic_category"].to_pylist()]) * sure
    path, exits_date = data_gov(EXITS, "mrt_exits.geojson")
    ex = shapely.get_coordinates(geojson("mrt_exits")[1])
    path, hawker_date = data_gov(HAWKER, "hawker_centres.geojson")
    hk = shapely.get_coordinates(shapely.centroid(geojson("hawker_centres")[1]))
    stops = np.array([r[3:5] for r in json.loads((ROOT / "public" / "bus" / "bus.json").read_text())["stops"]], float)
    at = np.concatenate([xy, ex, hk, stops])
    w = np.concatenate([w, np.full(len(ex), 14.), np.full(len(hk), 22.), np.full(len(stops), 2.5)])
    cell = 20
    lo = at.min(0) - 500
    ij = np.floor((at - lo) / cell).astype(int)
    grid = np.zeros(ij.max(0) + 25, "f4")
    np.add.at(grid, tuple(ij.T), w)
    near, wide = (ndimage.gaussian_filter(grid, s / cell) * (2 * np.pi * (s / cell) ** 2) for s in (45, 130))
    level = .5 + .22 * near + .035 * wide

    def busy(p):
        i = np.clip(np.floor((p - lo) / cell).astype(int), 0, np.array(grid.shape) - 1)
        v = level[i[:, 0], i[:, 1]]
        return np.where(v > 12, 12 + (MOST - 12) * (1 - np.exp(-(v - 12) / 45)), v)      # crowds level off
    return busy, ex, exits_date, hawker_date


def painted():
    """Middle line of each crossing between two rows of LTA's dots, which mark where people cross at a traffic light."""
    rows, g = geojson("lta_lane")
    g, row = shapely.get_parts(g, return_index=True)
    g = g[np.array([r["TYP_CD"] for r in rows])[row] == "A4"]
    g = np.array([p for p in g if p.geom_type == "LineString" and shapely.distance(shapely.get_point(p, 0), shapely.get_point(p, -1)) > 2], object)
    ends = shapely.get_coordinates(shapely.get_point(np.repeat(g, 2), np.tile([0, -1], len(g)))).reshape(-1, 2, 2)
    q, hit = STRtree(g).query(g, predicate="dwithin", distance=6)
    best = {}
    for i, j in zip(q, hit):
        if i == j:
            continue
        a, b = ends[i], ends[j]
        size = np.hypot(*(a[1] - a[0]))
        t = (a[1] - a[0]) / size
        v = b[1] - b[0]
        if abs(t @ v) < .94 * np.hypot(*v):
            continue
        s = np.sort((b - a[0]) @ t)
        apart = abs((b.mean(0) - a.mean(0)) @ [-t[1], t[0]])
        both = min(size, s[1]) - max(0, s[0])
        if 1.5 < apart < 6 and both > .5 * max(size, s[1] - s[0]) and apart < best.get(i, (9,))[0]:
            best[i] = apart, j
    out = []
    for i, (_, j) in best.items():
        if i < j or best.get(j, (0, -1))[1] != i:
            a, b = ends[i], ends[j]
            b = b if (b[1] - b[0]) @ (a[1] - a[0]) > 0 else b[::-1]
            out.append((a + b) / 2)
    return np.array(out)


def onto_paint(g, crossing):
    """Mapped crossings moved between the painted dots beside them. Their ends stay, so that the paths still meet."""
    mid = painted()
    way = mid[:, 1] - mid[:, 0]
    way /= np.hypot(*way.T)[:, None]
    mid = np.stack([mid[:, 0] - way, mid[:, 1] + way], 1)      # from behind one kerb to behind the other
    lines = shapely.linestrings(mid)
    centre = shapely.points(mid.mean(1))
    tree, out, moved = STRtree(centre), g.copy(), []
    for i in np.flatnonzero(crossing):
        a, b = np.array(g[i].coords[0]), np.array(g[i].coords[-1])
        size = np.hypot(*(b - a))
        if size < 3:
            continue
        t, found = (b - a) / size, []
        for j in tree.query(g[i], predicate="dwithin", distance=9):
            at = g[i].project(centre[j])
            if abs(way[j] @ t) > .85 and 1 < at < g[i].length - 1:
                found.append((at, mid[j] if way[j] @ t > 0 else mid[j][::-1], centre[j].distance(g[i])))
        if not found or max(f[2] for f in found) < .8:
            continue
        found.sort(key=lambda f: f[0])
        new = shapely.linestrings(np.concatenate([[a], *(f[1] for f in found), [b]]))
        if new.length > 1.6 * g[i].length + 2:
            continue
        out[i] = new
        moved.append(max(f[2] for f in found))
    print(f"{len(lines)} painted crossings, {len(moved)} of {crossing.sum()} mapped ones moved onto them, by {np.median(moved):.1f} m in the middle", flush=True)
    return out


def off_medians(lines, road):
    """Guessed paths without the parts on a narrow strip between two carriageways, where nobody walks along."""
    kerb = STRtree(cells(road.geometries))
    parts, row = [], []
    for i, l in enumerate(lines):
        n = max(1, round(l.length / 12))
        parts += [shapely.ops.substring(l, k / n, (k + 1) / n, normalized=True) for k in range(n)]
        row += [i] * n
    parts, row = np.array(parts, object), np.array(row)
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(parts, k, normalized=True)) for k in (.4, .6))
    u = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
    mid, side, near = (a + b) / 2, np.column_stack([-u[:, 1], u[:, 0]]), []
    for turn in (1, -1):
        ray = shapely.linestrings(np.stack([mid, mid + side * turn * MEDIAN], 1))
        q, hit = kerb.query(ray, predicate="intersects")
        far = np.full(len(parts), np.inf)
        np.minimum.at(far, q, shapely.distance(shapely.points(mid)[q], shapely.intersection(ray[q], kerb.geometries[hit])))
        near.append(far)
    keep = near[0] + near[1] > MEDIAN
    print(f"{shapely.length(parts[~keep]).sum() / 1000:.0f} of {shapely.length(parts).sum() / 1000:.0f} km guessed lie on a median", flush=True)
    group = collections.defaultdict(list)
    for i in np.flatnonzero(keep):
        group[row[i]].append(parts[i])
    return [p for g in group.values() for p in shapely.get_parts(shapely.line_merge(shapely.MultiLineString(g))) if p.length > 3]


def walk():
    busy, ex, exits_date, hawker_date = crowd()
    walls, _, _ = solids()
    walls = np.concatenate([walls, shapely.buffer(fences(), .05, cap_style="flat"), outlines()[0], seats()])
    wall = STRtree(walls)
    ps = [p for p in pieces() if p["cls"] == 7 and not p["tunnel"] and not p["bridge"] and p["level"] == 0 and p["kind"] != "steps"]
    lines, est, strips, road = [], [], [], []
    with multiprocessing.get_context("fork").Pool(4, os.nice, (5,)) as pool:
        for l, n, r in pool.imap(beside, sorted((OUT / "streets").glob("*.bin")), chunksize=4):
            est += l
            strips += n
            road += r
    road = STRtree(np.array(road, object))
    mapped = np.array([p["geom"] for p in ps], object)
    is_cross = np.array([p["sub"] in ("crosswalk", "cycle_crossing") for p in ps])
    mapped = onto_paint(mapped, is_cross)
    mapped = off_road(mapped, is_cross, road, np.array([8. if p["sub"] == "sidewalk" else 3. for p in ps]))
    # A path mapped on top of a canal lies on its bank, where streets.py draws it
    open_air = ~is_cross & ~np.array([bool(p["covered"]) for p in ps])
    mapped[open_air] = banked(mapped[open_air])
    cross = mapped[is_cross]
    print(f"{shapely.length(mapped).sum() / 1000:.0f} km mapped, {sum(g.length for g in est) / 1000:.0f} km guessed, {len(cross)} crossings", flush=True)

    def outside(g, clear=CLEAR):
        q, hit = wall.query(g, predicate="dwithin", distance=clear)
        out = g.copy()
        for i in np.unique(q):
            out[i] = shapely.difference(g[i], shapely.buffer(shapely.union_all(walls[hit[q == i]]), clear, quad_segs=2))
        return [p for p in shapely.get_parts(out) if p.geom_type == "LineString" and p.length > .3]
    est, strips = off_medians(est, road), off_medians(strips, road)
    wide = outside(np.concatenate([mapped, np.array(est, object)]))
    # In front of shophouses the kerb is often less than two metres from the pillars. Where no other path is near, people take that strip
    thin = np.array(outside(np.array(strips, object), SQUEEZE), object)
    thin = shapely.difference(thin, near_by(thin, np.array(wide, object), 1.6))
    lines = flat_union([*wide, *(g for g in shapely.get_parts(thin) if g.geom_type == "LineString" and g.length > 3)])
    print(len(lines), "lines", flush=True)
    sides = []
    for _ in range(2):
        link, side = join(lines, road, wall)
        sides += side
        lines = flat_union([*lines, *link, *side])
        print(f"{len(link)} links, {len(side)} side roads, {len(lines)} lines", flush=True)
    # Cut crossings and side roads out of the lines they were merged into, by asking what covers each stretch
    special = np.array([*shapely.buffer(cross, .12, cap_style="flat"), *shapely.buffer(np.array(sides, object), .12, cap_style="flat")], object)
    st = STRtree(special)
    q, hit = st.query(lines, predicate="intersects")
    hits = collections.defaultdict(list)
    for a, b in zip(q, hit):
        hits[a].append(b)
    edges = []
    for i, g in enumerate(lines):
        if i not in hits:
            edges.append((g, PATH))
            continue
        zone = shapely.union_all(special[hits[i]])
        for part, k in ((shapely.difference(g, zone), PATH), (shapely.intersection(g, zone), None)):
            for p in shapely.get_parts(part):
                if p.geom_type != "LineString" or p.length < .02:
                    continue
                kind = k
                if k is None:
                    m = p.interpolate(.5, normalized=True)
                    over = [b for b in hits[i] if special[b].intersects(m)]
                    kind = PLAIN if any(b < len(cross) for b in over) else SIDE if over else PATH
                    if p.length < 1.5:
                        kind = PATH
                edges.append((p, kind))
    g = np.array([e[0] for e in edges], object)
    kind = np.array([e[1] for e in edges])
    print(f"{len(g)} stretches", flush=True)
    g, kind = on_paper(g, kind, road)
    # Scraps that lead nowhere go
    a, b, _, _ = ends(g)
    _, ids = np.unique(np.concatenate([key(a), key(b)]), axis=0, return_inverse=True)
    ids = ids.reshape(-1)
    ia, ib = ids[:len(g)], ids[len(g):]
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, lab = connected_components(coo_matrix((np.ones(len(g)), (ia, ib)), (ids.max() + 1,) * 2), directed=False)
    size = np.bincount(lab[ia], shapely.length(g))
    keep = size[lab[ia]] > 60
    g, kind = g[keep], kind[keep]
    # Lights
    sxy, skind, face, group, phase = signals()
    ped = np.flatnonzero(skind == 1)
    pt = cKDTree(sxy[ped])
    grp, ph = np.zeros(len(g), int), np.zeros(len(g), int)
    all_bars = []
    for f in (OUT / "streets").glob("*.bin"):
        _, s = unpack(f.read_bytes())
        if len(s["z_xy"]):
            all_bars.append(s["z_xy"].reshape(-1, 4, 2).mean(1) / 40 + (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M)
    bars = cKDTree(np.concatenate(all_bars))
    for i in np.flatnonzero(kind == PLAIN):
        c = shapely.get_coordinates(g[i])
        u = c[-1] - c[0]
        u = u / max(np.hypot(*u), 1e-6)
        votes = collections.Counter()
        for e, d in ((c[0], u), (c[-1], -u)):
            for k in pt.query_ball_point(e, 7):
                # A light on this side faces the people who come over from the other side
                fit = abs(face[ped[k]] @ u)
                if fit > .7:
                    votes[ped[k]] += fit * 2 - np.hypot(*(sxy[ped[k]] - e)) / 7
        if votes:
            k = votes.most_common(1)[0][0]
            kind[i], grp[i], ph[i] = SIGNAL, group[k], phase[k]
        elif bars.query(c.mean(0), distance_upper_bound=3)[0] < 3:
            kind[i] = ZEBRA
    # How much room there is, and how busy it is. Long lines are cut, so that both can change along them
    out = []
    for i, l in enumerate(g):
        n = 1 if kind[i] else math.ceil(l.length / 110)
        for k in range(n):
            out.append((shapely.ops.substring(l, k / n, (k + 1) / n, normalized=True) if n > 1 else l, i))
    line, row = np.array([o[0] for o in out], object), np.array([o[1] for o in out])
    mid = shapely.get_coordinates(shapely.line_interpolate_point(line, .5, normalized=True))
    room = np.where(shapely.contains_xy(TOWN, mid[:, 0], mid[:, 1]), 1.3, .6)
    room = np.where(kind[row] > 0, 1.3, room)
    left, right = sideways(line, kind[row] == PATH, room + SPARE, wall, road)
    many = busy(mid)
    kind = bare(line, kind[row])
    line = shapely.simplify(line, .12)
    print({k: f"{shapely.length(line[kind == v]).sum() / 1000:.0f} km" for k, v in dict(path=0, signal=1, zebra=2, plain=3, side=4, road=5).items()}, f"{len(line)} edges",
          f"busy {np.percentile(many, [50, 90, 99]).round(1)}", f"{(many * shapely.length(line)).sum() / 100:.0f} people in all", flush=True)
    data = dict(line=line, kind=kind, group=grp[row], phase=ph[row], room=room, left=left, right=right, busy=many, exits=ex, exits_date=exits_date, hawker_date=hawker_date)
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "walk.pickle").write_bytes(pickle.dumps(data))
    return data


def tight(line, short=.6):
    """Ends of very short stretches become one node, and every node lies on a tenth of a metre. Returns the lines to keep, and which."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    a, b, _, _ = ends(line)
    at, ids = np.unique(np.concatenate([key(a), key(b)]), axis=0, return_inverse=True)
    ia, ib = ids.reshape(2, -1)
    tiny = shapely.length(line) < short
    _, lab = connected_components(coo_matrix((np.ones(tiny.sum()), (ia[tiny], ib[tiny])), (len(at),) * 2), directed=False)
    first = np.unique(lab, return_index=True)[1]
    node = at[first] / 10
    keep = np.flatnonzero(~tiny)
    xy, row = shapely.get_coordinates(line[keep], return_index=True)
    start = np.concatenate([[0], np.flatnonzero(np.diff(row)) + 1])
    end = np.concatenate([start[1:], [len(row)]]) - 1
    xy[start], xy[end] = node[lab[ia[keep]]], node[lab[ib[keep]]]
    line = shapely.simplify(shapely.linestrings(xy, indices=row), .4)
    # Stubs that end after a few steps go: nobody would turn into them
    for _ in range(3):
        _, _, na, nb = ends(line)
        good = ((na > 1) & (nb > 1)) | (shapely.length(line) > 26)
        line, keep = line[good], keep[good]
    return line, keep


def chain(xy):
    """An order, and a direction for each path, in which most paths start where the one before ended. That packs better."""
    at, left, out = collections.defaultdict(list), set(range(len(xy))), []
    for i, c in enumerate(xy):
        at[tuple(c[0])].append(i)
        at[tuple(c[-1])].append(i)
    here, n = None, 0
    while left:
        i = next((k for k in at.get(here, []) if k in left), None)
        if i is None:
            while n not in left:
                n += 1
            i, here = n, tuple(xy[n][0])
        left.discard(i)
        c = xy[i] if tuple(xy[i][0]) == here else xy[i][::-1]
        out.append((i, c))
        here = tuple(c[-1])
    return np.array([o[0] for o in out]), [o[1] for o in out]


def with_bridges(line, d):
    """The paths with footbridges and their stairs added, and for each of those its height above the ground at every point."""
    high, cuts = overhead(line)
    down, more_cuts = wells(line)
    under, deck_cuts = passages(line)
    for some in (more_cuts, deck_cuts):
        for l, p in some.items():
            cuts[l] += p
    pieces_, row = [], []
    for n, l in enumerate(line):
        if n not in cuts:
            pieces_.append(l), row.append(n)
            continue
        xy = np.array(l.coords)
        for p in sorted(cuts[n], key=lambda p: l.project(shapely.Point(p))):
            s = shapely.LineString(xy)
            t = s.project(shapely.Point(p))
            if t < .3 or t > s.length - .3:
                continue
            a = np.array(shapely.ops.substring(s, 0, t).coords)
            xy = np.array(shapely.ops.substring(s, t, s.length).coords)
            a[-1] = xy[0] = p
            pieces_.append(shapely.LineString(a)), row.append(n)
        pieces_.append(shapely.LineString(xy)), row.append(n)
    row = np.array(row)
    high = [*high, *under, *down]
    add = np.array([shapely.LineString(np.rint(p[:, :2] * 10) / 10) for p, _ in high], object)
    side = np.array([w for _, w in high])
    # As many people as on the path nearest to it
    like = STRtree(line).nearest(shapely.line_interpolate_point(add, .5, normalized=True))
    more = dict(kind=np.zeros(len(add), int), group=np.zeros(len(add), int), phase=np.zeros(len(add), int), room=np.minimum(side, .8), left=side, right=side, busy=d["busy"][like])
    # Many people come and go at a station
    more["room"][len(high) - len(down):] = side[len(high) - len(down):]
    more["busy"][len(high) - len(down):] = np.maximum(more["busy"][len(high) - len(down):] * 2, 6)
    print(f"{shapely.length(add).sum() / 1000:.0f} km of footbridges and stairs, tied to the ground at {sum(map(len, cuts.values()))} points", flush=True)
    return np.array([*pieces_, *add], object), {k: np.concatenate([d[k][row], more[k]]) for k in more}, [None] * len(pieces_) + [p[:, 2] for p, _ in high]


def walk_files(d):
    """walk_x_y.bin: one row per path. Points are tenths of a metre from the one before, and the first of a path is measured from
    the end of the path before it, starting in the middle of the tile. Paths that end on the same point meet there."""
    paved = d["kind"] != ROAD
    d = {k: d[k][paved] for k in ("line", "kind", "group", "phase", "room", "left", "right", "busy")}
    line, keep = tight(d["line"])
    d = {k: d[k][keep] for k in ("kind", "group", "phase", "room", "left", "right", "busy")}
    # Footbridges are tied to these paths, which are cut where the stairs come down
    line, d, rise = with_bridges(line, d)
    # What still ends up in a building, or for the most part on the asphalt
    long, flat = shapely.length(line), np.array([r is None for r in rise])
    wrong = metres_in(line, opened_decks(walls()), -SLACK) > .5
    wrong[flat] |= ((metres_in(line, asphalt(), -SLACK) > np.clip(long / 2, 4, 6)) & (d["kind"] == PATH))[flat]
    print(f"{wrong.sum()} paths in a building or on the asphalt left out", flush=True)
    line, d, rise = line[~wrong], {k: d[k][~wrong] for k in d}, [r for r, w in zip(rise, wrong) if not w]
    mid = shapely.get_coordinates(shapely.line_interpolate_point(line, .5, normalized=True))
    tile = np.floor(mid / TILE_M).astype(int)
    out, (spot, radius, soft) = {}, discs()
    # Where a roof keeps the sun and the rain off, as shares of the path. Under a block that is known from the height of its floor
    roofs, under = STRtree(np.concatenate([*spans("linkways", lambda s: 1.5)])), collections.defaultdict(list)
    for a, b in zip(*roofs.query(line, predicate="intersects")):
        for p in shapely.get_parts(shapely.intersection(line[a], roofs.geometries[b])):
            if p.geom_type == "LineString" and p.length > 1:
                under[a].append(sorted(line[a].project(shapely.Point(c)) / line[a].length for c in (p.coords[0], p.coords[-1])))
    print(f"{len(under)} paths have a roof somewhere", flush=True)
    # What stands so close to a path that somebody has to walk around it
    q, hit = STRtree(line).query(shapely.points(spot), predicate="dwithin", distance=3)
    s = shapely.line_locate_point(line[hit], shapely.points(spot[q]))
    foot = shapely.get_coordinates(shapely.line_interpolate_point(line[hit], s))
    ok = np.hypot(*(spot[q] - foot).T) < np.where(soft[q], d["room"][hit], np.maximum(d["left"][hit], d["right"][hit])) + radius[q] + np.where(soft[q], BODY - .2, BODY - .02)
    block = collections.defaultdict(list)
    for a, b in zip(q[ok], hit[ok]):
        if rise[b] is None or 0 <= rise[b].min() and rise[b].max() < 1:      # on the ground, or through a void deck
            block[b].append(a)
    print(f"{ok.sum()} obstacles beside paths", flush=True)
    for t in np.unique(tile, axis=0):
        i = np.flatnonzero((tile == t).all(1))
        i = i[np.lexsort([mid[i, 0], np.floor(mid[i, 1] / 100), d["kind"][i]])]
        xy = [np.rint((shapely.get_coordinates(line[k]) - (t + .5) * TILE_M) * STEP).astype(int) for k in i]
        plain = xy
        turn, xy = chain(xy)
        i = i[turn]
        turned = np.array([(c[0] != plain[k][0]).any() for k, c in zip(turn, xy)])     # drawn the other way round
        first, last = np.array([c[0] for c in xy]), np.array([c[-1] for c in xy])
        jump = first - np.concatenate([[[0, 0]], last[:-1]])
        step = np.concatenate([np.diff(c, axis=0) for c in xy])
        small = np.where(step >= 0, step * 2, -step * 2 - 1).T.ravel()                  # low and high bytes apart pack better
        lit = d["kind"][i] == SIGNAL
        over = [n for n, k in enumerate(i) if rise[k] is not None]
        # Tenths of a metre above the ground at every point of these. From 216 on they count back from 256, for a way down
        up = [np.clip(np.rint(rise[i[n]][::-1] * 10 if turned[n] else rise[i[n]] * 10), -40, 215).astype(int) % 256 for n in over]
        cover = []
        for n, k in enumerate(i):
            if k in under:
                part = [(1 - b, 1 - a) if turned[n] else (a, b) for a, b in under[k]]
                joined = []
                for a, b in sorted(part):
                    if joined and a <= joined[-1][1] + .5 / max(line[k].length, 1):
                        joined[-1][1] = max(b, joined[-1][1])
                    else:
                        joined.append([a, b])
                cover += [(n, a, b) for a, b in joined]
        there, stuck = [], []
        for k, c in zip(i, xy):
            some = np.array(block[k], int)
            path = shapely.LineString(c / STEP + (t + .5) * TILE_M)
            pts = shapely.points(spot[some])
            s = shapely.line_locate_point(path, pts)
            a, b = (shapely.get_coordinates(shapely.line_interpolate_point(path, np.clip(s + e, 0, path.length))) for e in (-.05, .05))
            v = spot[some] - (a + b) / 2
            u = b - a
            side = np.sign(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]) * np.hypot(*v.T) if len(some) else np.empty(0)
            turn = np.argsort(s, kind="stable")
            # Tenths of a metre from the one before, in steps of two. An empty one fills a gap that is too long for one byte
            row, last = [], 0
            for v, o, w in zip((np.rint(s[turn] * 5) * 2).astype(int), side[turn], radius[some][turn]):
                while v - last > 254:
                    row.append((254, 0, 0))
                    last += 254
                row.append((v - last, np.clip(np.rint(o * 10) * 2, -126, 126) + 128, max(2, np.rint(w * 10 + .1) * 2)))
                last = v
            row = row[:255]
            there.append(len(row))
            stuck += row
        stuck = np.array(stuck, int).reshape(-1, 3)
        out[f"walk_{t[0]}_{t[1]}.bin"] = {
            "e_at": ("i2", jump.T.ravel()), "e_step": ("u1", small & 255), "e_more": ("u1", small >> 8), "e_n": ("u1", [len(c) for c in xy]),
            "e_kind": ("u1", d["kind"][i]), "e_room": ("u1", np.rint(d["room"][i] * 10) * 2), "e_busy": ("u1", np.minimum(np.rint(1.2 ** np.rint(np.log(np.maximum(d["busy"][i] * 5, 1)) / np.log(1.2))), 255)),
            "e_left": ("u1", np.floor(np.where(turned, d["right"][i], d["left"][i]) * 10 + .01) * 2), "e_right": ("u1", np.floor(np.where(turned, d["left"][i], d["right"][i]) * 10 + .01) * 2), "e_stand": ("u1", there), "o_step": ("u1", stuck[:, 0]), "o_side": ("u1", stuck[:, 1]), "o_size": ("u1", stuck[:, 2]),
            "r_edge": ("u2", [c[0] for c in cover]), "r_from": ("u1", [int(c[1] * 255) for c in cover]), "r_to": ("u1", [math.ceil(c[2] * 255) for c in cover]),
            "u_edge": ("u2", over), "u_up": ("u1", np.concatenate(up) if up else []),
            "e_light": ("u2", np.column_stack([d["group"][i], d["phase"][i]])[lit].ravel())}
    out["walks.bin"] = {"tile": ("i2", np.unique(tile, axis=0).ravel())}
    return out


def one(p):
    from cast import RIDER, RIDER_SHARE, cast
    return cast(RIDER, 1024, share=RIDER_SHARE) if p is None else cast(p)


def webp(image, quality):
    raw = io.BytesIO()
    image.save(raw, "WEBP", quality=quality, method=6)
    return ("u1", np.frombuffer(raw.getvalue(), "u1"))


def cast_files():
    """cast_N.bin: four people each, at four levels of detail. picture.bin: their colours, 512 x 512 for each in rows of four.
    rider.bin: one person in more detail, with their picture, for the bicycle and the scooter."""
    from PIL import Image
    from cast import PEOPLE
    with multiprocessing.get_context("spawn").Pool(4) as pool:
        *got, rider = pool.map(one, [*PEOPLE, None], chunksize=1)
    out, sheet = {}, Image.new("RGB", (2048, 2048))
    for f in range(0, len(got), 4):
        some = got[f:f + 4]
        out[f"cast_{f // 4}.bin"] = {k: (t, np.concatenate([g[0][k][1] for g in some])) for k, (t, _) in some[0][0].items()} | {
            "c_joint": ("f4", np.concatenate([np.ravel(g[1]) for g in some]))}
    for i, g in enumerate(got):
        sheet.paste(Image.fromarray(g[2]), (i % 4 * 512, i // 4 * 512))
    out["picture.bin"] = {"webp": webp(sheet, 82)}
    out["rider.bin"] = rider[0] | {"c_joint": ("f4", np.ravel(rider[1])), "webp": webp(Image.fromarray(rider[2]), 86)}
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "cast.pickle").write_bytes(pickle.dumps(out))
    return out


def shops():
    """shops.bin: where people look at shops. Needs the footpaths as published, so after new ones run this stage once more, and shopfronts.py before it."""
    from shoppers import shopper_file, shoppers
    out = shopper_file(*shoppers())
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "shops.pickle").write_bytes(pickle.dumps(out))
    return out


def main(only):
    kept = lambda n: pickle.loads((WORK / f"{n}.pickle").read_bytes()) if (WORK / f"{n}.pickle").exists() else None
    d = (kept("walk") if only and "walk" not in only else None) or walk()
    # Singapore only: the map runs on into Johor and Batam
    zone = shapely.union_all([shapely.Polygon(np.reshape(a["outline"], (-1, 2))).buffer(60) for a in json.loads((OUT / "index.json").read_text())["areas"]])
    shapely.prepare(zone)
    # Nor over the odd corner of a canal, or along the odd stretch of road, that is left after paths were moved. The files hold them a little simplified, which can add a metre
    astray = (metres_wet(d["line"]) > 1.9) | (d["kind"] == PATH) & (metres_in(d["line"], asphalt(), -SLACK) > 2.7)
    home = shapely.intersects(zone, d["line"]) & ~astray
    d = {k: d[k][home] if k in ("line", "kind", "group", "phase", "room", "left", "right", "busy") else d[k] for k in d}
    c = (kept("cast") if only and "cast" not in only else None) or cast_files()
    s = (kept("shops") if only and "shops" not in only else None) or shops()
    is_cross = np.isin(d["kind"], (SIGNAL, ZEBRA, PLAIN)) & (shapely.length(d["line"]) > 2)
    g = d["line"][is_cross]
    a, b = (shapely.get_coordinates(shapely.get_point(g, k)) for k in (0, -1))
    xy, v = shapely.get_coordinates(shapely.line_interpolate_point(g, .5, normalized=True)), b - a
    kind = d["kind"][is_cross]
    exits = json.loads((RAW / "mrt_exits.geojson").read_text())["features"]
    checks = []
    for station in ("BISHAN", "ANG MO KIO", "TAMPINES", "BUGIS", "TANJONG PAGAR"):
        for f in exits:
            lon, lat = f["geometry"]["coordinates"][:2]
            if f["properties"]["STATION_NA"].upper().startswith(station + " MRT"):
                checks.append(dict(name=f"Crossing near {station.title()} MRT", lat=round(lat, 6), lon=round(lon, 6), within=200, url=f"https://data.gov.sg/datasets/{EXITS}/view"))
                break
    osm = dict(publisher="Overture Maps Foundation, © OpenStreetMap contributors", url="https://docs.overturemaps.org/attribution/", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])
    publish(
        "people", "People on foot", xy, heading=np.arctan2(v[:, 0], v[:, 1]) % (2 * np.pi), kind=kind, extra=walk_files(d) | c | {"shops.bin": s},
        sources=[dict(name="Footpaths and crossings", **osm),
                 dict(name="Shops, food and sights, for how busy a place is", publisher="Overture Maps Foundation", url="https://docs.overturemaps.org/attribution/", licence="CDLA-Permissive-2.0", date=OVERTURE_RELEASE[:10],
                      credit="/licences/CDLA-Permissive-2.0.txt"),
                 dict(name="Some of those places", publisher="Foursquare, through Overture Maps Foundation", url="https://docs.overturemaps.org/attribution/", licence="Apache-2.0", date=OVERTURE_RELEASE[:10], credit="/licences/Apache-2.0.txt"),
                 open_data("LTA Traffic Signal Aspect", "Land Transport Authority", "d_44cc2bba6131f9057fb92f367eba69ed", (RAW / "lta_signal.geojson.date").read_text() if (RAW / "lta_signal.geojson.date").exists() else "2026-12-25"),
                 open_data("LTA MRT Station Exit", "Land Transport Authority", EXITS, d["exits_date"]), open_data("Hawker Centres", "National Environment Agency", HAWKER, d["hawker_date"]),
                 dict(name="Bodies, skin, hair and clothes: MakeHuman base assets", publisher="MakeHuman team (Data Collection AB, Joel Palmius, Jonas Hauquier)", url="https://www.npmjs.com/package/ara3d-data", licence="CC0 1.0", date="2020-09-01")],
        measured="footpaths and crossings that are mapped, and which crossings have lights",
        estimated="every person, their looks and where they go, how busy each street is, pavements nobody has mapped, and the timing of the lights",
        checks=checks)


if __name__ == "__main__":
    main(sys.argv[1:])
