"""Public bus routes and stops for the bus mode. Usage: python pipeline/bus.py

LTA publishes each service as an ordered list of stops with the distance driven so far. The road between two
stops is worked out here, by routing on the OpenStreetMap roads with one-way streets and turn bans respected.
"""
import collections
import heapq
import json
import math
import multiprocessing
import subprocess

import numpy as np
import pyarrow.parquet as pq
import shapely
import shapely.ops
from shapely.strtree import STRtree

from build import ROADS, name_of, project
from config import RAW, ROOT
from container import pack

# LTA DataMall BusStops and BusRoutes and LTA's service map, mirrored daily. Lines that the mirror patched
# from OneMap or Citymapper sit in data/v1/patch and are not used.
MIRROR = "https://github.com/cheeaun/sgbusdata"
DEST = ROOT / "public" / "bus"   # kept apart from public/data, which build.py clears
SRC = RAW / "sgbusdata" / "data" / "v1"

BUS = {"bus", "vehicle", "motor_vehicle", "psv"}
GUIDE = 22          # a road this close to LTA's own route line is on the route
OFF_GUIDE = 4       # how much longer any other road feels
STEP = 1
REACH = 50          # how far from the kerb a stop may be mapped
# Interchanges whose yard the map draws as a solid building: Shenton Way, Bukit Panjang, Serangoon. Buses stay on the street there
SOLID = {"03239", "45009", "66009"}
YARD = 10           # metres around the mapped outline of an interchange that still belong to it
SCALE = 0.25        # metres per stored unit
# Buses keep to main roads: metres on these classes feel longer
FEEL = {"motorway": 0.95, "trunk": 0.95, "primary": 1, "secondary": 1, "tertiary": 1.02, "residential": 1.15,
        "unclassified": 1.1, "living_street": 1.5, "service": 1.6, "unknown": 1.8}


def fetch():
    if not SRC.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "clone", "--depth", "1", MIRROR, str(RAW / "sgbusdata")], check=True)


# ---------------------------------------------------------------- roads
def applies(when, forward):
    """Whether a rule is about a bus going this way. Rules for some hours or vehicle sizes are ignored."""
    if not when:
        return True
    if when.get("heading") and (when["heading"] == "forward") != forward:
        return False
    if when.get("during") or when.get("vehicle"):
        return False
    return not when.get("mode") or bool(BUS & set(when["mode"]))


def access(rules, forward, at):
    """1 where a bus may go, 4 where access is limited (depots, terminals), None against a one-way street."""
    out = 1
    for r in rules or []:
        if r["between"] and not r["between"][0] <= at <= r["between"][1]:
            continue
        if not applies(r["when"], forward):
            continue
        w = r["when"] or {}
        if r["access_type"] != "denied":
            out = 1
        elif w.get("heading") and not w.get("using"):
            out = None
        elif out:
            out = 4
    return out


def level(r, at):
    """Storeys above the ground as mapped, at least 1 on a bridge. src/engine/decks.ts turns it into metres."""
    here = lambda x: not x["between"] or x["between"][0] <= at <= x["between"][1]
    up = max([x["value"] for x in r.get("level_rules") or [] if here(x)], default=0)
    return max(up, any("is_bridge" in f["values"] and here(f) for f in r["road_flags"] or []), 0)


def heights(r, a, b, total, forward):
    """The levels between the parts `a` and `b` of a road, as (metres from the start of the stretch, level from there on)."""
    marks = [x["between"] for x in (r.get("level_rules") or []) + [f for f in r["road_flags"] or [] if "is_bridge" in f["values"]] if x["between"]]
    cut = sorted({a, b, *(v for m in marks for v in m if a < v < b)})
    parts = [(p, q, level(r, (p + q) / 2)) for p, q in zip(cut, cut[1:]) if (q - p) * total > .05]
    parts = [((p - a) * total, v) for p, _, v in parts] if forward else [((b - q) * total, v) for _, q, v in parts[::-1]]
    return [(0. if k == 0 else at, v) for k, (at, v) in enumerate(parts) if k == 0 or v != parts[k - 1][1]]


