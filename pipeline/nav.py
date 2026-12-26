"""Build the road and path network that bicycles and cars travel on, in public/data/nav.

Usage: python pipeline/nav.py, after build.py (which clears public/data) and streets.py. Then run city/traffic.py,
city/parked.py and tours.py, which count on the edges written here.

The network is cut wherever it would pass through a building, and each piece carries the width that is
clear of walls. The app only ever moves a craft within that width, so it cannot enter a building.
"""
import collections
import json
import math
import shutil

import numpy as np
import pyarrow.parquet as pq
import pyproj
import shapely
import shapely.ops
from shapely.strtree import STRtree

from config import CRS_SG, CRS_WGS84, ORIGIN_E, ORIGIN_N, OUT, RAW, TILE_M
from container import pack, unpack
from openings import opened
from roads import width_seen

TO_SG = pyproj.Transformer.from_crs(CRS_WGS84, CRS_SG, always_xy=True)
NAV = OUT / "nav"

# class: (id as in build.py, width in metres, typical speed limit in km/h, cars, bicycles)
# Bicycles are barred from expressways, which OSM tags as motorway. The footways here are shared paths,
# park connectors and ordinary footpaths, where bicycles may be ridden slowly.
CLASSES = {
    "motorway": (0, 17, 90, 1, 0), "trunk": (1, 14, 70, 1, 1), "primary": (2, 12, 60, 1, 1),
    "secondary": (3, 10.5, 50, 1, 1), "tertiary": (4, 9, 50, 1, 1), "residential": (5, 6.5, 40, 1, 1),
    "unclassified": (5, 6.5, 40, 1, 1), "living_street": (5, 5, 20, 1, 1), "service": (6, 4, 20, 1, 1),
    "track": (6, 3, 20, 0, 1), "cycleway": (7, 2.4, 25, 0, 1), "footway": (7, 1.8, 10, 0, 1),
    "pedestrian": (7, 4, 10, 0, 1), "path": (7, 1.6, 10, 0, 1)}
CAR, BIKE, FWD, BACK, BRIDGE, LINK, GUESS, CYCLE = (1 << i for i in range(8))
CAR_MODES = {"motor_vehicle", "car", "vehicle"}
OPEN_BELOW = 35          # decimetres: a solid that starts higher than this can be passed under
TIGHT = .65              # metres: a path whose middle is closer to a wall than this is closed there
CAR_FITS = 1.2           # the same for service roads open to cars
OFF = 8                  # metres: a road line this close to the surveyed asphalt belongs on it
FAST_OFF = 3            # metres: an expressway is mapped well. If the asphalt is further from it, the asphalt is missing, and streets.py lays it
EASE = 6                # a road moves sideways over this many times the shift
EDGE = 1.6               # metres from the middle of a lane to the kerb
MIN_ISLAND = 2500        # metres of connected network worth being placed on


class Groups:
    """Which nodes hang together."""

    def __init__(self):
        self.up = {}

    def find(self, n):
        up = self.up
        up.setdefault(n, n)
        while up[n] != n:
            up[n] = up[up[n]]
            n = up[n]
        return n

    def join(self, a, b):
        self.up[self.find(a)] = self.find(b)


def covers(rule, a, b):
    """True when a rule holds for the middle of the stretch a..b (shares of the segment)."""
    r = rule["between"]
    return not r or r[0] <= (a + b) / 2 <= r[1]


def access(rules, a, b):
    """(cars allowed, forward, backward, bicycles allowed) on a stretch."""
    car, fwd, back, bike = True, True, True, True
    for r in rules or []:
        w = r["when"] or {}
        if r["access_type"] != "denied" or w.get("during") or w.get("vehicle") or w.get("using") or not covers(r, a, b):
            continue
        modes = set(w.get("mode") or [])
        hits_car, hits_bike = not modes or modes & CAR_MODES, not modes or modes & {"bicycle", "vehicle"}
        if w.get("heading") == "backward":
            back = back and not hits_car
        elif w.get("heading") == "forward":
            fwd = fwd and not hits_car
        else:
            car, bike = car and not hits_car, bike and not (hits_bike and modes)
    return car, fwd, back, bike


