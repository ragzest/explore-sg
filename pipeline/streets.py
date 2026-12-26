"""Street surfaces, one file per tile. Usage, after decks.py: python pipeline/streets.py [paint] [tx,ty ...]

Measured by LTA: kerb lines, lane markings, arrows. Mapped by OpenStreetMap: footpaths and zebra crossings.
Estimated: the edge of a road where no kerb was surveyed, and pavements beside roads where nobody mapped one.
"""
import collections
import json
import math
import multiprocessing
import os
import sys
import time
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

from config import OUT, TILE_M
from container import pack, unpack
from decks import kerbs, on_ground, raised, stations, steady, widths
from footing import banked
from roads import bays, geojson, pieces, seen_paint

SCALE = 40        # units per metre, so a tile fits 16 bits
CELL = 250        # surfaces are cut into squares, which keeps the browser's triangulation quick
MARGIN = 45
# Style numbers used by src/engine/streets.ts
STYLES = {"F": 1, "J": 2, "M": 3, "B": 4, "C": 5, "B1": 6, "A": 7, "A2": 8, "A5": 9, "E": 10, "A4": 11, "D": 12, "D1": 12, "H": 13,
          "K": 14, "I": 15, "G": 16, "N": 17, "L": 18, "A1": 19, "A3": 20, "S": 21, "O": 22, "P": 23, "T": 1, "R": 2, "B2": 24,
          "C1": 25, "Q": 26, "Q1": 26, "Q2": 26, "A8": 27, "U": 1, "X": 1, "Z": 1, "V": 28, "Y": 17, "A6": 19, "A7": 20}
# Signs that hang over the road: height limits, lane names and lights on tunnel roofs
OVERHEAD = {"1007", "2031", "3411", "3312"}
LANES = ("B", "C", "M", "B2", "C1", "F", "I", "A")     # drawn along a carriageway
ALONG = set("BCFMHDEIGKLO") | {"B1", "B2", "A1", "D1", "C1", "P", "Q", "Q1", "Q2", "N", "Y", "A6", "A"}     # every line that runs along a lane, as in city/traffic.py
ARROWS = {c: i for i, c in enumerate("ABCDEFGHIJKL")}
BICYCLE = 12       # the mark on a cycling path, numbered on from the arrows
LOGO_EVERY = 50    # metres, as in LTA's Standard Details of Road Elements
RED = 5            # p_kind of a cycling path that LTA coats in red. 0 to 3 are the parts that pavement() returns first, 4 is the road
# class -> (grass verge, pavement) in metres beside a road, where no footpath was mapped
BESIDE = {2: (1.5, 1.8), 3: (1.5, 1.8), 4: (1.2, 1.6), 5: (0, 1.5)}
TOWN = shapely.Point(1500, -8200).buffer(2600)     # the city centre, where paving runs from the kerb to the buildings