class Roads:
    """Directed graph whose nodes are stretches of road between junctions, so turn bans fit on the links."""

    def __init__(self, rows, geoms):
        self.line, self.len, self.cost, self.width, self.end, self.name, self.level = [], [], [], [], [], [], []
        self.seg, self.fwd, self.out, ban = [], [], collections.defaultdict(list), {}
        for r, g in zip(rows, geoms):
            if r["subtype"] != "road" or r["class"] not in FEEL or g.geom_type != "LineString":
                continue
            if any(v in ("is_under_construction", "is_abandoned") for f in r["road_flags"] or [] for v in f["values"]):
                continue
            total = g.length
            cuts = sorted({(c["at"], c["connector_id"]) for c in r["connectors"]})
            for (a, ca), (b, cb) in zip(cuts, cuts[1:]):
                if (b - a) * total < 0.05:
                    continue
                piece = np.asarray(shapely.ops.substring(g, a, b, normalized=True).coords)[:, :2]
                for forward in (True, False):
                    limit = access(r["access_restrictions"], forward, (a + b) / 2)
                    if limit is None:
                        continue
                    i = len(self.line)
                    self.line.append(piece if forward else piece[::-1])
                    self.len.append((b - a) * total)
                    self.cost.append((b - a) * total * FEEL[r["class"]] * limit)
                    self.width.append(ROADS.get(r["class"], (0, 6))[1])
                    self.seg.append(r["id"]); self.fwd.append(forward)
                    self.level.append(heights(r, a, b, total, forward))
                    self.name.append(name_of(r.get("names")) or "")
                    self.end.append(cb if forward else ca)
                    self.out[ca if forward else cb].append(i)
            for t in r["prohibited_transitions"] or []:
                w = t["when"] or {}
                if len(t["sequence"]) != 1 or w.get("during") or (w.get("mode") and not BUS & set(w["mode"])):
                    continue
                s = t["sequence"][0]
                for h in (True, False):
                    if not w.get("heading") or (w["heading"] == "forward") == h:
                        ban[r["id"], h, s["connector_id"], s["segment_id"], t["final_heading"] == "forward"] = True
        self.ban = ban
        self.shape = [shapely.LineString(p) for p in self.line]
        self.tree = STRtree(self.shape)
        self.arr, self.cost, self.len = np.array(self.shape, object), np.array(self.cost), np.array(self.len)
        self.ends = [shapely.line_interpolate_point(self.arr, f, normalized=True) for f in (0, 0.33, 0.67, 1)]

    def guided(self, line):
        """Travel costs that favour the roads under LTA's drawn route."""
        cost = self.cost * OFF_GUIDE
        if line is None:
            return self.cost
        on = self.tree.query(line, predicate="dwithin", distance=GUIDE)
        shapely.prepare(line)
        for p in self.ends:
            on = on[shapely.distance(p[on], line) < GUIDE]
        cost[on] = self.cost[on]
        return cost

    def next(self, i, strict=True):
        c = self.end[i]
        if not strict:
            yield from self.out[c]
            return
        for j in self.out[c]:
            if self.seg[j] == self.seg[i] and self.fwd[j] != self.fwd[i]:
                continue   # no U-turn in the road
            if (self.seg[i], self.fwd[i], c, self.seg[j], self.fwd[j]) not in self.ban:
                yield j

    def near(self, p, cost, yard=None, most=6):
        """Stretches a stop may stand on: (penalty, stretch, metres along). Buses board on the left, and at an interchange in its yard, not on the street beside it."""
        out = []
        for i in self.tree.query(p, predicate="dwithin", distance=REACH):
            g = self.shape[i]
            at, d = g.project(p), g.distance(p)
            a, b = g.interpolate(max(0, at - 1)), g.interpolate(min(g.length, at + 1))
            left = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
            street = yard is not None and not shapely.dwithin(yard, g.interpolate(at), YARD)
            out.append((d + (0 if left >= 0 else 25) + 60 * street + 8 * (cost[i] / self.len[i] - 1), i, at))
        out.sort()
        return [c for c in out[:most] if c[0] < out[0][0] + 45]

    def search(self, cost, start, at, goals, limit, strict=True):
        """Cheapest way from a point on one stretch to each goal stretch: {goal: (cost, metres, stretches)}."""
        rest = 1 - at / self.len[start]
        found, prev = {}, {}
        for g, g_at in goals:
            if g == start and g_at > at + 1:
                f = (g_at - at) / self.len[start]
                found[g, g_at] = (cost[start] * f, g_at - at, [start])
        best = {}
        heap = []
        for j in self.next(start, strict):
            best[j] = cost[start] * rest
            prev[j] = start
            heapq.heappush(heap, (best[j], self.len[start] * rest, j))
        want = collections.defaultdict(list)
        for g, g_at in goals:
            if (g, g_at) not in found:
                want[g].append(g_at)
        done = set()
        while heap and want:
            c, m, i = heapq.heappop(heap)
            if c > limit:
                break
            if i in done:
                continue
            done.add(i)
            if i in want:
                limit = min(limit, c * 1.5 + 800)   # other goals are only of interest when about as near
            for g_at in want.pop(i, []):
                path, k = [i], i
                while True:
                    k = prev[k]
                    path.append(k)
                    if k == start:
                        break
                found[i, g_at] = (c + cost[i] * g_at / self.len[i], m + g_at, path[::-1])
            for j in self.next(i, strict):
                n = c + cost[i]
                if n < best.get(j, 1e18):
                    best[j] = n
                    prev[j] = i
                    heapq.heappush(heap, (n, m + self.len[i], j))
        return found

    def bay(self, i, at):
        """The middle of the road beside a stop, which way buses face there, and half the road's width."""
        g = self.shape[i]
        a, b, c = (g.interpolate(max(0, min(g.length, at + d))) for d in (-6, 0, 6))
        return round(b.x, 1), round(b.y, 1), round(math.atan2(c.x - a.x, c.y - a.y), 2), self.width[i] / 2

    def trace(self, path, a, b):
        """Points with (road width, name, level) from `a` metres into the first stretch to `b` metres into the last. Where the level changes there are two points in one place."""
        pts, wid = [], []
        for k, i in enumerate(path):
            lo, hi = a if k == 0 else 0, b if k == len(path) - 1 else self.len[i]
            ends = [at for at, _ in self.level[i][1:]] + [math.inf]
            for (at, up), end in zip(self.level[i], ends):
                if max(lo, at) < min(hi, end) or len(ends) == 1:
                    c = np.asarray(shapely.ops.substring(self.shape[i], max(lo, at), min(hi, end)).coords)
                    pts.append(c)
                    wid += [(self.width[i], self.name[i], up)] * len(c)
        return np.concatenate(pts), wid


