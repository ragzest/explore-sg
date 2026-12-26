"""MRT and LRT track above ground: viaducts, embankments, tunnel ramps, piers, and the paths trains run on.

Usage, after decks.py: python pipeline/city/rail.py
Method, sources and gaps are in docs/city/rail.md.
"""
import collections
import heapq
import json
import re

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.ops import substring
from shapely.strtree import STRtree

from common import OUT_LAND, data_gov, open_data, publish, scene
from config import OUT, OVERTURE_RELEASE, RAW
from container import unpack
from decks import Ground, raised
from placement import BRIDGE, network
from roads import pieces, project, ranges

URA = "d_e8bf3cff62f97300817d1fdcce382584"      # Master Plan rail lines, with URA's note of what is above ground
STEP = 10
RAIL_UP = {"subway": 9.5, "monorail": 8.5}     # rail above the ground on a plain viaduct, metres
STATION_UP = {"subway": 11.5, "monorail": 10.5}
GRADE = {"subway": .032, "monorail": .055}
CLEAR_ROAD = 7.2                               # from a road surface to the rail above it, slab included
CLEAR_TRAIN = 6.4                              # from the rail to the surface of a road or track above it
PORTAL = {"subway": -5.5, "monorail": .35}     # rail where the roof of a tunnel begins. The short ones on Sentosa and at Changi are at street level
HALF = {"subway": 2.9, "monorail": 2.3}        # track centre to the open edge of the deck
TOGETHER = 9.5                                 # tracks closer than this share one deck

# Services that run above ground, as station codes in order. The rest are in tunnels from end to end
SERVICES = [
    ("NS", 1, 300, [f"NS{i}" for i in range(1, 29)]),
    ("EW", 2, 300, [f"EW{i}" for i in range(1, 34)]),
    ("CG", 2, 540, ["EW4", "CG1", "CG2"]),
    ("BP", 7, 360, [f"BP{i}" for i in [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 6, 5, 4, 3, 2, 1]]),
    ("SE", 7, 360, ["STC", *[f"SE{i}" for i in range(1, 6)], "STC"]),
    ("SW", 7, 360, ["STC", *[f"SW{i}" for i in range(1, 9)], "STC"]),
    ("PE", 7, 360, ["PTC", *[f"PE{i}" for i in range(1, 8)], "PTC"]),
    ("PW", 7, 360, ["PTC", *[f"PW{i}" for i in range(1, 8)], "PTC"]),
    ("S", 8, 400, ["S1", "S2", "S3", "S4"]),
]

# Noise barriers beside elevated MRT track. LTA's releases of 2018 and 2019 name these stations and two stretches in full,
# but give no positions, so the 450 m to either side of a named station are an estimate
QUIET, QUIET_FAR, QUIET_GAP = ["NS1", "NS5", "NS10", "NS11", "NS16", "NS17", "EW7", "EW26", "EW28"], 450, 140
QUIET_CLOSE = ["NS3", "NS8", "NS14", "EW19", "EW23"]      # the barrier runs past the platforms, as photos show
QUIET_WHOLE = [("NS15", "NS16"), ("EW26", "EW27")]


def quiet(xy, at):
    """Which points of a track have a noise barrier beside them. None do at the platforms."""
    p, stops = shapely.points(xy), shapely.points(np.array([v[1] for c, v in at.items() if c[:2] in ("NS", "EW", "CG") and c not in QUIET_CLOSE]))
    near = [shapely.Point(at[c][1]).buffer(QUIET_FAR) for c in QUIET + QUIET_CLOSE] + [shapely.LineString([at[a][1], at[b][1]]).buffer(260) for a, b in QUIET_WHOLE]
    return shapely.intersects(shapely.union_all(near), p) & (shapely.distance(shapely.union_all(stops), p) > QUIET_GAP)


def tangents(xy):
    t = np.gradient(xy, axis=0)
    return t / np.maximum(np.hypot(*t.T), 1e-6)[:, None]


def land():
    _, s = unpack(OUT_LAND.read_bytes())
    xy, n, out, c, r = s["a_xy"].reshape(-1, 2), s["a_n"].astype(int), [], 0, 0
    for kind, rings in zip(s["a_kind"], s["a_rings"].astype(int)):
        if kind == 0:
            out.append(shapely.Polygon(xy[c:c + n[r]]))
        c += n[r:r + rings].sum()
        r += rings
    return shapely.union_all(shapely.make_valid(out))