def tunnelled(r):
    return any("is_tunnel" in f["values"] for f in r["road_flags"] or [])


def solids():
    """Footprints that reach the ground, as drawn in the app, and which of them are small and low.

    Those stand where a footbridge or a covered walkway crosses a road, so they do not close a public road."""
    out, slight, tiles = [], [], json.loads((OUT / "index.json").read_text())
    for i, (tx, ty, *_) in enumerate(tiles["tiles"]):
        _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
        o = np.array([(tx + .5) * TILE_M, (ty + .5) * TILE_M])
        xy = s["b_xy"].reshape(-1, 2) / 10 + o
        c = r = 0
        for k, n in enumerate(s["b_rings"].tolist()):
            outer = xy[c:c + int(s["b_n"][r])]
            c += int(s["b_n"][r:r + n].sum())
            r += n
            if s["b_base"][k] < OPEN_BELOW:
                out.append(shapely.Polygon(outer))
                slight.append(out[-1].area < 150 and s["b_top"][k] <= 80)
    for m in tiles["landmarks"]:
        if m["id"] not in ("helix", "flyer"):
            out += [shapely.Polygon(np.reshape(p["ring"], (-1, 2))) for p in m["shapes"]]
    g = np.array(out, object)
    return np.where(shapely.is_valid(g), g, shapely.buffer(g, 0)), np.array(slight + [False] * (len(out) - len(slight))), tiles


def pieces(line, start, end, tree, walls, near):
    """Parts of a line that stay outside buildings, each with its end nodes (None where it was cut)."""
    hit = [walls[i] for i in tree.query(line, predicate="dwithin", distance=near)]
    if not hit:
        return [(line, start, end)], False
    rest = shapely.difference(line, shapely.buffer(shapely.union_all(hit), near))
    c = np.asarray(line.coords)
    out = []
    for p in shapely.get_parts(rest):
        if p.geom_type != "LineString" or p.length < 1.5:
            continue
        q = np.asarray(p.coords)
        out.append((p, start if np.allclose(q[0], c[0]) else None, end if np.allclose(q[-1], c[-1]) else None))
    return out, True