def strips(xy, left, right):
    """One quad per pair of stations."""
    t = np.gradient(xy, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n = np.column_stack([-t[:, 1], t[:, 0]])
    a, b = xy + n * left[:, None], xy - n * right[:, None]
    return shapely.make_valid(shapely.polygons(np.stack([a[:-1], a[1:], b[1:], b[:-1]], axis=1)))


def solid(g):
    """The polygons of a geometry, without lines and points."""
    parts = shapely.get_parts(shapely.get_parts(np.atleast_1d(g)))
    parts = shapely.get_parts(parts)
    return parts[(shapely.get_type_id(parts) == 3) & (shapely.area(parts) > 0.05)]


def minus(a, b):
    """a without b. GEOS gives up on some shapes unless they are rounded to a millimetre."""
    try:
        return shapely.difference(a, b)
    except shapely.GEOSException:
        return shapely.difference(a, b, grid_size=0.001)


def lines(g):
    parts = shapely.get_parts(shapely.line_merge(shapely.union_all(np.atleast_1d(g))))
    return parts[(shapely.get_type_id(parts) == 1) & (shapely.length(parts) > 0.2)] if len(parts) else parts


def bridged(kerb):
    """Short lines over the gaps that the survey left in a kerb, up to 3 m between two loose ends."""
    ends = np.concatenate([shapely.get_point(kerb, 0), shapely.get_point(kerb, -1)])
    line = np.tile(np.arange(len(kerb)), 2)
    i, j = STRtree(kerb).query(ends, predicate="dwithin", distance=0.005)
    loose = ends[(np.bincount(i, minlength=len(ends)) < 2) & ~shapely.is_closed(kerb)[line]]
    i, j = STRtree(loose).query(loose, predicate="dwithin", distance=3)
    return shapely.linestrings(np.stack([shapely.get_coordinates(loose[k]) for k in (i[i < j], j[i < j])], axis=1))


class Layers:
    """Everything the tiles are cut from, indexed once and shared by the worker processes."""

    def __init__(self):
        up, low = kerbs()
        self.kerb = STRtree(low[shapely.length(low) > 0])
        ps = pieces()
        self.roads = [(p, xy) for p, xy in on_ground() if (not p["covered"] or p["cls"] < 5) and np.ptp(xy, axis=0).max() > 0.1]
        self.road = STRtree(np.array([shapely.LineString(xy) for _, xy in self.roads], object))
        every = STRtree(np.concatenate([up, low]))
        deck = []
        self.deck_way = []
        for p, xy, lift in raised():
            l, r = widths(xy, every, p["width"], p["width"] * 0.75 + 3) if p["cls"] <= 5 else [np.full(len(xy), p["width"] / 2)] * 2
            quads = strips(xy, steady(xy, np.clip(l, 1.5, 25)), steady(xy, np.clip(r, 1.5, 25)))
            deck.append(quads)
            way = np.diff(xy, axis=0)
            self.deck_way.append(way / np.maximum(np.hypot(*way.T), 1e-6)[:, None])
        self.deck, self.deck_way = STRtree(np.concatenate(deck)), np.concatenate(self.deck_way)
        self.tunnel = STRtree(np.array([p["geom"] for p in ps if p["tunnel"] and p["cls"] <= 6], object))
        paths = [p for p in ps if p["cls"] == 7 and not p["tunnel"] and not p["bridge"] and (p["level"] == 0 or p["kind"] == "cycleway" and p["level"] < 0)]
        self.cross = STRtree(np.array([p["geom"] for p in paths if p["sub"] == "crosswalk"], object))
        self.paths = [p for p in paths if p["sub"] not in ("crosswalk", "cycle_crossing")]
        # A path mapped on top of a canal or a river lies on the bank, as it does for riders
        dry = [i for i, p in enumerate(self.paths) if not p["covered"]]
        for i, g in zip(dry, banked(np.array([self.paths[i]["geom"] for i in dry], object))):
            self.paths[i] = dict(self.paths[i], geom=g)
        self.path = STRtree(np.array([p["geom"] for p in self.paths], object))
        rows, g = geojson("lta_lane")
        g, row = shapely.get_parts(g, return_index=True)
        code = np.array([r["TYP_CD"] for r in rows])[row]
        self.lane, self.lane_style = STRtree(g), np.array([STYLES.get(c, 0) for c in code])
        self.lane_road = np.isin(code, list(LANES))
        self.lane_along = np.isin(code, list(ALONG))
        self.painted = STRtree(g[self.lane_road])
        # Posts stand beside a road, never on it. Lights on an arm hang over it, so those don't count
        rows, light = geojson("lta_signal")
        ground = light[[any(k in (r["TYP_NAM"] or "") for k in ("Ground", "Pedestrian")) for r in rows]]
        rows, sign = geojson("lta_sign")
        sign = sign[[str(r["TYP_NAM"]) not in OVERHEAD for r in rows]]
        self.post = STRtree(np.concatenate([geojson("lta_lamp")[1], ground]))
        self.sign = STRtree(np.concatenate([self.post.geometries, sign]))      # a sign may also stand in a road that is newer than it
        self.island = STRtree(self.islands(low, g))
        self.zigzag = STRtree(g[code == "K"])
        rows, g = geojson("lta_arrow")
        self.arrow = STRtree(g)
        self.arrow_type = np.array([ARROWS.get(r["TYP_CD"], 3) for r in rows])
        self.arrow_turn = np.array([float(r["BEARG_NUM"] or 0) for r in rows])
        rows, g = geojson("lta_signal")
        self.signal = STRtree(g)
        rows, g = geojson("lta_cycling")
        self.red, self.logo, self.logo_turn = self.coated(shapely.get_parts(g), [p["geom"] for p in ps if p["bridge"] and p["kind"] == "cycleway"])
        # Station entrances as the exits part draws them. No road runs through one, except where a mapped line does
        halls = OUT.parent / "city" / "exits" / "entrances.bin"
        halls = unpack(halls.read_bytes())[1] if halls.exists() else dict(e_n=[], e_xy=np.zeros(0))
        corners = np.split(halls["e_xy"].reshape(-1, 2) / 100, np.cumsum(np.array(halls["e_n"], int))[:-1])
        halls = shapely.make_valid(np.array([shapely.Polygon(c) for c in corners if len(c) > 2], object))
        half = np.array([p["width"] / 2 + 1 if p["cls"] <= 5 else 1.75 for p, _ in self.roads])
        i, j = self.road.query(halls, predicate="dwithin", distance=half.max())
        close = shapely.distance(halls[i], self.road.geometries[j]) < half[j]
        i, j = i[close], j[close]
        through = {k: shapely.union_all(shapely.buffer(self.road.geometries[j[i == k]], half[j[i == k]])) for k in np.unique(i)}
        self.hall = STRtree(np.array([minus(h, through[k]) if k in through else h for k, h in enumerate(halls)], object))
        # Parking lots along the street, painted on asphalt that is sometimes newer than the kerb survey
        self.lot = STRtree(shapely.make_valid(geojson("ura_lots")[1]))
        # HDB's own car parks, whose driveways have no kerbs or verges
        _, g = geojson("hdb_carparks")
        area = shapely.get_parts(shapely.polygonize([shapely.unary_union(shapely.set_precision(shapely.get_parts(g), 0.01))]))
        self.park = STRtree(area[shapely.area(area) > 60])


    def coated(self, planned, above):
        """LTA's cycling paths as red strips of 2 m, and where a bicycle is painted on them. They lie on OpenStreetMap's line
        where that has the same path, because bicycles in the app follow that one. Nothing is painted below a path that is `above`, on a bridge."""
        mapped = shapely.union_all(np.array([p["geom"] for p in self.paths if p["kind"] == "cycleway"], object))
        planned = shapely.union_all(planned)
        line = np.concatenate([lines(shapely.intersection(mapped, shapely.buffer(planned, 8, quad_segs=2))), lines(shapely.difference(planned, shapely.buffer(shapely.union_all([mapped, *above]), 8, quad_segs=2)))])
        line = line[shapely.length(line) > 4]
        at, turn = [], []
        for g in line[shapely.length(line) > 12]:
            for k, d in enumerate(np.arange(min(g.length / 2, 8), g.length - 3, LOGO_EVERY)):
                way = heading(g, g.interpolate(d).coords[0]) * (1 if k % 2 else -1)
                at.append(g.interpolate(d))
                turn.append(math.atan2(*way) % (2 * math.pi))
        return STRtree(shapely.buffer(line, 1, quad_segs=2, cap_style="flat")), STRtree(np.array(at, object)), np.array(turn)

    def islands(self, kerb, paint):
        """What a closed kerb goes round, without lane paint inside: traffic islands, medians, planted corners."""
        kerb = shapely.union_all(shapely.set_precision(np.concatenate([kerb, bridged(kerb)]), 0.01))
        ring = shapely.get_parts(shapely.polygonize([kerb]))
        ring = ring[(shapely.area(ring) > 1.5) & (shapely.area(ring) < 6000)]
        i, j = STRtree(paint).query(ring, predicate="intersects")
        ring = ring[np.bincount(i, shapely.length(shapely.intersection(ring[i], paint[j])), len(ring)) < 3]
        # A mapped road that runs right through is a yard or a lane between kerbs. A public road may only seem to,
        # because it is drawn a few metres off: so it is where the ring is narrow and a lamp or a light stands inside
        i, j = self.road.query(ring, predicate="intersects")
        run = shapely.length(shapely.intersection(ring[i], self.road.geometries[j]))
        yard = np.array([p["cls"] == 6 for p, _ in self.roads])[j]
        size = 0.6 * np.sqrt(shapely.area(ring)) + 3
        k, _ = self.post.query(shapely.buffer(ring, -0.3), predicate="contains")
        lit = np.isin(np.arange(len(ring)), k) & (shapely.area(ring) < 5 * shapely.length(ring))
        keep = (np.bincount(i, run * yard, len(ring)) < size) & (lit | (np.bincount(i, run * ~yard, len(ring)) < size))
        # A short road mostly inside a median is a gap for turning, newer than the survey, unless something stands on it
        road = self.road.geometries[j]
        ends = np.minimum(*(shapely.distance(ring[i], shapely.get_point(road, e)) for e in (0, -1)))
        gap = (run > 6) & (run > 0.4 * shapely.length(road)) & (shapely.length(road) < 80) & (ends > 0)
        gap[gap] = shapely.distance(road[gap], self.post.geometries[self.post.nearest(road[gap])]) > 2
        for k in np.unique(i[gap]):
            ring[k] = shapely.difference(ring[k], shapely.union_all(shapely.buffer(road[gap & (i == k)], 3)))
        return ring[keep]


def stray(L, box, points, road):
    """True for points of a mapped road that lie on the wrong side of a kerb, beside a painted road that has no line of its own there."""
    out = np.zeros(len(points), bool)
    p, paint = shapely.points(points), near(L.painted, box)
    if not len(paint):
        return out
    i, j = STRtree(paint).query_nearest(p, max_distance=9, all_matches=False)
    way = shapely.shortest_line(p[i], paint[j])
    crossed = np.unique(L.kerb.query(way, predicate="intersects")[0])
    i, foot = i[crossed], shapely.get_point(way[crossed], 1)
    # Does that painted road have a mapped line of its own there, on its side of the kerb? One that only starts further along does not count
    k, r = L.road.query(foot, predicate="dwithin", distance=14)
    across = shapely.get_coordinates(foot)[k] - points[i[k]]
    across /= np.maximum(np.hypot(*across.T), 1e-6)[:, None]
    there = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(p[i[k]], L.road.geometries[r]), 1)) - points[i[k]]
    other = np.array([L.roads[n][0]["cls"] <= 5 for n in r], bool) & (np.abs(across[:, 0] * there[:, 1] - across[:, 1] * there[:, 0]) < 4) & ((across * there).sum(1) > 0.5)
    k, r = k[other], r[other]
    free = np.ones(len(k), bool)
    free[np.unique(L.kerb.query(shapely.shortest_line(foot[k], L.road.geometries[r]), predicate="intersects")[0])] = False
    own = np.isin(np.arange(len(i)), k[free])
    # Nor is it off when another road runs between it and the paint: then it is a carriageway that the survey does not know yet
    k, r = L.road.query(shapely.line_interpolate_point(way[crossed], 0.5, normalized=True), predicate="dwithin", distance=5)
    other = np.array([L.roads[n][0]["cls"] <= 5 for n in r], bool) & (r != road[i[k]])
    k, r = k[other], r[other]
    own[k[shapely.crosses(way[crossed][k], L.road.geometries[r])]] = True
    out[i[~own]] = True
    return out


