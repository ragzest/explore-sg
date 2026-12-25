"""Flyovers, viaducts and road bridges. Usage, after waters.py and terrain.py: python pipeline/decks.py

Nobody publishes deck heights, so they are worked out: a road that crosses above another must clear it, a long
viaduct stays up between its ends, and the approaches come down at the steepest grade LTA roads normally use.
Widths are measured, from LTA's kerb lines.
"""
import collections
import functools
import heapq
import re

import numpy as np
import shapely
from shapely.strtree import STRtree

from config import OUT, TERRAIN_BOX
from container import pack, unpack
from roads import geojson, pieces
from waters import unbridged

CLEAR_ROAD, CLEAR_PATH = 6.2, 3.6   # metres from one road surface to the next, and over a footpath
CLEAR_RIVER, CLEAR_SEA = 6.2, 10      # over water that boats use: a bumboat's canopy, a ferry's wheelhouse
GRADE_DECK, GRADE_RAMP = 0.055, 0.08
STEP = 10
# Two decks side by side whose kerbs are this close have a median between them: the parapets alone take up a metre of it.
# Photos show it on Esplanade Bridge (3.8 m, planted). Elsewhere it is an estimate; wider gaps stay open.
MEDIAN, PARAPET = 4.6, .35
# Published heights, where a bridge is far above the usual clearance: metres above the ground or sea
KNOWN = {"BENJAMIN SHEARES BRIDGE": 25}


class Ground:
    """The published terrain grid, read the way the browser reads it."""

    def __init__(self):
        _, s = unpack((OUT / "terrain.bin").read_bytes())
        self.x0, self.y1, self.step, self.w, self.h = (int(v) for v in s["grid"])
        self.z = np.cumsum(s["h_delta"].reshape(self.h, self.w).astype(int), axis=1) / 10

    def at(self, xy):
        u = np.clip((xy[:, 0] - self.x0) / self.step, 0, self.w - 1.001)
        v = np.clip((self.y1 - xy[:, 1]) / self.step, 0, self.h - 1.001)
        c, r = u.astype(int), v.astype(int)
        f, g = u - c, v - r
        z = self.z
        return ((z[r, c] * (1 - f) + z[r, c + 1] * f) * (1 - g) + (z[r + 1, c] * (1 - f) + z[r + 1, c + 1] * f) * g)


def storey(p):
    """Mapped level, capped: higher values are ramps inside multi-storey car parks."""
    return min(max(p["level"], 1), 1 if p["cls"] == 6 else 3)


def stations(line, step=STEP):
    return shapely.get_coordinates(shapely.segmentize(line, step))


@functools.cache
def kerbs():
    """LTA kerb lines: (lines above ground, all other lines)."""
    rows, g = geojson("lta_kerb")
    level = [re.search(r"LVL_NUM</th> <td>(.*?)</td>", r["Description"])[1] for r in rows]
    up = np.array(["elevated" in v for v in level])
    return g[up], g[~up]