def asphalt():
    """The road surface as drawn, from LTA's kerb lines, whole and less a strip along the kerbs where no vehicle's middle
    can be. In squares of 100 m, because a search in small shapes is quick."""
    def squares(g):
        if shapely.is_empty(g):
            return []
        x0, y0, x1, y1 = shapely.bounds(g)
        cells = [shapely.clip_by_rect(g, x, y, x + 100, y + 100) for x in np.arange(x0, x1, 100) for y in np.arange(y0, y1, 100)]
        return [p for p in shapely.get_parts(cells) if p.geom_type == "Polygon"]

    whole, inner = [], []
    for f in sorted((OUT / "streets").glob("*.bin")):
        s, mid = unpack(f.read_bytes())[1], (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        if not len(s["a_n"]):
            continue
        xy, ends = s["a_xy"].reshape(-1, 2) / 40 + mid, np.r_[0, np.cumsum(s["a_n"].astype(int))]
        first = np.r_[0, np.cumsum(s["a_rings"].astype(int))]
        rings = [xy[a:b] for a, b in zip(ends, ends[1:])]
        g = shapely.union_all(shapely.make_valid(np.array([shapely.Polygon(rings[a], rings[a + 1:b]) for a, b in zip(first, first[1:])], object)))
        whole += squares(g)
        inner += squares(shapely.buffer(g, -EDGE, quad_segs=2))
    return np.array(whole, object), np.array(inner, object)


def below():
    """Ramps and tunnels as drawn by city/tunnels.py: lines, and which of them have a roof."""
    f = OUT.parent / "city" / "tunnels" / "roads.bin"
    if not f.exists():
        return np.array([], object), np.array([], bool)
    s = unpack(f.read_bytes())[1]
    n = s["l_n"].astype(int)
    line, roof = shapely.linestrings(s["l_xy"].reshape(-1, 2) / 10, indices=np.repeat(np.arange(len(n)), n)), s["l_cover"] > 0
    lies = roof | (np.maximum.reduceat(s["l_down"], np.cumsum(n) - n) > 0)      # the rest is ordinary street beside them
    return line[lies], roof[lies]


def drawn(edges):
    """Tunnels that the app can show. A car in any other would drive through the ground."""
    lines, _ = below()
    tree, out = STRtree(shapely.buffer(lines, 1.2, quad_segs=2)), []
    for e in edges:
        at = shapely.line_interpolate_point(e[0], np.linspace(0, 1, 12), normalized=True)
        out.append(not e[9] or len(np.unique(tree.query(at, predicate="intersects")[0])) > 10)
    return out


def ends_moved(d, a, b):
    """How far each point of a line moves when its ends move by `a` and `b`. `d` is the distance of each point from the start.

    A step to the side is spread over at least EASE times its length, so the road bends as a lane change does. A line too short for that moves as a whole."""
    long, out = max(d[-1], 1e-6), np.zeros((len(d), 2))
    p, q = (max(15, EASE * math.hypot(*v)) for v in (a, b))
    if p + q <= long:
        return a * np.clip(1 - d / p, 0, 1)[:, None] + b * np.clip(1 - (long - d) / q, 0, 1)[:, None]
    # Both ends reach into each other, so the shift goes over from one to the other
    if long > max(p, q) and min(np.hypot(*a), np.hypot(*b)) < .01:
        return a * np.clip(1 - d / p, 0, 1)[:, None] + b * np.clip(1 - (long - d) / q, 0, 1)[:, None]
    return out + a + (np.asarray(b) - a) * (d / long)[:, None]


def along(e, node):
    """An edge whose ends moved with their junctions, eased back to where it was."""
    c = np.asarray(shapely.segmentize(e[0], 4).coords)[:, :2]
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    return shapely.LineString(c + ends_moved(d, *(np.asarray(node.get(n, (0., 0.))) for n in e[1:3])))


def settle(edges, stats, walls):
    """Moves public roads that OpenStreetMap has beside the surveyed carriageway onto it.

    A shift is found for every few metres of road and for every junction, so roads that meet still meet."""
    whole, inner = asphalt()
    trees, ramps = (STRtree(whole), STRtree(inner)), STRtree(below()[0])
    pick = [i for i, e in enumerate(edges) if e[3] <= 5 and e[7] == 0 and e[6] & CAR and not e[6] & BRIDGE]
    fixed = {n for i, e in enumerate(edges) if e[7] or e[6] & BRIDGE for n in e[1:3]}

    def shifts(xy, left):
        """How far each point has to move. Points that are on the road stay."""
        p, move = shapely.points(xy), np.zeros((len(xy), 2))
        on = np.zeros(len(xy), bool)
        on[trees[0].query(p, predicate="intersects")[0]] = True
        on[ramps.query(p, predicate="dwithin", distance=1.5)[0]] = True
        off = np.flatnonzero(~on)
        q, k = trees[1].query(p[off], predicate="dwithin", distance=OFF + EDGE)
        ends = shapely.get_coordinates(shapely.get_point(shapely.shortest_line(p[off[q]], inner[k]), 1)) - xy[off[q]]
        # On a median both carriageways are near. Traffic keeps left, so its own one is to the left of a one-way line
        cost = np.hypot(*ends.T) + 4 * ((ends * left[off[q]]).sum(1) < 0)
        # Not through a building, where a road was mapped on the other side of it
        way = shapely.linestrings(np.stack([xy[off[q]], xy[off[q]] + ends], 1))
        clear = np.ones(len(q), bool)
        clear[walls[0].query(way, predicate="dwithin", distance=TIGHT)[0]] = False
        for j in np.lexsort((-cost, q)):
            if clear[j]:
                move[off[q[j]]] = ends[j]
        return move, off

    points, side, fast = [], [], []
    for i in pick:
        e = edges[i]
        c = np.asarray(shapely.segmentize(e[0], 4).coords)[:, :2]
        t = np.gradient(c, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        one = 0 if e[6] & FWD and e[6] & BACK else 1 if e[6] & FWD else -1
        points.append(c)
        side.append(np.column_stack([-t[:, 1], t[:, 0]]) * one)
        fast += [e[3] <= 1] * len(c)
    move, off = shifts(np.concatenate(points), np.concatenate(side))
    move[np.array(fast) & (np.hypot(*move.T) > FAST_OFF)] = 0
    stats["off_asphalt_points"], stats["moved_points"] = len(off), int((np.hypot(*move.T) > 0).sum())
    cuts = np.cumsum([len(c) for c in points])[:-1]
    moves, node = np.split(move, cuts), {}
    far = [np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))] for c in points]

    def eased(d, m):
        """Each point follows the neighbour that asks for most, less what the road can move sideways on the way there."""
        size = np.hypot(*m.T)
        pull = size - np.abs(d[:, None] - d) / EASE
        lead = pull.argmax(1)
        return m[lead] / np.maximum(size[lead], 1e-6)[:, None] * np.maximum(pull.max(1), 0)[:, None]

    # A shift close to a junction moves the junction too, and what lies behind it
    for _ in range(3):
        for i, d, m in zip(pick, far, moves):
            a, b = (node.get(n, (0., 0.)) for n in edges[i][1:3])
            if not m.any() and not any(a) and not any(b):
                continue
            w = m.copy()
            for k, v in ((0, a), (-1, b)):
                if np.hypot(*v) > np.hypot(*w[k]):
                    w[k] = v
            w = eased(d, w)
            for n, v in ((edges[i][1], w[0]), (edges[i][2], w[-1])):
                if n not in fixed and np.hypot(*v) > np.hypot(*node.get(n, (0, 0))) + .01:
                    node[n] = v
    done = 0
    for i, c, d, m in zip(pick, points, far, moves):
        e = edges[i]
        a, b = (np.asarray(node.get(n, (0., 0.))) for n in e[1:3])
        if not m.any() and not a.any() and not b.any():
            continue
        m = m.copy()
        m[0], m[-1] = a, b
        # Ease in and out over EASE times the shift instead of a step to the side
        m = eased(d, m)
        for _ in range(4):              # where one shift goes over into another
            m[1:-1] = (m[:-2] + 2 * m[1:-1] + m[2:]) / 4
        least = ends_moved(d, a, b)
        # No step right behind a junction that could not follow
        near = np.minimum(d, d[-1] - d) / (EASE / 2)
        m = least + (m - least) * np.minimum(1, near / np.maximum(np.hypot(*(m - least).T), 1e-6))[:, None]
        # As far as the buildings beside it allow
        for part in (1, .8, .6, .4, .2):
            line = shapely.LineString(c + least + (m - least) * part)
            if not len(walls[0].query(line, predicate="dwithin", distance=TIGHT)):
                break
            stats["held_back_by_wall"] += 1
        else:
            line = along(e, node)
        e[0] = line
        done += line.length
    # Whatever else ends at a junction that moved comes along
    chosen = set(pick)
    for i, e in enumerate(edges):
        if i in chosen or not (e[1] in node or e[2] in node):
            continue
        e[0] = along(e, node)
    stats["settled_km"] = round(done / 1000, 1)