def unmapped(L, box, road):
    """Road under lane markings that lie beside every mapped one: a carriageway, or part of one, that OpenStreetMap does not have yet."""
    i = L.lane.query(box, predicate="intersects")
    g, divides = L.lane.geometries[i], L.lane_road[i]
    if not len(g):
        return road
    hidden = shapely.union_all([*shapely.buffer(near(L.deck, box), 3, quad_segs=1), *shapely.buffer(near(L.tunnel, box), 16, quad_segs=2)])
    lost = shapely.difference(g, shapely.union(shapely.buffer(road, 1.5, quad_segs=2), hidden))
    long = shapely.length(lost)
    beds = []
    whole = divides & (shapely.length(g) > 6) & (long > 0.6 * shapely.length(g))
    if whole.any():
        # Neighbouring lanes grow together, and the outer ones reach half a lane further
        bed = shapely.buffer(shapely.buffer(shapely.union_all(lost[whole]), 4, quad_segs=3), -1.8, quad_segs=3)
        beds += [shapely.Polygon(q.exterior, [r for r in q.interiors if shapely.Polygon(r).area > 60]) for q in solid(bed) if q.area > 250]
    # Where a mapped road is drawn too narrow, the paint shows how far it really reaches
    stray = shapely.difference(g[long > 1.5], shapely.union(road, hidden)) if (long > 1.5).any() else []
    if len(stray):
        bed = shapely.buffer(shapely.buffer(shapely.union_all(stray), 2.6, quad_segs=2), -1.6, quad_segs=2)
        beds += [shapely.Polygon(q.exterior) if q.area < 400 else q for q in solid(bed)]
    if not beds:
        return road
    bed = shapely.intersection(shapely.union_all(np.array(beds, object)), box)
    return shapely.buffer(shapely.buffer(shapely.union(road, bed), 1, quad_segs=2), -1, quad_segs=2)


def kept(off):
    """(start, end) of each stretch of at least two points that are not `off`. One or two in a row are forgiven."""
    off = off & np.convolve(off, np.ones(3), "same").astype(int).clip(0, 3) >= 3 if len(off) > 2 else np.zeros(len(off), bool)
    edge = np.flatnonzero(np.diff(np.r_[True, off, True].astype(int)))
    return [(a, b) for a, b in edge.reshape(-1, 2) if b - a > 1]


def near(tree, box):
    return tree.geometries[np.sort(tree.query(box, predicate="intersects"))]