def tracks():
    """Every open track, cut where it enters a tunnel, a bridge or a roof.

    Overture joins OpenStreetMap ways and notes which part of the joined line is a bridge or a tunnel. One North South
    Line piece is 13 km long and only its first 56 m are a bridge, so the parts must never be read as a whole.
    """
    t = pq.read_table(RAW / "segment.parquet", columns=["subtype", "class", "names", "rail_flags", "level_rules", "geometry"])
    t = t.filter([v == "rail" for v in t["subtype"].to_pylist()])
    zone, out = land().buffer(300), []
    shapely.prepare(zone)
    for r, g in zip(t.drop(["geometry"]).to_pylist(), project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))):
        if r["class"] not in ("subway", "monorail") or not zone.intersects(g) or g.length < .5:
            continue
        flags = [(a, b, set(f["values"])) for a, b, f in ranges(r["rail_flags"])]
        levels = [(a, b, f["value"]) for a, b, f in ranges(r["level_rules"])]
        cuts = sorted({0, 1, *(v for a, b, _ in flags + levels for v in (a, b))})
        for a, b in zip(cuts[:-1], cuts[1:]):
            m, part = (a + b) / 2, substring(g, a, b, normalized=True)
            on = set().union(*[v for s, e, v in flags if s <= m <= e] or [set()])
            if part.length < .05 or on & {"is_under_construction", "is_abandoned", "is_disused"}:
                continue
            state = next((s for s in ("tunnel", "bridge", "covered") if f"is_{s}" in on), "ground")
            level = next((v for s, e, v in levels if s <= m <= e), {"bridge": 1, "tunnel": -1}.get(state, 0))
            if state == "tunnel" and level >= 0:
                state = "bridge" if level else "covered"      # through a building, not under the ground
            out.append(dict(kind=r["class"], state=state, level=level, geom=part, name=(r["names"] or {}).get("primary") or ""))
    return out


class Net:
    """The track as points 10 m apart, joined where the tracks join."""

    def __init__(self, ps):
        self.ps, runs = ps, [shapely.get_coordinates(shapely.segmentize(p["geom"], STEP)) for p in ps]
        every = np.concatenate(runs)
        key = np.rint(every * 5).astype(np.int64)
        _, first, node = np.unique(key[:, 0] * 10_000_000 + key[:, 1], return_index=True, return_inverse=True)
        self.xy, self.graph, self.chains, at = every[first], collections.defaultdict(list), [], 0
        n = len(self.xy)
        self.state, self.level, self.kind = np.full(n, "", object), np.full(n, -99), np.full(n, "", object)
        order = ["", "tunnel", "covered", "ground", "bridge"]
        self.dir = np.zeros((n, 2))
        for p, xy in zip(ps, runs):
            c = node[at:at + len(xy)]
            at += len(xy)
            c = c[np.r_[True, c[1:] != c[:-1]]]
            self.chains.append(c)
            for a, b in zip(c[:-1].tolist(), c[1:].tolist()):
                w = float(np.hypot(*(self.xy[a] - self.xy[b])))
                self.graph[a].append((b, w))
                self.graph[b].append((a, w))
            if len(c) > 1:
                self.dir[c] = tangents(self.xy[c])
            for i in c:
                if order.index(p["state"]) > order.index(self.state[i]):
                    self.state[i] = p["state"]
            self.level[c] = np.maximum(self.level[c], p["level"])
            self.kind[c] = p["kind"]
        self.grade = np.array([GRADE[k] for k in self.kind])
        self.tree = STRtree(shapely.points(self.xy))
        # The nearest point of each parallel track beside a point
        a, b = self.tree.query(shapely.points(self.xy), predicate="dwithin", distance=TOGETHER + 5)
        d = self.xy[b] - self.xy[a]
        along, across = (d * self.dir[a]).sum(1), self.dir[a][:, 0] * d[:, 1] - self.dir[a][:, 1] * d[:, 0]
        ok = (np.abs(along) < STEP * .75) & (np.abs(across) > 2.4) & (np.abs(across) < TOGETHER) & (np.abs((self.dir[a] * self.dir[b]).sum(1)) > .93)
        self.beside = (a[ok], b[ok], across[ok])

    def spread(self, z, sign=1):
        """Carries each height outwards at the steepest grade. sign 1 for heights to reach, -1 for heights to stay under."""
        heap = [(-sign * v, n) for n, v in z.items()]
        heapq.heapify(heap)
        while heap:
            v, n = heapq.heappop(heap)
            v = -sign * v
            if v != z[n]:
                continue
            for m, w in self.links[n]:
                q = v - sign * w * self.grade[n]
                if m not in z or sign * q > sign * z[m] + .01:
                    z[m] = q
                    heapq.heappush(heap, (-sign * q, m))
        return z