# ---------------------------------------------------------------- routes
def patterns():
    """Stops in order with LTA's distances, by (service, direction)."""
    out = collections.defaultdict(list)
    for r in json.loads((SRC / "raw/bus-routes.datamall.json").read_text()):
        out[r["ServiceNo"], r["Direction"]].append(r)
    return {k: sorted(v, key=lambda r: r["StopSequence"]) for k, v in out.items()}


def follow(roads, cost, spots, stops):
    """Best stretch for every stop, taken together, so that the whole trip can be driven.

    Returns one (from, to, path, metres) per leg, or None for a leg with no road link.
    """
    legs = {}
    score = [(c[0], None) for c in spots[stops[0][0]]]
    table = [score]
    for (a, da), (b, db) in zip(stops, stops[1:]):
        if (a, b) not in legs:   # a loop can repeat one
            A, B = spots[a], spots[b]
            gap = math.hypot(*(np.subtract(stop_xy[a], stop_xy[b])))
            goals, limit = [(j, t) for _, j, t in B], max(gap, (db - da) * 1000) * 5 + 5000
            legs[a, b] = [roads.search(cost, i, at, goals, limit) for _, i, at in A]
            if not any(h and s[0] < 1e9 for h, s in zip(legs[a, b], table[-1])):
                # Buses may turn where the map says no: in terminals, and at bans that exempt them
                legs[a, b] = [roads.search(cost, i, at, goals, limit, strict=False) for _, i, at in A]
        now = []
        for pen, j, t in spots[b]:
            options = []
            for k, (s, _) in enumerate(table[-1]):
                hit = legs[a, b][k].get((j, t))
                if hit:
                    # LTA rounds to 100 m; a detour beyond that means the wrong road
                    options.append((s + hit[0] * 0.15 + max(0, abs(hit[1] - (db - da) * 1000) - 100), k))
            now.append((min(options)[0] + pen, min(options)[1]) if options else (1e9 + pen, None))
        if min(now)[0] >= 1e9:
            now = [(c[0], None) for c in spots[b]]   # broken here: start again
        table.append(now)
    k, out = min(range(len(table[-1])), key=lambda i: table[-1][i][0]), []
    for n in range(len(stops) - 1, 0, -1):
        a, b = stops[n - 1][0], stops[n][0]
        back = table[n][k][1]
        if back is None:
            out.append(None)
            k = min(range(len(table[n - 1])), key=lambda i: table[n - 1][i][0])
            continue
        _, i, at = spots[a][back]
        _, j, t = spots[b][k]
        cost, metres, path = legs[a, b][back][j, t]
        out.append((at, t, path, metres))
        k = back
    return out[::-1]