def asphalt(L, box):
    """Road surface inside `box`, grown from each centreline out to its kerbs."""
    walls = near(L.kerb, box)
    hits = np.sort(L.road.query(box, predicate="intersects"))
    parts, axis, runs = [], [], []
    for r in hits:
        p, xy = L.roads[r]
        xy = shapely.get_coordinates(shapely.segmentize(shapely.LineString(xy), 5))
        inside = np.flatnonzero(shapely.contains_xy(box, xy[:, 0], xy[:, 1]))
        if not len(inside):
            continue
        xy = xy[max(inside[0] - 1, 0):inside[-1] + 2]
        if len(xy) > 1:
            runs.append((r, xy))
    if not runs:
        return shapely.Polygon(), walls
    # A line drawn a few metres off runs over the verge. The road itself is then found by its paint, in unmapped()
    off = stray(L, box, np.concatenate([xy for _, xy in runs]), np.repeat([r for r, _ in runs], [len(xy) for _, xy in runs]))
    off = np.split(off, np.cumsum([len(xy) for _, xy in runs])[:-1])
    pairs = [(r, xy[a:b]) for (r, xy), o in zip(runs, off) for a, b in kept(o & (L.roads[r][0]["cls"] < 6))]
    for r, xy in pairs:
        p = L.roads[r][0]
        w = p["width"] * (0.6 if p["link"] else 1)
        # Aisles and driveways rarely have kerbs of their own: a ray would find somebody else's
        if p["cls"] == 6:
            left = right = np.full(len(xy), (5.6 if p["sub"] == "parking_aisle" else 4.2) / 2)
            wide = widths(xy, L.kerb, w, 4.5)
            left, right = (np.minimum(a, 4.5) if (a != a[0]).any() else b for a, b in zip(wide, (left, right)))
        else:
            left, right = (np.clip(a, 1.5, 25) for a in widths(xy, L.kerb, w, p["width"] * 0.75 + 3))
        parts += [strips(xy, left, right), shapely.points(xy)[[0, -1]]]
        # Round the ends, so that roads meet without notches
        parts[-1] = shapely.buffer(parts[-1], np.minimum(left, right)[[0, -1]] * 0.98)
        axis.append(shapely.LineString(xy))
    if not axis:
        return shapely.Polygon(), walls
    axis = shapely.union_all(np.array(axis, object))
    yards = shapely.union_all(np.array([shapely.LineString(xy) for r, xy in pairs if L.roads[r][0]["cls"] == 6], object))
    parts = np.concatenate([*parts, *[[b] for b in bays() if b.intersects(box)]])
    try:
        body = shapely.union_all(parts, grid_size=0.01)
    except shapely.GEOSException:   # snapping can collapse a sliver to a point
        body = shapely.union_all(parts)
    wall = shapely.union_all(shapely.buffer(walls, 0.03, cap_style="flat", quad_segs=1)) if len(walls) else shapely.Polygon()
    cut = solid(shapely.difference(body, wall))
    shapely.prepare(axis)
    # A piece that no centreline runs through is road only if it has lane paint. Without, it is a median or a verge
    paint = shapely.union_all(near(L.painted, box))
    shapely.prepare(paint)
    painted = lambda g: shapely.length(shapely.intersection(g, paint)) > 3
    broad = ~shapely.intersects(cut, axis) & (shapely.area(cut) > 60) & (shapely.area(cut) / shapely.length(cut) > 1.2)
    broad[broad] = painted(cut[broad])
    held = np.bincount(L.post.query(shapely.buffer(cut, -0.5), predicate="contains")[0], minlength=len(cut))
    core = shapely.intersects(cut, axis) | broad
    # A road drawn too close to its kerb spills over onto the verge: there posts stand all along, beside the painted road
    for k in np.flatnonzero(core & (held * 120 > shapely.length(cut))):
        if not painted(cut[k:k + 1])[0] and not yards.intersects(cut[k]):
            rest = shapely.union_all(near(STRtree(cut[core & (np.arange(len(cut)) != k)]), cut[k].envelope.buffer(1)))
            # A verge is narrow and touches the road all along. A road that is newer than the survey is wide and touches it at both ends
            long = shapely.length(cut[k])
            core[k] = shapely.length(shapely.intersection(shapely.boundary(cut[k]), shapely.buffer(rest, 0.12, quad_segs=1))) < (0.4 if 2 * shapely.area(cut[k]) > 7 * long else 0.3) * long
    core = cut[core]
    whole = shapely.union_all(core)
    # What lies between that and the kerbs: rounded corners, bays, wide mouths
    reach = shapely.buffer(whole, 8, quad_segs=3)
    rest = solid(shapely.difference(shapely.difference(reach, wall), shapely.buffer(whole, 0.01, quad_segs=1)))
    rim = shapely.boundary(reach)
    shapely.prepare(rim)
    rest = rest[~shapely.dwithin(rest, rim, 0.05)]
    if len(rest):
        edge = shapely.buffer(whole, 0.05, quad_segs=1)
        shapely.prepare(edge)
        share = shapely.length(shapely.intersection(shapely.boundary(rest), edge)) / shapely.length(rest)
        rest = rest[share > 0.22]
        # Medians and verges touch the road too, but only across a kerb
        gate = shapely.buffer(whole, 0.03, quad_segs=1)
        shapely.prepare(gate)
        rest = rest[(shapely.length(shapely.intersection(shapely.boundary(rest), gate)) > 1.5) | painted(rest)] if len(rest) else rest
        rest = rest[~np.isin(np.arange(len(rest)), L.sign.query(shapely.buffer(rest, -0.5), predicate="contains")[0]) | painted(rest)] if len(rest) else rest
    whole = shapely.union_all(np.concatenate([core, rest]))
    # Close the hairlines left by the cuts, which kerb lines cross only where two roads share them
    whole = shapely.buffer(shapely.buffer(whole, 0.12, quad_segs=2, join_style="mitre"), -0.12, quad_segs=2, join_style="mitre")
    keep = [shapely.Polygon(q.exterior, [r for r in q.interiors if shapely.Polygon(r).area > 1.5]) for q in solid(whole)]
    return shapely.simplify(shapely.union_all(np.array(keep, object)), 0.05), walls


def pavement(L, box, road):
    """(mapped footpaths, estimated pavements, estimated grass, concrete islands, red cycling paths), all without the road itself."""
    width = lambda p: {"cycleway": 2.2, "pedestrian": 4.0, "path": 1.3, "steps": 2.0}.get(p["kind"], 1.9 if p["sub"] == "sidewalk" else 1.7)
    hit = np.sort(L.path.query(box, predicate="intersects"))
    ways = np.array([shapely.buffer(L.path.geometries[i], width(L.paths[i]) / 2, quad_segs=2) for i in hit], object)
    roofed = np.array([L.paths[i]["covered"] and L.paths[i]["kind"] != "cycleway" for i in hit], bool)
    red = near(L.red, box)
    open_ = np.concatenate([ways[~roofed], red])
    mapped = shapely.intersection(shapely.union_all(open_), box) if len(open_) else shapely.Polygon()
    rings = []
    for cls, (verge, wide) in BESIDE.items():
        axis = [shapely.LineString(xy) for p, xy in (L.roads[i] for i in L.road.query(box, predicate="intersects")) if p["cls"] == cls and not p["link"]]
        if not axis:
            continue
        # The part of the road surface that belongs to this class
        own = shapely.intersection(road, shapely.buffer(shapely.union_all(np.array(axis, object)), 13, quad_segs=2, cap_style="flat"))
        town = shapely.intersects(TOWN, box)
        if town:
            rings.append(shapely.intersection(shapely.buffer(own, 4.5, quad_segs=2), TOWN))
        ring = shapely.difference(shapely.buffer(own, verge + wide, quad_segs=2), shapely.buffer(own, verge, quad_segs=2))
        rings.append(shapely.difference(ring, TOWN) if town else ring)
    guess = shapely.difference(shapely.union_all(np.array(rings, object)), road) if rings else shapely.Polygon()
    if not mapped.is_empty and not guess.is_empty:
        # A mapped path nearby is the pavement, except in town where the whole roadside is paved
        guess = shapely.union_all([shapely.difference(guess, shapely.union(shapely.buffer(mapped, 6, quad_segs=1), TOWN)),
                                   shapely.intersection(shapely.difference(guess, mapped), TOWN)])
    # Below a roof the ground is paved like a pavement, and the walkway above it is drawn elsewhere
    if roofed.any():
        guess = shapely.union(guess, shapely.intersection(shapely.union_all(ways[roofed]), box))
    tidy = lambda g: shapely.make_valid(shapely.simplify(shapely.buffer(shapely.buffer(minus(g, road), -0.25, quad_segs=1), 0.25, quad_segs=1), 0.08))
    mapped, guess = tidy(mapped), tidy(guess)
    red = tidy(shapely.intersection(shapely.union_all(red), box)) if len(red) else shapely.Polygon()
    # Traffic islands: small ones are concrete, the rest is planted. So is the strip between kerb and footpath
    holes = [shapely.Polygon(r) for q in solid(road) for r in q.interiors]
    holes = np.array([h for h in holes if h.area < 6000 and h.area < 6.5 * h.length], object)
    size = shapely.area(holes) / np.maximum(shapely.length(holes), 1e-6) if len(holes) else np.array([])
    axis = [shapely.LineString(xy) for p, xy in (L.roads[i] for i in L.road.query(box, predicate="intersects")) if p["cls"] <= 4]
    green = [*holes[size > 0.8]]
    if axis:
        own = shapely.intersection(road, shapely.buffer(shapely.union_all(np.array(axis, object)), 13, quad_segs=2, cap_style="flat"))
        verge = shapely.buffer(own, 6, quad_segs=2)
        green.append(shapely.difference(verge, TOWN) if shapely.intersects(TOWN, box) else verge)
    paved = shapely.union(mapped, guess)
    green = tidy(shapely.difference(shapely.union_all(np.array(green, object)), paved)) if green else shapely.Polygon()
    return mapped, guess, green, shapely.union_all(np.array([*holes[size <= 0.8]], object)), red