def widths(xy, tree, fallback, most):
    """Metres from each station to the kerb on its left and right, tidied along the road."""
    t = np.gradient(xy, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n = np.column_stack([-t[:, 1], t[:, 0]])
    out = []
    for side in (1, -1):
        rays = shapely.linestrings(np.stack([xy, xy + n * side * most], axis=1))
        d = np.full(len(xy), np.nan)
        q, hit = tree.query(rays, predicate="intersects")
        if len(q):
            far = shapely.distance(shapely.points(xy[q]), shapely.intersection(rays[q], tree.geometries[hit]))
            far[far < 1.2] = np.inf
            best = np.full(len(xy), np.inf)
            np.minimum.at(best, q, far)
            d = np.where(np.isfinite(best), best, np.nan)
        seen = ~np.isnan(d)
        if seen.mean() < 0.25:
            out.append(np.full(len(xy), fallback / 2))
            continue
        i = np.arange(len(xy))
        d = np.interp(i, i[seen], d[seen])
        pad = np.pad(d, 2, mode="edge")
        d = np.median(np.lib.stride_tricks.sliding_window_view(pad, 5), axis=1)
        out.append(d)
    return out


def dijkstra(start, graph, allowed=None):
    dist, heap = dict(start), [(d, n) for n, d in start.items()]
    heapq.heapify(heap)
    while heap:
        d, n = heapq.heappop(heap)
        if d > dist[n]:
            continue
        for m, w in graph[n]:
            if (allowed is None or m in allowed) and d + w < dist.get(m, np.inf):
                dist[m] = d + w
                heapq.heappush(heap, (d + w, m))
    return dist


@functools.cache
def raised():
    """[(piece, stations, lift)] for every stretch of road that stands clear of the ground."""
    ps = pieces()
    drive = [p for p in ps if p["cls"] <= 6 and not p["tunnel"]]
    graph = collections.defaultdict(list)
    bridge = set()
    runs = [stations(p["geom"]) for p in drive]
    every = np.concatenate(runs)
    key = np.rint(every * 10).astype(np.int64)
    _, first, node = np.unique(key[:, 0] * 10_000_000 + key[:, 1], return_index=True, return_inverse=True)
    where, node = every[first], node.tolist()
    chains, at = [], 0
    for p, xy in zip(drive, runs):
        chain = node[at:at + len(xy)]
        at += len(xy)
        chains.append(chain)
        for a, b, d in zip(chain, chain[1:], np.hypot(*np.diff(xy, axis=0).T).tolist()):
            graph[a].append((b, d))
            graph[b].append((a, d))
        if p["bridge"] or p["level"] > 0:
            bridge.update(chain[1:-1] or chain)
    # Ends shared by two bridge pieces belong to the bridge; ends that meet the ground do not
    touch = collections.defaultdict(set)
    for p, chain in zip(drive, chains):
        for n in (chain[0], chain[-1]):
            touch[n].add(p["bridge"] or p["level"] > 0)
    bridge |= {n for n, s in touch.items() if s == {True}}

    # How far each deck point is from the nearest abutment
    foot = {n: 0.0 for n, s in touch.items() if s == {True, False}}
    inland = dijkstra(foot, graph, bridge)
    need = collections.defaultdict(float)
    deck = [(p, c) for p, c in zip(drive, chains) if p["bridge"] or p["level"] > 0]
    for p, chain in deck:
        for n in chain:
            if n in bridge:
                need[n] = max(need[n], min(CLEAR_ROAD * storey(p), 0.4 + GRADE_DECK * max(0, inland.get(n, 60) - 20)))
    # Boats need to pass too
    span = np.array(sorted(bridge))
    for area, g in unbridged().items():
        for n in span[g.at(where[span]) > 0].tolist():
            need[n] = max(need[n], CLEAR_SEA if area == "sea" else CLEAR_RIVER)
    # What passes underneath
    tree = STRtree(np.array([p["geom"] for p in ps], object))
    q, hit = tree.query(np.array([p["geom"] for p, _ in deck], object), predicate="intersects")
    crossings = 0
    for a, b in zip(q, hit):
        (p, chain), o = deck[a], ps[b]
        if o["tunnel"] or o["level"] >= storey(p) or (o["level"] == 0 and o["bridge"]):
            continue
        clear = CLEAR_PATH if o["cls"] == 7 else CLEAR_ROAD
        rise = clear + CLEAR_ROAD * (storey(p) - 1)
        xy = where[chain]
        for c in shapely.get_coordinates(shapely.intersection(p["geom"], o["geom"])):
            d = np.hypot(*(xy - c).T)
            i = int(d.argmin())
            if min(np.hypot(*(xy[0] - c)), np.hypot(*(xy[-1] - c))) < 0.5:
                continue   # a shared end, not a crossing
            need[chain[i]] = max(need[chain[i]], rise)
            crossings += 1
    rows, shapes = geojson("lta_bridge")
    for r, g in zip(rows, shapes):
        if r["STRUCTURE_NAME"] in KNOWN:
            inside = [n for n in bridge if shapely.contains_xy(g, *where[n])]
            edge = [n for n in inside if any(m not in set(inside) for m, _ in graph[n])] if inside else []
            run = dijkstra({n: 0.0 for n in edge}, graph, set(inside))
            for n in inside:
                need[n] = max(need[n], min(KNOWN[r["STRUCTURE_NAME"]], 7 + 0.045 * run.get(n, 0)))

    # Spread each requirement outwards at a drivable grade
    lift = {n: r for n, r in need.items() if r > 0.3}
    heap = [(-r, n) for n, r in lift.items()]
    heapq.heapify(heap)
    while heap:
        r, n = heapq.heappop(heap)
        if -r < lift[n]:
            continue
        for m, w in graph[n]:
            v = -r - w * (GRADE_DECK if m in bridge else GRADE_RAMP)
            if v > max(lift.get(m, 0), 0.05):
                lift[m] = v
                heapq.heappush(heap, (-v, m))

    # Round off crests and dips, measured from sea level so that decks do not copy every bump in the ground
    ground = Ground().at(where)
    z = {n: ground[n] + v for n, v in lift.items()}
    for _ in range(12):
        z = {n: (z[n] + sum(z.get(m, ground[m]) for m, _ in graph[n]) / len(graph[n])) / 2 for n in z}
    lift = {n: max(z[n] - ground[n], 0, 0.85 * need.get(n, 0)) if n in bridge else max(z[n] - ground[n], 0) for n in z}

    out, raised.ground = [], []
    for p, chain in zip(drive, chains):
        v = np.array([lift.get(n, 0) for n in chain])
        on = v > 0.15
        if v.max() < 0.3:
            raised.ground.append((p, where[chain]))
            continue
        # Keep only the stretch that is up, plus the station where it touches down
        on = on | np.r_[on[1:], False] | np.r_[False, on[:-1]]
        cut = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
        out += [(p, where[chain[a:b]], v[a:b]) for a, b in zip(cut[::2], cut[1::2]) if b - a > 1]
        ends = np.r_[0, cut, len(chain)]
        raised.ground += [(p, where[chain[max(a - 1, 0):b + 1]]) for a, b in zip(ends[::2], ends[1::2]) if b > a and b + 1 - max(a - 1, 0) > 1]
    raised.report = dict(bridge_km=round(sum(p["geom"].length for p, _ in deck) / 1000, 1), crossings=crossings,
                         highest=round(float(max(lift.values())), 1), raised_km=round(sum(shapely.LineString(xy).length for _, xy, _ in out) / 1000, 1))
    return out


def steady(xy, wide, slope=0.15):
    """Keeps an edge from jumping to a far kerb where a road opens up: it may only widen gradually."""
    step = slope * np.hypot(*np.diff(xy, axis=0).T)
    wide = np.array(wide, float)
    for i in range(1, len(wide)):
        wide[i] = min(wide[i], wide[i - 1] + step[i - 1])
    for i in range(len(wide) - 2, -1, -1):
        wide[i] = min(wide[i], wide[i + 1] + step[i])
    return wide


def leaps(xy, waters, most=60, main=25):
    """Stations over a river, harbour or lake where no pier stands, so that boats can sail through: all of a crossing of up to
    `most` metres, as on the Singapore River, and `main` metres either side of midstream on a longer one. Real bridges have
    their longest span there too, but where their piers stand is an estimate. pipeline/waters.py keeps boats off the others."""
    wet = np.any([g.at(xy) > 0 for g in waters], axis=0)
    d, out = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))], np.zeros(len(xy), bool)
    cut = np.flatnonzero(np.diff(np.r_[0, wet.astype(int), 0]))
    for a, b in zip(cut[::2], cut[1::2]):
        out[a:b] = (d[b - 1] - d[a] < most) | (np.abs(d[a:b] - (d[a] + d[b - 1]) / 2) < main)
    return out