stop_xy, raw, roads, lines, yards = {}, {}, None, {}, []


def ends_here(code):
    """Whether a stop is an interchange or a terminal, by its name."""
    name = raw[code]["Description"].strip()
    return name.endswith((" Int", " Ter")) and not name.startswith(("Bef ", "Opp ", "Aft "))


def yard(code):
    """The outline of the interchange that a stop stands for, from OpenStreetMap, if there is one."""
    p = shapely.Point(stop_xy[code])
    return min((g for g in yards if ends_here(code) and code not in SOLID and shapely.dwithin(g, p, 40)), key=lambda g: g.distance(p), default=None)


def drawn(no, way):
    """LTA's own line for one direction of a service, in scene metres."""
    f = lines.get((str(no), way))
    if not f:
        return None
    shapes = [shapely.force_2d(shapely.geometry.shape(x["geometry"])) for x in json.loads(f.read_text())["features"] if x["geometry"]]
    parts = [p for s in shapes for p in shapely.get_parts(s) if p.geom_type == "LineString"]
    return shapely.union_all(project(np.array(parts, object))) if parts else None


def ride(job):
    """One direction of one service: its stops and the road stretches between them."""
    (no, way), rows = job
    line = drawn(no, way)
    if line is not None and np.mean([line.distance(shapely.Point(stop_xy[r["BusStopCode"]])) > 80 for r in rows if r["BusStopCode"] in stop_xy]) > 0.1:
        line = None   # the drawing is cut short or belongs to another variant
    cost = roads.guided(line)
    stops, spots, notes = [], {}, []
    for r in rows:
        c = r["BusStopCode"]
        if c not in stop_xy or (stops and stops[-1][0] == c):
            continue
        spots[c] = spots.get(c) or roads.near(shapely.Point(stop_xy[c]), cost, yard(c))
        if spots[c]:
            stops.append((c, float(r["Distance"] or 0)))
        else:
            notes.append(f"stop {c} is far from any road")
    if len(stops) < 2:
        return no, way, None, notes
    found = follow(roads, cost, spots, stops)
    runs, run = [], [0, []]
    for i, f in enumerate(found):
        if f is None:
            runs.append(run)
            run = [i + 1, []]
        else:
            run[1].append(f)
    first, good = max(runs + [run], key=lambda r: len(r[1]))   # the longest part without a break
    if len(good) < len(found):
        notes.append(f"{len(good)} of {len(found)} legs")
    if not good:
        return no, way, None, notes
    r = rows[0]
    bays = []
    for n, (a, b, p, _) in enumerate(good):
        bays += [(stops[first + n][0], roads.bay(p[0], a)), (stops[first + n + 1][0], roads.bay(p[-1], b))]
    trip = dict(no=no, way=way, stops=[s[0] for s in stops[first:first + len(good) + 1]], km=sum(g[3] for g in good) / 1000,
                lta=stops[first + len(good)][1] - stops[first][1], by=r["Operator"], hours=(r["WD_FirstBus"], r["WD_LastBus"]), bays=bays, guided=line is not None, near=None)
    if line is not None:
        driven = shapely.LineString(np.concatenate([roads.trace(p, a, b)[0] for a, b, p, _ in good]))
        at = shapely.line_interpolate_point(driven, np.arange(0, driven.length, 25))
        trip["near"] = [int((shapely.distance(at, line) < 30).sum()), len(at)]
    return no, way, trip, notes, [((round(a), round(b), tuple(p)), *roads.trace(p, a, b)) for a, b, p, _ in good]