def lifted(L, geoms):
    """True for each marking that is painted on a deck rather than on the road beneath it."""
    out = np.zeros(len(geoms), bool)
    if not len(geoms):
        return out
    mid = shapely.line_interpolate_point(geoms, 0.5, normalized=True)
    ends = np.stack([shapely.get_coordinates(shapely.get_point(geoms, 0)), shapely.get_coordinates(shapely.get_point(geoms, -1))])
    way = ends[1] - ends[0]
    size = np.hypot(*way.T)
    q, hit = L.deck.query(mid, predicate="intersects")
    along = np.abs((way[q] * L.deck_way[hit]).sum(1)) > 0.9 * size[q]
    # Short or crosswise marks follow the deck only where no road runs below
    q2, _ = L.road.query(mid, predicate="dwithin", distance=9)
    below = np.zeros(len(geoms), bool)
    below[q2] = True
    out[q[along | ~below[q]]] = True
    return out


def zebra(L, box, road):
    """White bars of each zebra crossing: mapped crossings that have LTA zigzag lines and no traffic light."""
    bars = []
    for g in near(L.cross, box):
        way = shapely.intersection(g, road)
        way = max(shapely.get_parts(way), key=lambda w: w.length, default=None)
        if way is None or way.length < 3 or shapely.get_type_id(way) != 1 or not box.contains(way.centroid):
            continue
        if not len(L.zigzag.query(way, predicate="dwithin", distance=14)) or len(L.signal.query(way, predicate="dwithin", distance=9)):
            continue
        a, b = np.array(way.coords[0]), np.array(way.coords[-1])
        t = (b - a) / max(np.hypot(*(b - a)), 1e-6)
        n = np.array([-t[1], t[0]])
        for s in np.arange(0.5, np.hypot(*(b - a)) - 0.4, 1.0):
            c = a + t * s
            bars.append([c - n * 1.6 - t * 0.25, c + n * 1.6 - t * 0.25, c + n * 1.6 + t * 0.25, c - n * 1.6 + t * 0.25])
    return np.array(bars).reshape(-1, 4, 2)


def buried(L, geoms, surface):
    """True for each marking that LTA mapped inside a road tunnel. `surface` is the road one can see."""
    out = np.zeros(len(geoms), bool)
    under = np.unique(L.tunnel.query(geoms, predicate="dwithin", distance=14)[0]) if len(geoms) and len(L.tunnel.geometries) else []
    if not len(under):
        return out
    g = geoms[under]
    seen = shapely.length(shapely.intersection(g, shapely.buffer(surface, 1.5, quad_segs=2))) > 0.4 * shapely.length(g)
    out[under[~seen]] = True
    # Under a surface road as well: it belongs to the tunnel if only the tunnel runs its way
    for i, q in zip(under[seen], g[seen]):
        a, b = shapely.get_coordinates(q)[[0, -1]]
        long = np.hypot(*(b - a))
        if long < 4:
            continue
        aligned = lambda lines: any(abs(heading(line, (a + b) / 2) @ (b - a)) > .97 * long for line in lines)
        mid = shapely.Point((a + b) / 2)
        above = [shapely.LineString(L.roads[k][1]) for k in L.road.query(mid, predicate="dwithin", distance=22)]
        out[i] = aligned(L.tunnel.geometries[L.tunnel.query(mid, predicate="dwithin", distance=14)]) and not aligned(above)
    return out


def heading(line, at):
    """Unit vector along a line, next to a point."""
    d = shapely.line_locate_point(line, shapely.Point(at))
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, v))[0] for v in (max(d - 4, 0), min(d + 4, line.length)))
    return (b - a) / max(np.hypot(*(b - a)), 1e-6)


def inside(line, room):
    """A marking with what lies up to 1 m outside the room moved to its edge, and cut where it lies further out."""
    out = []
    for g in lines(shapely.segmentize(line, 3)):
        xy = shapely.get_coordinates(g)
        p = shapely.points(xy)
        far = shapely.distance(p, room)
        move = (far > 0) & (far <= 1)
        if move.any():
            xy[move] = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(p[move], room), 1))
        cut = np.flatnonzero(np.diff(np.r_[True, far > 1, True].astype(int)))
        out += [shapely.LineString(xy[a:b]) for a, b in cut.reshape(-1, 2) if b - a > 1]
    return shapely.MultiLineString(out)


def markings(L, box, whole, units, s):
    """Lane markings of a tile, each as far as it lies in the tile and on the road. `whole` is the road surface of the tile."""
    for k in ("m_xy", "m_n", "m_style", "m_up"):
        s[k] = []
    hit = np.sort(L.lane.query(box, predicate="intersects"))
    hit = hit[L.lane_style[hit] > 0]
    geoms = L.lane.geometries[hit]
    lift = lifted(L, geoms)
    # Off a bridge, paint keeps inside the kerb. Where the two surveys differ by up to a metre an edge line moves in, and further out it ends
    beyond = shapely.difference(shapely.buffer(box, 3, join_style="mitre"), box)
    inner = shapely.buffer(shapely.union(whole, beyond), -0.3, quad_segs=2)
    shapely.prepare(inner)
    part, over = geoms.copy(), ~shapely.covers(box, geoms)
    part[over] = shapely.intersection(part[over], box)
    out = ~lift & ~shapely.covers(inner, part)
    part[out] = [inside(g, inner) for g in part[out]]
    part[out] = shapely.line_merge(shapely.intersection(part[out], shapely.buffer(whole, 0.3, quad_segs=2)))     # a moved line may cut a corner
    part[over] = shapely.line_merge(part[over])
    part, of = shapely.get_parts(part, return_index=True)
    # Crumbs that a cut leaves behind
    fit = (shapely.get_type_id(part) == 1) & ((shapely.length(part) > 1) | (shapely.length(part) > 0.9 * shapely.length(geoms[of])))
    geoms, hit, lift = part[fit], hit[of[fit]], lift[of[fit]]
    indoors = np.zeros(len(geoms), bool)
    indoors[L.hall.query(shapely.line_interpolate_point(geoms, .5, normalized=True), predicate="within")[0]] = True
    keep = (lift | ~buried(L, geoms, whole)) & ~indoors
    hit, geoms, lift = hit[keep], geoms[keep], lift[keep]
    order = np.lexsort([L.lane_style[hit], lift])
    for style in np.unique(L.lane_style[hit]):
        for up in (0, 1):
            pick = [i for i in order if L.lane_style[hit[i]] == style and lift[i] == up]
            if not pick:
                continue
            for g in shapely.simplify(lines(geoms[pick]) if style != 17 else shapely.get_parts(geoms[pick]), 0.03):
                c = units(np.array(g.coords))
                if len(c) < 2:
                    continue
                s["m_xy"].append(c)
                s["m_n"].append(len(c))
                s["m_style"].append(style)
                s["m_up"].append(up)