def heights(net, stops):
    """Rail height above the ground at every point. Nobody publishes it, so it is worked out from what has to be cleared."""
    ground, xy, n = Ground().at(net.xy), net.xy, len(net.xy)
    up = net.state == "bridge"
    a, b, off = net.beside
    net.links = {i: list(net.graph[i]) for i in range(n)}
    for i, j in zip(a.tolist(), b.tolist()):    # tracks side by side stay level with each other
        if net.state[i] == net.state[j]:
            net.links[i].append((j, 1.0))
    # Metres to the nearest end of the viaduct
    foot = {i: 0.0 for i in np.flatnonzero(up) if any(not up[m] for m, _ in net.graph[i])}
    heap = [(0.0, i) for i in foot]
    while heap:
        d, i = heapq.heappop(heap)
        if d > foot[i]:
            continue
        for m, w in net.graph[i]:
            if up[m] and d + w < foot.get(m, 1e9):
                foot[m] = d + w
                heapq.heappush(heap, (d + w, m))
    station = np.zeros(n, bool)
    for p, half in stops:
        station[[i for i in net.tree.query(p, predicate="dwithin", distance=half)]] = True
    want = np.array([(STATION_UP if s else RAIL_UP)[k] for s, k in zip(station, net.kind)])
    need, cap = {}, {}
    for i in np.flatnonzero(up).tolist():
        need[i] = ground[i] + min(want[i], .5 + net.grade[i] * foot.get(i, 1e4))
    for i in np.flatnonzero(net.state == "tunnel").tolist():
        cap[i] = ground[i] + PORTAL[net.kind[i]]
    for i in np.flatnonzero((net.state == "ground") | (net.state == "covered")).tolist():
        need[i] = max(need.get(i, -1e9), ground[i] - 8)
    # Roads above and below
    decks = {}
    for p, dxy, lift in raised():
        decks.setdefault(id(p), []).append((dxy, lift))
    roads = [p for p in pieces() if not p["tunnel"] and p["cls"] <= 6]
    rtree = STRtree(np.array([p["geom"] for p in roads], object))
    crossings = 0
    for p, c in zip(net.ps, net.chains):
        if p["state"] not in ("bridge", "ground") or len(c) < 2:
            continue
        line = shapely.LineString(xy[c])
        for k in rtree.query(line, predicate="intersects"):
            r = roads[k]
            for q in shapely.get_coordinates(shapely.intersection(line, r["geom"])):
                i = int(c[np.hypot(*(xy[c] - q).T).argmin()])
                road = max((float(v[np.hypot(*(d - q).T).argmin()]) for d, v in decks.get(id(r), []) if np.hypot(*(d - q).T).min() < 8), default=0)
                crossings += 1
                if p["state"] == "bridge" and (r["level"] < p["level"] or not r["bridge"]):
                    need[i] = max(need[i], ground[i] + road + CLEAR_ROAD)
                elif r["level"] > p["level"] and road > 3:
                    cap[i] = min(cap.get(i, 1e9), ground[i] + max(.35, road - CLEAR_TRAIN))
    # Tracks that cross each other
    lines = [(p, c, shapely.LineString(xy[c])) for p, c in zip(net.ps, net.chains) if p["state"] == "bridge" and len(c) > 1]
    lines.sort(key=lambda v: v[0]["level"])
    tree = STRtree([v[2] for v in lines])
    for p, c, line in lines:
        for k in tree.query(line, predicate="crosses"):
            o, oc, other = lines[k]
            if o["level"] < p["level"]:
                for q in shapely.get_coordinates(shapely.intersection(line, other)):
                    i, j = int(c[np.hypot(*(xy[c] - q).T).argmin()]), int(oc[np.hypot(*(xy[oc] - q).T).argmin()])
                    need[i] = max(need[i], need[j] + CLEAR_TRAIN + 1)
    z, top = net.spread(dict(need)), net.spread(dict(cap), -1)
    # Platforms are level: high enough for all that they have to clear, and the track to either side climbs to meet them
    held = np.zeros(n, bool)
    for p, half in stops:
        i = net.tree.query(p, predicate="dwithin", distance=half)
        i = i[up[i]] if len(i) else i
        for lv in np.unique(net.level[i]) if len(i) else []:
            j = i[net.level[i] == lv].tolist()
            v = min(max(z[k] for k in j), min(top.get(k, 1e9) for k in j))
            held[j] = True
            for k in j:
                need[k] = cap[k] = v
    z, top = net.spread(dict(need)), net.spread(dict(cap), -1)
    top = np.array([top.get(i, 1e9) for i in range(n)])
    out = np.minimum(np.array([z.get(i, ground[i] - 8) for i in range(n)]), top)
    # Plain track lies on the ground unless it is climbing to a bridge or going down to a tunnel
    out = np.where((net.state == "ground") | (net.state == "covered"), np.minimum(np.maximum(out, ground + .35), top), out)
    f, t = np.array([(i, m) for i in range(n) for m, _ in net.links[i]]).T
    count = np.maximum(np.bincount(f, minlength=n), 1)
    for _ in range(14):
        out = np.where(held, out, (out + np.bincount(f, weights=out[t], minlength=n) / count) / 2)
    net.report = dict(crossings=crossings, highest=round(float((out - ground)[up].max()), 1))
    return out - ground