def main():
    global roads
    fetch()
    t = pq.read_table(RAW / "segment.parquet", columns=["id", "subtype", "class", "names", "connectors", "road_flags", "level_rules", "access_restrictions", "prohibited_transitions", "geometry"])
    geoms = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    roads = Roads(t.drop(["geometry"]).to_pylist(), geoms)
    raw.update({s["BusStopCode"]: s for s in json.loads((SRC / "raw/bus-stops.datamall.json").read_text())})
    xy = project(shapely.points([(s["Longitude"], s["Latitude"]) for s in raw.values()]))
    stop_xy.update({c: (p.x, p.y) for c, p in zip(raw, xy)})
    for f in (SRC / "raw/services").rglob("*-?.geojson"):
        no, way = f.stem.rsplit("-", 1)
        lines[no, int(way)] = f
    t = pq.read_table(RAW / "infrastructure.parquet", columns=["class", "geometry"], filters=[("class", "=", "bus_station")])
    yards.extend(g for g in project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))) if shapely.get_dimensions(g) == 2)
    with multiprocessing.get_context("fork").Pool() as pool:   # workers share the graph by forking
        done = pool.map(ride, sorted(patterns().items())[::STEP], chunksize=4)
    trips, shapes, ids, bad = [], [], {}, []
    for no, way, trip, notes, *legs in done:
        bad += [f"{no}/{way}: {n}" for n in notes]
        if trip:
            trip["legs"] = []
            for key, pts, wid in legs[0]:
                if key not in ids:
                    ids[key] = len(shapes)
                    shapes.append((pts, wid))
                trip["legs"].append(ids[key])
            trips.append(trip)
    write(trips, shapes, bad)
    return trips, shapes