def missing():
    """Ground for the public streets that vehicles drive but that have no surface: roads that are newer than the kerb survey, whose old kerbs
    hold the asphalt back. A strip along the line of the road network, as wide as the road or a slip lane, and clear of buildings."""
    from placement import BRIDGE, CAR, buried, carried, network, walls
    from nav import LINK
    line, flags, cls, level, half = network()
    pick = ((flags & CAR) > 0) & ((flags & BRIDGE) == 0) & (cls <= 5) & (level == 0) & ~buried()
    line, flags, half = line[pick], flags[pick], half[pick]
    ground, built = STRtree(carried()), STRtree(walls())
    i, j = ground.query(line, predicate="intersects")
    on = np.bincount(i, shapely.length(shapely.intersection(line[i], ground.geometries[j])), len(line))
    out = []
    for k in np.flatnonzero(shapely.length(line) - on > 3):
        under = ground.geometries[ground.query(line[k], predicate="intersects")]
        bare = shapely.get_parts(shapely.difference(line[k], shapely.union_all(under)))
        for g in bare[shapely.length(bare) > 3]:
            strip = shapely.buffer(g, min(max(half[k] * (.6 if flags[k] & LINK else 1), 1.75), 5), quad_segs=3)
            out.append(shapely.difference(strip, shapely.buffer(shapely.union_all(built.geometries[built.query(strip, predicate="intersects")]), .3)))
    return np.array(out, object)


def guessed(L):
    """Lane lines for main roads where LTA has mapped none, because they are private, as at the airport, or newer than the survey.
    [(line, style)], midway between the lanes that traffic.py found. An estimate. Small streets stay bare: many of them have no lines."""
    from placement import BRIDGE, CAR, buried, network
    line, flags, cls, level, half = network()
    folder = OUT.parent / "city" / "traffic"
    keys = [f.stem for f in sorted((OUT / "nav").glob("*_*.bin"))]       # in the order of network()
    sets = [unpack((folder / f"lanes_{k}.bin").read_bytes())[1] for k in keys]
    many = np.concatenate([q["n"].astype(int).reshape(-1, 2) for q in sets])
    if len(many) != len(line):
        print("lanes are older than the network: no lane lines guessed. Run city/traffic.py and this again")
        return []
    steps = np.concatenate([q["k"].astype(int) for q in sets])
    off = np.concatenate([q["off"] for q in sets]) / 10 - 12.8
    first = np.cumsum(many.sum(1) * steps) - many.sum(1) * steps
    street = ((flags & CAR) > 0) & (cls <= 5)
    out, style, edge = [], [], []
    for e in np.flatnonzero(street & (cls <= 4) & ((flags & BRIDGE) == 0) & (level == 0) & ~buried() & (many.sum(1) > 1) & (shapely.length(line) > 8)):
        k, (ahead, back) = steps[e], many[e]
        rows = off[first[e]:first[e] + (ahead + back) * k].reshape(-1, k)
        order = np.argsort(-np.median(rows, axis=1))
        n = max(k, 2)
        at = np.linspace(0, line[e].length, n)
        xy, to = (shapely.get_coordinates(shapely.line_interpolate_point(line[e], np.clip(at + d, 0, line[e].length))) for d in (0, .5))
        back_to = shapely.get_coordinates(shapely.line_interpolate_point(line[e], np.clip(at - .5, 0, line[e].length)))
        way = (to - back_to) / np.maximum(np.hypot(*(to - back_to).T), 1e-6)[:, None]
        left = np.column_stack([-way[:, 1], way[:, 0]])
        for a, b in zip(order, order[1:]):
            if np.median(rows[a] - rows[b]) < 2.2:
                continue
            middle = np.broadcast_to((rows[a] + rows[b]) / 2, n)
            out.append(shapely.LineString(xy + left * middle[:, None]))
            style.append(10 if (a < ahead) != (b < ahead) else 6 if cls[e] == 0 else 4)
            edge.append(e)
    out, style = np.array(out, object), np.array(style)
    # Not on a road that LTA has surveyed: there a missing line is missing in the street too
    paint = STRtree(L.lane.geometries[L.lane_along])
    i, j = paint.query(out, predicate="dwithin", distance=1.7)
    done = np.zeros(len(out))
    for k in np.unique(i):
        done[k] = shapely.length(shapely.intersection(out[k], shapely.union_all(shapely.buffer(paint.geometries[j[i == k]], 1.7, quad_segs=2))))
    share = np.bincount(edge, done, len(line)) / np.maximum(np.bincount(edge, shapely.length(out), len(line)), 1e-6)
    fresh = share[edge] < .25
    out, style = out[fresh], style[fresh]
    # Nor across a junction
    roads = np.flatnonzero(street & (level == 0))
    cross = STRtree(line[roads])
    result = []
    for g, st in zip(out, style):
        away = [shapely.buffer(paint.geometries[paint.query(g, predicate="dwithin", distance=1.7)], 1.7, quad_segs=2)]
        for r in roads[cross.query(g, predicate="dwithin", distance=8)]:
            p = shapely.get_coordinates(shapely.shortest_line(g, line[r]))[0]
            if abs(heading(g, p) @ heading(line[r], p)) < .87:
                away.append([shapely.buffer(line[r], half[r] + 1.5, quad_segs=2)])
        for q in shapely.get_parts(shapely.difference(g, shapely.union_all(np.concatenate(away)))):
            if q.length > 8:
                result.append((q, st))
    return result