def fittings(rows):
    """Which deck edges carry a parapet, and where piers can stand without landing on a road."""
    strips = []
    for p, xy, lift, left, right in rows:
        t = np.gradient(xy, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        n = np.column_stack([-t[:, 1], t[:, 0]])
        strips.append((xy + n * left[:, None], xy - n * right[:, None]))
    quads, owner, height = [], [], []
    for i, ((a, b), row) in enumerate(zip(strips, rows)):
        quads.append(shapely.polygons(np.stack([a[:-1], a[1:], b[1:], b[:-1]], axis=1)))
        owner += [i] * (len(a) - 1)
        height.append((row[2][:-1] + row[2][1:]) / 2)
    tree, owner, height = STRtree(np.concatenate(quads)), np.array(owner), np.concatenate(height)
    flat = [p for p in pieces() if p["cls"] <= 6 and not p["tunnel"] and not p["bridge"] and p["level"] <= 0]
    roads, half = STRtree(np.array([p["geom"] for p in flat], object)), np.array([p["width"] / 2 for p in flat])
    waters = [g for a, g in unbridged().items() if a != "sea"]
    # The edges of all decks, to find the one on the other side of a narrow gap
    own = np.repeat(np.arange(len(rows)), [2 * (len(r[1]) - 1) for r in rows])
    rims = np.concatenate([shapely.linestrings(np.stack([e[:-1], e[1:]], axis=1)) for s in strips for e in s])
    way, level = np.concatenate([np.tile(np.diff(r[1], axis=0), (2, 1)) for r in rows]), np.concatenate([np.tile((r[2][:-1] + r[2][1:]) / 2, 2) for r in rows])
    way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
    beside = STRtree(rims)
    out = []
    for i, ((a, b), (p, xy, lift, _, _)) in enumerate(zip(strips, rows)):
        rail = np.zeros(len(xy), int)
        gap = np.zeros((2, len(xy)))
        t = np.gradient(xy, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        for side, edge in enumerate((a, b)):
            n = np.column_stack([-t[:, 1], t[:, 0]]) * (1 - 2 * side)
            q, hit = beside.query(shapely.linestrings(np.stack([edge, edge + n * MEDIAN], axis=1)), predicate="intersects")
            ok = (own[hit] != i) & (np.abs((way[hit] * t[q]).sum(1)) > .97) & (np.abs(level[hit] - lift[q]) < 1)
            far = np.full(len(xy), np.inf)
            np.minimum.at(far, q[ok], shapely.distance(shapely.points(edge[q[ok]]), rims[hit[ok]]))
            gap[side] = np.where(np.isfinite(far), np.maximum(far / 2 - PARAPET + .1, 0), 0)     # each deck builds its half, and a little over
        for bit, edge in ((1, a), (2, b)):
            # Not where the edge opens onto another deck at the same height: slip roads and side by side spans
            q, hit = tree.query(shapely.points(edge), predicate="dwithin", distance=0.6)
            open_ = np.zeros(len(xy), bool)
            open_[q[(owner[hit] != i) & (np.abs(height[hit] - lift[q]) < 1.5)]] = True
            on = ~(open_ | (lift < (0.8 if p["bridge"] else 1.4)))
            # A few metres of parapet between two openings would only stand in the way
            for u, v in zip(*(np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]) == s) for s in (1, -1))):
                if v - u < 4 and v - u < len(xy):
                    on[u:v] = False
            rail |= np.where(on, bit, 0)
        pier = np.zeros(len(xy), int)
        if p["bridge"] or p["level"] > 0:
            spot = np.arange(len(xy)) % 3 == 1
            pt = shapely.points(xy)
            q, hit = roads.query(pt, predicate="dwithin", distance=11)
            near = shapely.distance(pt[q], roads.geometries[hit]) < half[hit] + 1.5
            spot[q[near]] = False
            pier = (spot & (lift > 3.2) & ~leaps(xy, waters)).astype(int)
        out.append((rail, pier, *gap))
    return out