def pack_shapes(shapes):
    """Each leg as a start point and small steps, thinned to a hand's width of the road's centre line.

    The width and level of a point are those of the road that leads to it, so a bridge of two points is a bridge.
    """
    start, step, count, width, road, height, names = [], [], [], [], [], [], {"": 0}
    for pts, wid in shapes:
        line, kind = [], []
        turn = [0, *(k for k in range(1, len(wid)) if wid[k][2] != wid[k - 1][2]), len(wid)]
        for a, b in zip(turn, turn[1:]):        # thinned apart, to keep both ends of a bridge
            at = {}
            for p, w in zip(pts[a:b].tolist(), wid[a:b]):
                at.setdefault(tuple(p), w)
            thin = shapely.LineString(pts[a:b]).simplify(0.4).coords if b - a > 1 else pts[a:b].tolist()
            line += thin[:] if not line else [p for k, p in enumerate(thin) if k or math.dist(p, line[-1]) > .3]
            kind += [at[tuple(p)] for p in line[len(kind):]]
        line = np.array(line)
        q = np.rint(line / SCALE).astype(int)
        keep = np.r_[True, (np.diff(q, axis=0) != 0).any(1)]
        q = q[keep]
        start.append(q[0])
        step.append(np.diff(q, axis=0))
        count.append(len(q))
        for (w, name, up), kept in zip(kind, keep):
            if not kept:
                continue
            height.append(up)
            width.append(round(w * 10))
            road.append(names.setdefault(name, len(names)))
    return {"leg_start": ("i4", np.ravel(start)), "leg_step": ("i2", np.concatenate(step).ravel()),
            "leg_n": ("u2", count), "leg_width": ("u1", width), "leg_road": ("u2", road), "leg_level": ("u1", height)}, list(names)


def beside(code, bays):
    """The place on the road that most buses of a stop pass, facing the same way. Services that loop through an interchange pass it both ways.
    Elsewhere only places about as near to LTA's point as the nearest one count."""
    far = [math.dist(b[:2], stop_xy[code]) for b in bays]
    if not ends_here(code):
        bays = [b for b, d in zip(bays, far) if d < min(far) + 8]
    return max(bays, key=lambda b: sum(math.dist(b[:2], o[:2]) < 6 and math.cos(b[2] - o[2]) > .8 for o in bays))


def write(trips, shapes, bad):
    DEST.mkdir(parents=True, exist_ok=True)
    kinds = {str(s["number"]): s["type"] for s in json.loads((SRC / "raw/bus-services.json").read_text())}
    used = sorted({c for t in trips for c in t["stops"]})
    at = {c: i for i, c in enumerate(used)}
    seen, (packed, names) = collections.defaultdict(list), pack_shapes(shapes)
    for t in trips:
        for k, (c, b) in enumerate(t["bays"]):
            seen[c] += [b] * (3 if k == 0 else 1)      # people wait where a service starts, more than where it ends
    bays = {c: beside(c, b) for c, b in seen.items()}
    data = {
        "updated": json.loads((SRC / "last-updated.txt").read_text())[:10],
        "stops": [[c, raw[c]["Description"].strip(), raw[c]["RoadName"].strip(), round(stop_xy[c][0], 1), round(stop_xy[c][1], 1), *bays[c]] for c in used],
        "roads": names,
        "trips": [[t["no"], t["way"], kinds.get(t["no"], ""), t["by"], *t["hours"], round(t["km"], 1)] for t in trips],
    }
    (DEST / "bus.json").write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    (DEST / "bus.bin").write_bytes(pack({
        **packed, "trip_n": ("u2", [len(t["stops"]) for t in trips]),
        "trip_stops": ("u2", [at[c] for t in trips for c in t["stops"]]), "trip_legs": ("u2", [i for t in trips for i in t["legs"]]),
    }, {"scale": SCALE}))
    off = [abs(t["km"] - t["lta"]) / t["lta"] for t in trips if t["lta"] > 0]
    report = {"services": len({t["no"] for t in trips}), "directions": len(trips), "stops": len(used), "legs": len(shapes),
              "median_length_error_pct": round(float(np.median(off)) * 100, 1), "within_5_pct": round(float(np.mean(np.array(off) < 0.05)) * 100, 1),
              "within_30m_of_lta_line_pct": round(100 * sum(t["near"][0] for t in trips if t["near"]) / sum(t["near"][1] for t in trips if t["near"]), 1),
              "without_lta_line": [f"{t['no']}/{t['way']}" for t in trips if not t["guided"]], "problems": bad}
    print(json.dumps(report, indent=1))
    (DEST / "report.json").write_text(json.dumps(report, indent=1) + "\n")


if __name__ == "__main__":
    main()