def mended(old, kerb, box, mid, polygons):
    """The surfaces and kerbs of a tile with the strips of missing() laid in. None where there is nothing to lay."""
    near = repaint.strips.geometries[repaint.strips.query(box, predicate="intersects")]
    if not len(near):
        return None
    strip = shapely.intersection(shapely.union_all(near), box)
    s = {}
    road = polygons(old["a_xy"].reshape(-1, 2) / SCALE, old["a_n"], old["a_rings"], mid)
    before = shapely.union_all(road[shapely.intersects(road, strip)])
    new = solid(shapely.difference(strip, before))
    new = new[shapely.area(new) > .3]
    rest = polygons(old["p_xy"].reshape(-1, 2) / SCALE, old["p_n"], old["p_rings"], mid)
    kinds = old["p_kind"]
    touch = np.flatnonzero(shapely.intersects(rest, strip))
    whole = np.setdiff1d(np.arange(len(rest)), touch)
    left = [(q, kinds[k]) for k in touch for q in solid(shapely.difference(rest[k], strip)) if q.area > .1]
    for name, parts in (("a", [(q, 0) for q in [*road, *new]]), ("p", [(rest[k], kinds[k]) for k in whole] + left)):
        rings = [[q.exterior, *q.interiors] for g, _ in parts for q in solid(g)]
        s[f"{name}_rings"] = [len(r) for r in rings]
        s[f"{name}_n"] = [len(r.coords) - 1 for q in rings for r in q]
        s[f"{name}_xy"] = np.rint((np.concatenate([np.array(r.coords)[:-1] for q in rings for r in q]) - mid) * SCALE).astype(int).ravel()
        if name == "p":
            s["p_kind"] = [k for g, k in parts for _ in solid(g)]
    # Old kerbs across the strip go, and it gets kerbs of its own where it does not run into the road
    kerb = shapely.get_parts(shapely.difference(kerb, shapely.buffer(strip, -.05)))
    edge = shapely.difference(shapely.boundary(shapely.orient_polygons(strip)), shapely.union_all([shapely.buffer(before, .25), shapely.boundary(box).buffer(.05)]))
    edge = lines(edge)
    edge = edge[shapely.length(edge) > 1]
    ahead = shapely.get_coordinates(shapely.line_interpolate_point(edge, shapely.length(edge) / 2 + .05))
    at = shapely.get_coordinates(shapely.line_interpolate_point(edge, shapely.length(edge) / 2))
    way = (ahead - at) / .05
    probe = at + np.column_stack([-way[:, 1], way[:, 0]]) * .15
    good = shapely.contains_xy(strip, *probe.T)
    edge = np.array([g if ok else shapely.reverse(g) for g, ok in zip(edge, good)], object)
    return s, np.concatenate([kerb, edge])


def repaint(tile):
    """Only the lane markings of a tile, on the surface that it has, and asphalt where a driven street has none.
    Kerbs of driveways under a building go, as they would show through its walls."""
    from space import polygons      # in city/
    L, (tx, ty) = cut.layers, tile
    f = OUT / "streets" / f"{tx}_{ty}.bin"
    _, old = unpack(f.read_bytes())
    mid = np.array([tx + .5, ty + .5]) * TILE_M
    box = shapely.box(*(mid - TILE_M / 2), *(mid + TILE_M / 2))
    s = {}
    n = old["k_n"].astype(int)
    kerb = shapely.linestrings(old["k_xy"].reshape(-1, 2) / SCALE + mid, indices=np.repeat(np.arange(len(n)), n))
    laid = mended(old, kerb, box, mid, polygons)
    if laid:
        s, kerb = laid
    get = lambda k: np.asarray(s.get(k, old[k]))
    whole = shapely.union_all(polygons(get("a_xy").reshape(-1, 2) / SCALE, get("a_n"), get("a_rings"), mid))
    markings(L, box, whole, lambda xy: np.rint((xy - mid) * SCALE).astype(int), s)
    room = shapely.buffer(whole, -0.3, quad_segs=1)
    for k in repaint.guess.query(box, predicate="intersects"):
        for g in lines(shapely.intersection(repaint.guess.geometries[k], shapely.intersection(room, box))):
            if g.length > (1 if repaint.guess_style[k] == 16 else 4):       # the lines of a yellow box are short
                c = np.rint((np.array(shapely.simplify(g, .05).coords) - mid) * SCALE).astype(int)
                s["m_xy"].append(c), s["m_n"].append(len(c)), s["m_style"].append(repaint.guess_style[k]), s["m_up"].append(0)
    s["m_xy"] = np.concatenate(s["m_xy"]).ravel() if s["m_xy"] else []
    i, j = repaint.walls.query(kerb, predicate="intersects")
    for k in np.unique(i):
        kerb[k] = shapely.difference(kerb[k], shapely.union_all(repaint.walls.geometries[j[i == k]]))
    kerb = shapely.get_parts(kerb)
    kerb = kerb[shapely.length(kerb) > 0.3]
    s["k_n"] = shapely.get_num_coordinates(kerb).tolist()
    s["k_xy"] = np.rint((shapely.get_coordinates(kerb) - mid) * SCALE).astype(int).ravel()
    names = {k: f"{v.dtype.kind}{v.dtype.itemsize}" for k, v in old.items()}
    f.write_bytes(pack({k: (names[k], s.get(k, old[k])) for k in old}))
    return tile, f.stat().st_size