def on_ground():
    """[(piece, points)] for all road that is neither raised nor in a tunnel."""
    raised()
    return raised.ground


def main():
    up, low = kerbs()
    every = STRtree(np.concatenate([up, low]))
    s = collections.defaultdict(list)
    rows = []
    for p, xy, lift in raised():
        most = p["width"] * 0.75 + 3
        left, right = widths(xy, every, p["width"] * (0.6 if p["link"] else 1), most) if p["cls"] <= 5 else [np.full(len(xy), p["width"] / 2)] * 2
        rows.append((p, xy, lift, steady(xy, np.clip(left, 1.5, 25)), steady(xy, np.clip(right, 1.5, 25))))
    for (p, xy, lift, left, right), (rail, pier, mid_left, mid_right) in zip(rows, fittings(rows)):
        s["d_xy"].append(np.rint(xy * 10).astype(int))
        s["d_n"].append(len(xy))
        s["d_lift"].append(np.rint(lift * 100).astype(int))
        s["d_left"].append(np.rint(left * 10).astype(int))
        s["d_right"].append(np.rint(right * 10).astype(int))
        s["d_fit"].append(rail + 4 * pier)   # 1 parapet left, 2 parapet right, 4 pier
        s["d_midl"].append(np.rint(mid_left * 10).astype(int))
        s["d_midr"].append(np.rint(mid_right * 10).astype(int))
        s["d_cls"].append(p["cls"])
        s["d_open"].append(int(p["bridge"] or p["level"] > 0))
        s["d_level"].append(max(p["level"], 0))
        s["d_oneway"].append(int(p["oneway"]))
    cat = lambda k: np.concatenate(s[k]).ravel()
    (OUT / "decks.bin").write_bytes(pack({
        "d_xy": ("i4", cat("d_xy")), "d_n": ("u2", s["d_n"]), "d_lift": ("u2", cat("d_lift")),
        "d_left": ("u1", cat("d_left")), "d_right": ("u1", cat("d_right")), "d_fit": ("u1", cat("d_fit")), "d_midl": ("u1", cat("d_midl")), "d_midr": ("u1", cat("d_midr")),
        **{k: ("u1", s[k]) for k in ("d_cls", "d_open", "d_level", "d_oneway")}}))
    # The far view draws main roads from these lines
    far = [(p, np.rint(shapely.get_coordinates(shapely.LineString(xy).simplify(1))).astype(int)) for p, xy in on_ground() if p["cls"] <= 4]
    far = [(p, xy) for p, xy in far if len(xy) > 1]
    (OUT / "roads.bin").write_bytes(pack({
        "l_xy": ("i2", np.concatenate([xy for _, xy in far]).ravel()), "l_n": ("u2", [len(xy) for _, xy in far]),
        "l_cls": ("u1", [p["cls"] for p, _ in far]), "l_w": ("u1", [round(p["width"] * 10) for p, _ in far])}))
    print(raised.report, len(s["d_n"]), "stretches", (OUT / "decks.bin").stat().st_size // 1000, "KB")


if __name__ == "__main__":
    main()