def drawn(net, lift):
    """Stretches of track to draw: points, height, and how far the deck reaches on each side."""
    n = len(net.xy)
    a, b, off = net.beside
    near = {1: np.full(n, np.inf), -1: np.full(n, np.inf)}
    level = np.abs(lift[a] - lift[b]) < 2
    same = level & (net.state[b] != "tunnel") & ~((net.state[b] == "covered") & (net.kind[b] == "subway"))
    for side in (1, -1):
        k = same & (np.sign(off) == side)
        np.minimum.at(near[side], a[k], np.abs(off[k]))
    out = []
    for p, c in zip(net.ps, net.chains):
        if p["state"] == "tunnel" or (p["state"] == "covered" and p["kind"] == "subway") or len(c) < 2:
            continue
        xy, h = net.xy[c], HALF[p["kind"]]
        t = tangents(xy)
        turn = np.sign((t * net.dir[c]).sum(1))
        l = np.where(turn > 0, near[1][c], near[-1][c])
        r = np.where(turn > 0, near[-1][c], near[1][c])
        open_l, open_r = ~np.isfinite(l), ~np.isfinite(r)
        out.append(dict(p=p, c=c, xy=xy, lift=lift[c], left=np.where(open_l, h, l / 2), right=np.where(open_r, h, r / 2),
                        flag=open_l * 1 + open_r * 2 + (p["state"] == "bridge") * 4 + (p["kind"] == "monorail") * 8 + (p["kind"] == "monorail" and xy[0][1] < -10000) * 16, gap=(l, r)))
    return out