def cut(tile):
    L, (tx, ty) = cut.layers, tile
    x0, y0 = tx * TILE_M, ty * TILE_M
    mid = np.array([x0 + TILE_M / 2, y0 + TILE_M / 2])
    box = shapely.box(x0, y0, x0 + TILE_M, y0 + TILE_M)
    s = collections.defaultdict(list)
    units = lambda xy: np.rint((xy - mid) * SCALE).astype(int)
    road, walls, beside = [], [], [[], [], [], [], []]
    for i in range(0, TILE_M, 500):
        for j in range(0, TILE_M, 500):
            part = shapely.box(x0 + i, y0 + j, x0 + i + 500, y0 + j + 500)
            wide = shapely.buffer(part, MARGIN, join_style="mitre")
            a, w = asphalt(L, wide)
            a = minus(unmapped(L, wide, a), shapely.union_all(np.concatenate([near(L.island, wide), near(L.hall, wide)])))
            bays = near(L.lot, wide)
            bays = bays[shapely.dwithin(bays, a, 0.6)] if len(bays) and not a.is_empty else bays[:0]
            if len(bays):
                a = shapely.buffer(shapely.buffer(shapely.union_all([a, *shapely.buffer(bays, 0.25, join_style="mitre")]), 0.4, quad_segs=2), -0.4, quad_segs=2)
            road.append(shapely.intersection(a, part))
            lots = near(L.park, wide)
            lots = shapely.buffer(shapely.union_all(lots), -0.4, quad_segs=1) if len(lots) else None
            for k, (some, g) in enumerate(zip(beside, pavement(L, wide, a))):
                some.append(shapely.intersection(shapely.difference(g, lots) if lots is not None and k in (1, 2, 3) else g, part))
            # Kerbs follow the edge of the road, but not where the road runs on under a bridge ramp or out of the square
            if not a.is_empty:
                rim = shapely.intersection(shapely.boundary(shapely.orient_polygons(a)), part)
                block = [shapely.buffer(near(L.deck, wide), 0.7, quad_segs=1), shapely.buffer(near(L.tunnel, wide), 9, quad_segs=2)]
                block = shapely.union_all(np.concatenate(block)) if sum(map(len, block)) else None
                rim = shapely.difference(rim, block) if block is not None else rim
                walls.append(shapely.difference(rim, lots) if lots is not None else rim)
    if not walls:
        return tile, 0
    for name, sets in (("a", [road]), ("p", beside)):
        for kind, geoms in enumerate(sets):
            for g in geoms:
                if g.is_empty:
                    continue
                gx, gy = (math.floor(v / CELL) * CELL for v in shapely.bounds(g)[:2])
                for cx in (0, CELL):
                    for cy in (0, CELL):
                        for q in solid(shapely.intersection(g, shapely.box(gx + cx, gy + cy, gx + cx + CELL, gy + cy + CELL))):
                            rings = [q.exterior, *q.interiors]
                            s[f"{name}_rings"].append(len(rings))
                            s[f"{name}_n"] += [len(r.coords) - 1 for r in rings]
                            s[f"{name}_xy"] += [units(np.array(r.coords)[:-1]) for r in rings]
                            s[f"{name}_kind"].append(RED if kind == 4 else kind)
    # Merging can turn a line round, so put the road back on the left of every kerb
    kerb = lines(np.array(walls, object))
    sample = shapely.get_coordinates(shapely.line_interpolate_point(kerb, shapely.length(kerb) / 2))
    ahead = shapely.get_coordinates(shapely.line_interpolate_point(kerb, shapely.length(kerb) / 2 + 0.05))
    way = ahead - sample
    way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
    probe = sample + np.column_stack([-way[:, 1], way[:, 0]]) * 0.15
    whole = shapely.union_all(np.array(road, object))
    shapely.prepare(whole)
    left = shapely.contains_xy(whole, probe[:, 0], probe[:, 1])
    for g, ok in zip(kerb, left):
        c = units(np.array(g.coords))
        s["k_xy"].append(c if ok else c[::-1])
        s["k_n"].append(len(c))
    markings(L, box, whole, units, s)
    hit = np.sort(L.arrow.query(box, predicate="contains"))
    at = shapely.get_coordinates(L.arrow.geometries[hit])
    turn = np.radians(L.arrow_turn[hit])
    way = np.column_stack([np.sin(turn), np.cos(turn)])
    dash = shapely.linestrings(np.stack([at - way * 2.2, at + way * 2.2], axis=1))
    keep = lifted(L, dash) | ~buried(L, dash, whole)
    hit, at, turn, way = hit[keep], at[keep], turn[keep], way[keep]
    s["g_xy"].append(units(at))
    s["g_turn"] += np.rint(turn * 1000).astype(int).tolist()
    s["g_type"] += L.arrow_type[hit].tolist()
    s["g_up"] += lifted(L, shapely.linestrings(np.stack([at - way, at + way], axis=1))).astype(int).tolist()
    # Bicycles on the cycling paths, but not where one crosses a road
    hit = np.sort(L.logo.query(box, predicate="contains"))
    hit = hit[~shapely.dwithin(L.logo.geometries[hit], whole, 1.2)]
    s["g_xy"].append(units(shapely.get_coordinates(L.logo.geometries[hit])))
    s["g_turn"] += np.rint(L.logo_turn[hit] * 1000).astype(int).tolist()
    s["g_type"] += [BICYCLE] * len(hit)
    s["g_up"] += [0] * len(hit)
    s["z_xy"].append(units(zebra(L, box, whole).reshape(-1, 2)))
    cat = lambda k: np.concatenate(s[k]).ravel() if s[k] else []
    kinds = {"xy": "i2", "n": "u2", "rings": "u2", "kind": "u1", "style": "u1", "up": "u1", "type": "u1", "turn": "i2"}
    names = [f"{a}_{b}" for a, bs in dict(a="xy n rings", p="xy n rings kind", k="xy n", m="xy n style up", g="xy turn type up", z="xy").items() for b in bs.split()]
    out = OUT / "streets" / f"{tx}_{ty}.bin"
    out.write_bytes(pack({k: (kinds[k[2:]], cat(k) if k.endswith("_xy") else s[k]) for k in names}))
    return tile, out.stat().st_size


def main():
    t0 = time.time()
    (OUT / "streets").mkdir(exist_ok=True)
    L = cut.layers = Layers()
    xy = np.concatenate([p for _, p in L.roads])
    tiles = sorted({(int(a), int(b)) for a, b in np.floor(xy / TILE_M)})
    work, named = cut, sys.argv[1:]
    if named[:1] == ["paint"]:
        # The finish, five minutes, after nav.py and kerbs.py: lane markings, kerbs cut off at buildings, and asphalt where a driven street has none
        work, named = repaint, named[1:]
        sys.path.append(str(Path(__file__).parent / "city"))
        from placement import walls
        repaint.walls = STRtree(shapely.buffer(walls(), -0.1, join_style="mitre"))
        repaint.strips = STRtree(missing())
        guess = guessed(L) + seen_paint()
        repaint.guess, repaint.guess_style = STRtree(np.array([g for g, _ in guess], object)), [int(k) for _, k in guess]
        print(f"{len(guess)} lane lines guessed, {sum(g.length for g, _ in guess) / 1000:.0f} km", flush=True)
        tiles = [t for t in tiles if (OUT / "streets" / f"{t[0]}_{t[1]}.bin").exists()]
    if named:
        tiles = [tuple(map(int, a.split(","))) for a in named]   # just these
    print(len(tiles), "tiles,", round(time.time() - t0), "s to read", flush=True)
    total, done = 0, []
    with multiprocessing.get_context("fork").Pool(4, os.nice, (10,)) as pool:
        for i, (tile, size) in enumerate(pool.imap_unordered(work, tiles, chunksize=1)):
            total += size
            done += [f"{tile[0]}_{tile[1]}"] if size else []
            if i % 25 == 0 or len(tiles) < 10:
                print(i, tile, size // 1000, "KB", round(time.time() - t0), "s", flush=True)
    if work is repaint:
        import dry
        dry.main()
    if len(sys.argv) == 1:
        (OUT / "streets" / "index.json").write_text(json.dumps(sorted(done), separators=(",", ":")))
    print("total", total // 1_000_000, "MB")


if __name__ == "__main__":
    main()