def past_tips(edges, stats, walls, fresh):
    """Slip roads that OpenStreetMap joins to the main road before the kerbed tip between the two ends join it just past that tip instead.

    The main road is split there. Nothing else moves, so whatever else meets at the old place still does."""
    whole = shapely.make_valid(asphalt()[0])
    tree = STRtree(whole)
    ok = lambda e: e[3] <= 5 and e[7] == 0 and e[6] & CAR and not e[6] & BRIDGE and not e[9]
    at = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if ok(e):
            at[e[1]].append(i), at[e[2]].append(i)

    def off(line):
        """The parts of a line that are off the asphalt."""
        for k in tree.query(line, predicate="intersects"):
            line = shapely.difference(line, whole[k])
        return line

    def outward(e, n):
        """The line of an edge as seen from a junction, and whether traffic leaves the junction on it and arrives by it."""
        there = e[1] == n
        return (e[0] if there else shapely.reverse(e[0])), bool(e[6] & (FWD if there else BACK)), bool(e[6] & (BACK if there else FWD))

    def way(line, a, b):
        p, q = line.interpolate(a), line.interpolate(b)
        return math.atan2(q.x - p.x, q.y - p.y)
    apart = lambda a, b: abs((a - b + math.pi) % (2 * math.pi) - math.pi)
    cars = [i for i, e in enumerate(edges) if ok(e) and e[1] != e[2]]
    lines = np.array([edges[i][0] for i in cars], object)
    inside = np.zeros(len(cars), bool)
    inside[tree.query(lines, predicate="covered_by")[0]] = True
    for i in (c for c, x in zip(cars, inside) if not x):
        for n in (edges[i][1], edges[i][2]):
            e = edges[i]
            line, leaves, arrives = outward(e, n)
            near = shapely.ops.substring(line, 0, min(45, line.length * .7))
            gap = off(near)
            if gap.length < .6 or leaves and arrives:
                continue
            first, last = (f([near.project(shapely.Point(c)) for c in shapely.get_coordinates(gap)]) for f in (min, max))
            if first < .5:          # the junction itself is off the asphalt, which is another matter
                continue
            best = None
            for j in at[n]:
                m = edges[j]
                if j == i or n not in m[1:3] or m[1] == m[2]:
                    continue
                main, go, come = outward(m, n)
                # Straight on from the slip road, and in the same direction
                if not (come if leaves else go) or apart(way(main, 0, min(8, main.length)), way(line, min(8, line.length), 0)) > .9:
                    continue
                for d in range(6, int(min(70, main.length - 4)), 4):
                    for back in (1.5, 6, 12):
                        c = last + back
                        if c > line.length - 2:
                            break
                        p, q = main.interpolate(d), line.interpolate(c)
                        join = shapely.LineString([(p.x, p.y), (q.x, q.y)])
                        bend = apart(way(join, 0, join.length), way(line, c, min(line.length, c + 8))) + apart(way(join, join.length, 0), way(main, d, min(main.length, d + 6)))
                        if bend < 1.1 and off(join).length < .2 and not len(walls[0].query(join, predicate="dwithin", distance=TIGHT)) and (best is None or d + bend * 12 < best[0]):
                            best = d + bend * 12, j, d, c, p
                    if best and best[0] < d:
                        break
            if not best:
                stats["tips_left"] += 1
                continue
            _, j, d, c, p = best
            m, x = edges[j], next(fresh)
            main, *_ = outward(m, n)
            near, rest = shapely.ops.substring(main, 0, d), shapely.ops.substring(main, d, main.length)
            far = m[2] if m[1] == n else m[1]
            if m[1] == n:
                edges[j] = [near, n, x, *m[3:]]
                edges.append([rest, x, far, *m[3:]])
            else:
                edges[j] = [shapely.reverse(near), x, n, *m[3:]]
                edges.append([shapely.reverse(rest), far, x, *m[3:]])
            at[far].remove(j)
            at[far].append(len(edges) - 1)
            at[x] = [j, len(edges) - 1, i]
            at[n].remove(i)
            new = shapely.LineString([(p.x, p.y), *shapely.get_coordinates(shapely.ops.substring(line, c, line.length))])
            edges[i] = [new, x, e[2], *e[3:]] if e[1] == n else [shapely.reverse(new), e[1], x, *e[3:]]
            stats["joined_past_tip"] += 1