def piers(runs, net):
    """Where the viaducts can stand: about 32 m apart, clear of the roads and tracks below."""
    low = [p for p in pieces() if p["cls"] <= 6 and not p["tunnel"] and not p["bridge"] and p["level"] <= 0]
    solid = [p["geom"].buffer(p["width"] / 2 + 1.2, cap_style="flat") for p in low] + [p["geom"].buffer(3.4) for p in net.ps if p["state"] == "ground"]
    lines, flags, _, level, half = network()
    ground = ((flags & 3) == 2) & ((flags & BRIDGE) == 0) & (level == 0)
    trodden = STRtree(shapely.buffer(lines[ground], np.minimum(half[ground], 1.5) + 1.2, cap_style="flat"))
    tree, out, grid = STRtree(solid), [], collections.defaultdict(list)
    close = lambda q, d: any(np.hypot(*(q - o)) < d for i in range(-1, 2) for j in range(-1, 2) for o in grid[int(q[0] // 40) + i, int(q[1] // 40) + j])
    for r in sorted([r for r in runs if r["p"]["state"] == "bridge"], key=lambda r: -r["p"]["geom"].length):
        t, d = tangents(r["xy"]), np.r_[0, np.cumsum(np.hypot(*np.diff(r["xy"], axis=0).T))]
        if d[-1] < 14:
            continue
        s = np.arange(0, d[-1], 2.0)
        at = lambda v: np.interp(s, d, v)
        l, rr = (np.where(np.isfinite(g), g, 0) for g in r["gap"])
        take = np.where(rr > 0, -rr / 2, l / 2)     # stand midway between two tracks
        take = np.where((l > 0) & (rr > 0), 0, take)
        tx, ty = at(t[:, 0]), at(t[:, 1])
        off = at(take)
        q = np.column_stack([at(r["xy"][:, 0]) - ty * off, at(r["xy"][:, 1]) + tx * off])
        lift, wide = at(r["lift"]), at(r["left"] + r["right"] + np.where(l > 0, l / 2, 0) + np.where(rr > 0, rr / 2, 0))
        bad = np.zeros(len(s), bool)
        bad[tree.query(shapely.points(q), predicate="intersects")[0]] = True
        bad |= lift < 3.2
        # Better beside a path as well. Where one runs along under the viaduct there may be no such place
        path = np.zeros(len(s), bool)
        path[trodden.query(shapely.points(q), predicate="intersects")[0]] = True
        last = -18.0
        while last < s[-1]:
            k = np.flatnonzero((s >= last + 22) & (s <= last + 60) & ~bad)
            k = k[~path[k]] if len(k) and not path[k].all() else k
            if not len(k):
                last += 40
                continue
            i = k[np.abs(s[k] - last - 32).argmin()]
            last = s[i]
            if close(q[i], 17):
                continue
            grid[int(q[i][0] // 40), int(q[i][1] // 40)].append(q[i])
            out.append((*q[i], np.arctan2(tx[i], ty[i]) % (2 * np.pi), lift[i], wide[i], r["p"]["kind"] == "monorail"))
    return np.array(out)


def codes():
    """Station codes to scene positions, from the list that lines.py writes."""
    out = {c: (s["name"], np.array([s["x"], s["y"]], float)) for s in json.loads((OUT / "stations.json").read_text()) for c in s["codes"]}
    # The LRT halves of these stations stand apart from the MRT halves
    for c, p in (("BP1", (-9881., 2744.)), ("BP6", (-7815., 1989.))):
        out[c] = out[c][0], np.array(p)
    return out


def platforms():
    """Middle and half length of every mapped platform."""
    t = pq.read_table(RAW / "infrastructure.parquet", columns=["class", "geometry"])
    t = t.filter([v == "platform" for v in t["class"].to_pylist()])
    g = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    return [p for p in g if p.length > 25]


def middles(net, at, plats):
    """Moves each station's position to the middle of its platforms, where they are mapped."""
    tree, out = STRtree(plats), {}
    for code, (name, p) in at.items():
        rail = "subway" if code[:2] in ("NS", "EW", "CG") else "monorail"
        for reach in (90, 250):      # Woodlands is mapped at its newer, underground half
            near = [plats[i] for i in tree.query(shapely.Point(p), predicate="dwithin", distance=reach)]
            # Interchanges also have platforms of other lines, below or beside these
            near = [g for g in near if any(net.kind[i] == rail and net.state[i] != "tunnel" for i in net.tree.query(g, predicate="dwithin", distance=5))]
            if near:
                break
        i = net.tree.nearest(shapely.Point(p))
        t = net.dir[i]
        if near:
            p = p if reach == 90 else np.mean([np.array(g.centroid.coords[0]) for g in near], axis=0)
            m = np.mean([np.array(g.centroid.coords[0]) for g in near], axis=0)
            p = p + t * ((m - p) @ t)
        out[code] = (name, p)
    return out


def route(net, at, stops, single):
    """The track a train follows through the stops, keeping to the left as trains in Singapore do. A train cannot reverse on the way."""
    a, b, off = net.beside
    left, right = np.zeros(len(net.xy), bool), np.zeros(len(net.xy), bool)
    left[a[off > 0]] = True
    right[a[off < 0]] = True
    kind = "subway" if stops[0][:2] in ("NS", "EW", "CG") else "monorail"
    xy, graph = net.xy, net.graph

    def cost(i, j, w):
        d = xy[j] - xy[i]
        ahead = d @ net.dir[j] > 0
        wrong = (left[j] and not right[j]) if ahead else (right[j] and not left[j])
        return w * (4 if wrong and not single else 1)

    def gate(code):
        p, out = at[code][1], {}
        for i in net.tree.query(shapely.Point(p), predicate="dwithin", distance=110):
            if net.kind[i] == kind:
                d = xy[i] - p
                along, across = abs(d @ net.dir[i]), abs(d[0] * net.dir[i][1] - d[1] * net.dir[i][0])
                if along < 9:
                    out[int(i)] = across
        return out

    start = gate(stops[0])
    layer = {(i, j): (c + cost(i, j, w), None) for i, c in start.items() for j, w in graph[i]}
    trail = []
    for a_, b_ in zip(stops, stops[1:]):
        goal, dist, prev, done = gate(b_), {s: v[0] for s, v in layer.items()}, {}, {}
        heap = [(d, s) for s, d in dist.items()]
        heapq.heapify(heap)
        reach, best = np.hypot(*(at[a_][1] - at[b_][1])) * 3 + 2500, None
        while heap:
            d, s = heapq.heappop(heap)
            if d > dist[s]:
                continue
            if best is not None and d > best + 400:
                break
            if s[1] in goal and s not in done and (s in prev or s not in layer):
                done[s] = d + goal[s[1]]
                best = d if best is None else best
            i, j = s
            u = xy[j] - xy[i]
            ul = np.hypot(*u)
            for m, w in graph[j]:
                v = xy[m] - xy[j]
                if u @ v < (.8 if min(ul, w) > 2 else -.2) * ul * w:      # the angle of a very short piece means little
                    continue
                q = d + cost(j, m, w)
                if q < dist.get((j, m), 1e18):
                    dist[j, m], prev[j, m] = q, s
                    heapq.heappush(heap, (q, (j, m)))
        if not done:
            raise RuntimeError(f"no track from {a_} to {b_}")
        trail.append((prev, set(layer)))
        layer = {s: (d, None) for s, d in done.items()}
    s = min(layer, key=lambda k: layer[k][0])
    path, marks = [s[1]], []
    for prev, firsts in reversed(trail):
        marks.append(len(path) - 1)
        while s in prev:
            s = prev[s]
            path.append(s[1])
    marks.append(len(path) - 1)
    path.append(s[0])
    n = len(path)
    return path[::-1], sorted(n - 1 - m for m in marks)


def validate(net):
    """Compares what is above ground here with the Master Plan of URA."""
    path, _ = data_gov(URA, "ura_rail_line.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["geometry"]["type"] == "LineString"]
    group = collections.defaultdict(list)
    for f in rows:
        d = str(f["properties"])
        c = np.array(f["geometry"]["coordinates"])
        xy = scene(c[:, 0], c[:, 1])     # in single straights, which are much quicker to search
        group["up" if "ABOVEGROUND" in d else "down"] += list(shapely.linestrings(np.stack([xy[:-1], xy[1:]], axis=1)))
    trees = {k: STRtree(v) for k, v in group.items()}
    points = shapely.points(net.xy)
    d = {k: trees[k].query_nearest(points, return_distance=True, all_matches=False)[1] for k in trees}
    main = np.minimum(d["up"], d["down"]) < 25
    mine, theirs = net.state == "bridge", d["up"] < d["down"]
    sure = main & (np.abs(d["up"] - d["down"]) > 40) & (mine | (net.state == "tunnel"))
    return round(float((mine == theirs)[sure].mean()), 4), int(sure.sum())


def main():
    net, at = Net(tracks()), codes()
    for _, _, _, order in SERVICES:
        gone = [c for c in order if c not in at]
        if gone:
            print("not in the map, passed over:", gone)      # numbers kept for stations that are not built, such as NS6
            order[:] = [c for c in order if c in at]
    at = middles(net, at, platforms())
    used = {c for s in SERVICES for c in s[3]}
    stops = [(shapely.Point(at[c][1]), 75 if c[:2] in ("NS", "EW", "CG") else 26) for c in sorted(used)]
    lift = heights(net, stops)
    runs = drawn(net, lift)
    posts = piers(runs, net)
    agree, tested = validate(net)
    print(f"above or below ground agrees with URA at {agree:.1%} of {tested} points", net.report)

    s = collections.defaultdict(list)
    for name, line, headway, order in SERVICES:
        for way in (order, order[::-1]):
            if way is not order and name == "S":
                continue
            path, marks = route(net, at, way, name == "S")
            xy = net.xy[path]
            keep = np.ones(len(path), bool)
            deep = lift[path] < -9
            keep[1:-1] = ~(deep[1:-1] & deep[:-2] & deep[2:] & (np.arange(1, len(path) - 1) % 4 > 0))
            keep[marks] = True
            place = np.cumsum(keep) - 1
            xy = xy[keep]
            s["s_xy"].append(np.rint(xy * 10).astype(int))
            s["s_lift"].append(np.rint(lift[path][keep] * 100))
            s["s_n"].append([len(xy)])
            s["s_line"].append([line])
            s["s_gap"].append([headway])
            s["s_stop"].append(place[marks])
            s["s_stops"].append([len(marks)])
            print(f"  {name} {way[0]} to {way[-1]}: {np.hypot(*np.diff(xy, axis=0).T).sum() / 1000:.1f} km, {len(marks)} stops")
    routes = {k: np.concatenate([np.asarray(v).ravel() for v in vs]) for k, vs in s.items()}

    for r in runs:
        if r["p"]["kind"] == "subway" and r["p"]["state"] == "bridge":
            r["flag"] = r["flag"] + 32 * quiet(r["xy"], at)
    track = {
        "k_n": ("u2", [len(r["c"]) for r in runs]),
        "k_xy": ("i4", np.concatenate([np.rint(r["xy"] * 10).astype(int).ravel() for r in runs])),
        "k_lift": ("i2", np.concatenate([np.rint(r["lift"] * 100) for r in runs])),
        "k_left": ("u1", np.concatenate([np.rint(r["left"] * 20) for r in runs])),
        "k_right": ("u1", np.concatenate([np.rint(r["right"] * 20) for r in runs])),
        "k_flag": ("u1", np.concatenate([r["flag"] for r in runs])),
    }
    above = sum(r["p"]["geom"].length for r in runs if r["p"]["state"] == "bridge") / 1000
    print(f"{above:.0f} km of track on viaducts, {len(posts)} piers")
    _, date = data_gov(URA, "ura_rail_line.geojson")
    publish(
        "rail", "Viaducts and trains", posts[:, :2], heading=posts[:, 2], kind=posts[:, 5].astype(int),
        # The piers once more in one file, because they show from much farther away than single tiles are loaded
        extra={"track.bin": track | {"q_xy": ("i4", np.rint(posts[:, :2] * 10).ravel()), "q_dir": ("u1", np.rint(posts[:, 2] / (2 * np.pi) * 256) % 256),
                                     "q_lift": ("u2", np.rint(posts[:, 3] * 100)), "q_wide": ("u1", np.rint(posts[:, 4] * 10)), "q_light": ("u1", posts[:, 5])}, "routes.bin": {
            "s_xy": ("i4", routes["s_xy"]), "s_lift": ("i2", routes["s_lift"]), "s_n": ("u2", routes["s_n"]), "s_line": ("u1", routes["s_line"]),
            "s_gap": ("u2", routes["s_gap"]), "s_stop": ("u2", routes["s_stop"]), "s_stops": ("u1", routes["s_stops"])}},
        takes=["viaducts", "trains"], stands="any",      # the Sentosa line crosses the harbour
        sources=[dict(name=f"Overture Maps {OVERTURE_RELEASE}, rail from OpenStreetMap", publisher="Overture Maps Foundation and OpenStreetMap contributors",
                      url="https://docs.overturemaps.org/guides/transportation/", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10], credit="© OpenStreetMap contributors"),
                 open_data("Master Plan 2019 rail lines, amended (to check what is above ground)", "Urban Redevelopment Authority", URA, date)],
        measured="where each track runs, and where it is on a viaduct, on the ground or in a tunnel",
        estimated="the height of the viaducts, where their piers stand, and the timing of the trains",
        checks=CHECKS)


# The middle of LTA's exits at stations on viaducts. The track comes from OpenStreetMap, so this is a second opinion
CHECKS = [dict(name=n, lat=lat, lon=lon, within=120, url="https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view") for n, lat, lon in [
    ("Tuas Link", 1.34068, 103.63704),
    ("Pasir Ris", 1.37286, 103.94924),
    ("Ang Mo Kio", 1.36962, 103.84968),
    ("Sembawang", 1.44892, 103.82002),
    ("Queenstown", 1.29485, 103.80589),
    ("Bangkit LRT", 1.37985, 103.77259),
    ("Coral Edge LRT", 1.39383, 103.91268),
]]


if __name__ == "__main__":
    main()