def split(e, most, fresh):
    """Cuts an edge into equal pieces no longer than `most` metres."""
    n = math.ceil(e[0].length / most)
    if n < 2:
        return [e]
    nodes = [e[1], *(next(fresh) for _ in range(n - 1)), e[2]]
    return [[shapely.ops.substring(e[0], k / n, (k + 1) / n, normalized=True), nodes[k], nodes[k + 1], *e[3:]] for k in range(n)]


def main():
    walls, slight, index = solids()
    tree = STRtree(walls)
    street = opened(walls)                      # what stands in the way of a public street
    every, solid = (tree, walls), (STRtree(street[~slight]), street[~slight])
    t = pq.read_table(RAW / "segment.parquet", columns=["subtype", "class", "subclass", "names", "connectors", "road_flags",
                                                        "level_rules", "access_restrictions", "speed_limits", "geometry"])
    zone = shapely.union_all([shapely.Polygon(np.reshape(a["outline"], (-1, 2))).buffer(120) for a in index["areas"]])
    deep = zone.buffer(1500)                    # tunnels under the sea, such as the Marina Coastal Expressway
    shapely.prepare(zone), shapely.prepare(deep)
    geoms = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    geoms = shapely.transform(geoms, lambda c: np.column_stack(TO_SG.transform(c[:, 0], c[:, 1])) - [ORIGIN_E, ORIGIN_N])
    ids, edges, same, stats = {}, [], [], collections.Counter()
    fresh = iter(range(10 ** 7, 10 ** 9))
    for r, g in zip(t.drop(["geometry"]).to_pylist(), geoms):
        if r["subtype"] != "road" or r["class"] not in CLASSES or not (deep if tunnelled(r) else zone).contains(g):
            continue
        cls, width, typical, car_ok, bike_ok = CLASSES[r["class"]]
        cuts = sorted({0., 1.} | {c["at"] for c in r["connectors"]}
                      | {e for k in ("road_flags", "level_rules", "access_restrictions", "speed_limits") for x in r[k] or [] for e in x["between"] or []})
        at = {c["at"]: c["connector_id"] for c in r["connectors"]}
        node = [ids.setdefault(at[c], len(ids)) if c in at else next(fresh) for c in cuts]
        for a, b, n0, n1 in zip(cuts, cuts[1:], node, node[1:]):
            if (b - a) * g.length < .05:
                same.append((n0, n1))
                continue
            flags = {v for f in r["road_flags"] or [] if covers(f, a, b) for v in f["values"]}
            if flags & {"is_under_construction", "is_abandoned", "is_indoor"} or ("is_tunnel" in flags and cls > 5):
                stats["closed_m"] += (b - a) * g.length
                continue
            car, fwd, back, bike = access(r["access_restrictions"], a, b)
            car, bike = car and car_ok, bike and bike_ok
            if not car and not bike:
                continue
            limit, guess = typical, True
            for s in r["speed_limits"] or []:
                if s["max_speed"] and not s["when"] and covers(s, a, b):
                    limit, guess = s["max_speed"]["value"], False
            level = next((x["value"] for x in r["level_rules"] or [] if covers(x, a, b)), 0)
            line = shapely.ops.substring(g, a, b, normalized=True) if (a, b) != (0., 1.) else g
            under = "is_tunnel" in flags and level < 0
            parts, cut = ([(line, n0, n1)], False) if under else pieces(line, n0, n1, *(every if cls > 5 else solid), CAR_FITS if car and cls > 5 else TIGHT)
            stats["cut_by_building_" + ("main" if cls < 5 else "minor")] += cut
            if cut and cls < 5:
                stats["cut_main_m"] += line.length - sum(p[0].length for p in parts)
            f = car * CAR | bike * BIKE | fwd * FWD | back * BACK | ("is_bridge" in flags) * BRIDGE | (r["subclass"] == "link") * LINK | guess * GUESS | (r["class"] == "cycleway") * CYCLE
            name = (r["names"] or {}).get("primary") or ""
            for p, s, e in parts:
                edges.append([p, next(fresh) if s is None else s, next(fresh) if e is None else e, cls, width_seen(name, p, width), limit, f, level, name, "is_tunnel" in flags])

    # Connectors a few centimetres apart are one place
    alias = {}
    for a, b in same:
        alias[b] = alias.get(a, a)
    for e in edges:
        e[1], e[2] = alias.get(e[1], e[1]), alias.get(e[2], e[2])

    shown = drawn(edges)
    stats["tunnel_not_drawn_km"] = sum(e[0].length for e, x in zip(edges, shown) if not x) / 1000
    edges = [e for e, x in zip(edges, shown) if x]
    settle(edges, stats, solid)
    past_tips(edges, stats, solid, fresh)
    stats["tunnel_km"] = sum(e[0].length for e in edges if e[9]) / 1000

    # Width clear of walls, measured in short pieces so that one tight spot does not narrow a whole road
    lines = np.array([e[0] for e in edges], object)
    beside = np.zeros(len(edges), bool)
    beside[tree.query(lines, predicate="dwithin", distance=9)[0]] = True
    edges = [q for e, b in zip(edges, beside) for q in (split(e, 40, fresh) if b else [e])]
    lines = np.array([e[0] for e in edges], object)
    q, w = tree.query(lines, predicate="dwithin", distance=9)
    public = np.array([e[3] <= 5 for e in edges])
    under = np.array([e[9] and e[7] < 0 for e in edges])
    far = np.where(public[q], shapely.distance(lines[q], street[w]), shapely.distance(lines[q], walls[w]))
    far = np.where(np.isnan(far), 99., far)         # nothing is left of a wall that stood only in an opening
    count = ~(under[q] | public[q] & slight[w] & (far < 1.2))
    gap = np.full(len(edges), 99.)
    np.minimum.at(gap, q[count], far[count])
    for e, d in zip(edges, gap):
        e[4] = max(min(e[4] / 2, d - .3), 0)
    # A small road that came along with a junction may have been pulled against a wall
    stats["pulled_into_wall"] = int(sum(d < .3 and not p for d, p in zip(gap, public)))
    edges = [e for e, d, p in zip(edges, gap, public) if d >= .3 or p]

    # Drop scraps that connect to nothing, separately for cars and bicycles
    for bit, label in ((CAR, "car"), (BIKE, "bicycle")):
        group = Groups()
        size = collections.Counter()
        for e in edges:
            if e[6] & bit:
                group.join(e[1], e[2])
        for e in edges:
            if e[6] & bit:
                size[group.find(e[1])] += e[0].length
        for e in edges:
            if e[6] & bit and size[group.find(e[1])] < MIN_ISLAND:
                e[6] &= ~bit
        stats[f"{label}_km"] = round(sum(e[0].length for e in edges if e[6] & bit) / 1000)
        stats[f"{label}_largest_share"] = round(max(size.values()) / sum(size.values()), 3)
    edges = [e for e in edges if e[6] & (CAR | BIKE)]

    # Long stretches are split, so an edge is never far from the tile that holds it
    short = [q for e in edges for q in split(e, 700, fresh)]
    number = {}
    tiles = collections.defaultdict(list)
    for e in short:
        e[1], e[2] = (number.setdefault(n, len(number)) for n in e[1:3])
        c = e[0].interpolate(.5, normalized=True)
        tiles[math.floor(c.x / TILE_M), math.floor(c.y / TILE_M)].append(e)

    shutil.rmtree(NAV, ignore_errors=True)
    NAV.mkdir(parents=True)
    names = {"": 0}
    for (tx, ty), es in sorted(tiles.items()):
        o = np.array([(tx + .5) * TILE_M, (ty + .5) * TILE_M])
        xy = [np.rint((np.asarray(e[0].simplify(.25).coords)[:, :2] - o) * 10).astype(int) for e in es]
        assert max(np.abs(c).max() for c in xy) < 32767
        (NAV / f"{tx}_{ty}.bin").write_bytes(pack({
            "e_xy": ("i2", np.concatenate(xy).ravel()), "e_n": ("u2", [len(c) for c in xy]),
            "e_a": ("u4", [e[1] for e in es]), "e_b": ("u4", [e[2] for e in es]), "e_cls": ("u1", [e[3] for e in es]),
            "e_half": ("u1", [round(e[4] * 10) for e in es]), "e_limit": ("u1", [e[5] for e in es]), "e_flags": ("u1", [e[6] for e in es]),
            "e_level": ("u1", [e[7] + 5 for e in es]), "e_name": ("u2", [names.setdefault(e[8], len(names)) for e in es])}))
    (NAV / "index.json").write_text(json.dumps(dict(tiles=[f"{a}_{b}" for a, b in sorted(tiles)], names=list(names)), separators=(",", ":"), ensure_ascii=False))
    stats.update(edges=len(short), nodes=len(number), tiles=len(tiles), limits_mapped=sum(not e[6] & GUESS for e in short),
                 mb=round(sum(f.stat().st_size for f in NAV.iterdir()) / 1e6, 2))
    print(json.dumps({k: round(v, 3) if isinstance(v, float) else v for k, v in stats.items()}, indent=1))


if __name__ == "__main__":
    main()
