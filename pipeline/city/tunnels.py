"""Road tunnels, underpasses, and the halls of bus interchanges inside buildings.

Usage, after decks.py, bus.py and any change to the building tiles: python pipeline/city/tunnels.py
Method, sources and gaps: docs/city/tunnels.md.
"""
import collections
import json

import numpy as np
import shapely
import shapely.ops
from shapely.strtree import STRtree

from common import OUT_LAND, ROOT, publish
from config import OUT, TILE_M
from container import unpack
from mapped import OSM
from decks import dijkstra
from roads import pieces

HIGH = 5.4              # metres from the road to the roof. A double decker is 4.4 m high
DEEP = 6.6              # a road this far down has the roof and some cover below the street
GRADE = .085            # of ramps
RAMP = 95               # metres of ramp at most
STEP = 5
HALL = 5.6              # metres from the middle of a bus lane to the side of an interchange hall
OPEN_BELOW = 35         # decimetres: a building that starts higher than this can be passed under
GAP = 14                # a yard shorter than this between two buildings counts as indoors
# Mapped below the ground like some other interchanges, but this one really is: Level B1, below Causeway Point
SUNKEN = {"Woodlands Integrated Transport Hub"}
RAMP_, TUNNEL, HALL_ = 0, 1, 2


def solids():
    """Outlines of buildings that reach the ground, except small low ones such as roofs over walkways."""
    index, out = json.loads((OUT / "index.json").read_text())["tiles"], []
    for i, (tx, ty, *_) in enumerate(index):
        _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
        xy = s["b_xy"].reshape(-1, 2) / 10 + (np.array([tx, ty]) + .5) * TILE_M
        c = r = 0
        for k, n in enumerate(s["b_rings"].tolist()):
            ring = xy[c:c + int(s["b_n"][r])]
            c += int(s["b_n"][r:r + n].sum())
            r += n
            if s["b_base"][k] < OPEN_BELOW and len(ring) > 2:
                p = shapely.Polygon(ring)
                if p.area >= 150 or s["b_top"][k] > 80:
                    out.append(p)
    g = np.array(out, object)
    return np.where(shapely.is_valid(g), g, shapely.buffer(g, 0))


def driven():
    """Every road that a bus service uses, as lines."""
    _, s = unpack((ROOT / "public" / "bus" / "bus.bin").read_bytes())
    out, at = [], 0
    for i, n in enumerate(s["leg_n"].tolist()):
        step = s["leg_step"][2 * (at - i):2 * (at - i + n - 1)].reshape(-1, 2)
        at += n
        if n > 1:
            out.append(shapely.LineString(np.vstack([s["leg_start"][2 * i:2 * i + 2], step]).cumsum(0) * .25))
    return np.array(out, object)


def key(p):
    return round(p[0] * 10), round(p[1] * 10)


def indoor(line, walls, tree, half):
    """Stretches (from, to) of a line inside buildings, moved outwards until the whole doorway is clear of the walls."""
    hit = tree.query(line, predicate="intersects")
    if not len(hit):
        return []
    house = shapely.union_all(walls[hit])
    spans = []
    for g in shapely.get_parts(shapely.intersection(line, house)):
        if g.length > .5:
            a, b = sorted((line.project(shapely.Point(g.coords[0])), line.project(shapely.Point(g.coords[-1]))))
            spans.append([a, b])
    spans.sort()
    out = []
    for a, b in spans:
        if out and a - out[-1][1] < GAP:
            out[-1][1] = max(b, out[-1][1])
        else:
            out.append([a, b])

    def clear(s, way):
        for _ in range(16):
            if not 0 < s < line.length:
                return min(max(s, 0), line.length)
            p, q = line.interpolate(s - .5), line.interpolate(s + .5)
            n = np.array([-(q.y - p.y), q.x - p.x]) / max(p.distance(q), 1e-6)
            c = np.array([(p.x + q.x) / 2, (p.y + q.y) / 2])
            if not shapely.intersects(shapely.LineString([c - n * half, c + n * half]), house):
                return s
            s += way * .5
        return s
    return [(clear(a, -1), clear(b, 1)) for a, b in out]


def cut(p, a, b, **more):
    return {**p, "geom": shapely.ops.substring(p["geom"], a, b), **more}


def sort():
    """Every road that matters here with `cover`: RAMP_ (open to the sky), TUNNEL or HALL_."""
    walls = solids()
    tree, legs = STRtree(walls), driven()
    ride = STRtree(legs)
    out = []
    for p in pieces():
        if p["cls"] > 6:
            continue
        line, name = p["geom"], p["name"] or ""
        # A service may use only part of a mapped road. One that merely crosses it touches one or two of these points
        mid = shapely.line_interpolate_point(line, (np.arange(max(3, int(line.length / 4))) + .5) / max(3, int(line.length / 4)), normalized=True)
        bus = len(np.unique(ride.query(mid, predicate="dwithin", distance=1.2)[0])) >= 3
        hub = p["cls"] == 6 and ("Interchange" in name or "Transport Hub" in name)
        p = dict(p, bus=bus, half=p["width"] / 2 + .4 if p["cls"] < 6 else 3.4, cover=RAMP_)
        if p["link"] and p["cls"] < 3:
            p["half"] = 4.6
        if hub:
            p["half"] = HALL
        if p["bridge"] or (p["level"] > 0 and not (bus and p["covered"])) or (p["tunnel"] and not bus and p["cls"] > 4):
            out.append(dict(p, skip=True))
        elif p["tunnel"] and p["level"] < 0 and (not hub or name in SUNKEN):
            out.append(dict(p, cover=TUNNEL))
        elif (bus or p["through"]) and tree.query(line, predicate="intersects").size:
            last = 0
            for a, b in indoor(line, walls, tree, p["half"]):
                if a - last > .5:
                    out.append(cut(p, last, a))
                out.append(cut(p, max(a, last), b, cover=HALL_))
                last = b
            if line.length - last > .5:
                out.append(cut(p, last, line.length))
        else:
            out.append(p)
    return [p for p in out if p["geom"].length > .05]


def sink(ps):
    """Metres below the street for every station of every piece: down a ramp, along the tunnel, and up again."""
    graph, runs, ways = collections.defaultdict(list), [], collections.defaultdict(set)
    for i, p in enumerate(ps):
        xy = shapely.get_coordinates(shapely.segmentize(p["geom"], STEP))
        ids = [key(c) for c in xy]
        runs.append((xy, ids))
        for n in (ids[0], ids[-1]):
            ways[n].add(i)
    down = {n for p, (_, ids) in zip(ps, runs) if p["cover"] == TUNNEL for n in ids}
    mouth = {n for n in down if len({ps[i]["cover"] == TUNNEL for i in ways[n]}) == 2}
    for p, (xy, ids) in zip(ps, runs):
        if p.get("skip") or p["cover"] == HALL_:
            continue
        for a, b, d in zip(ids, ids[1:], np.hypot(*np.diff(xy, axis=0).T).tolist()):
            graph[a].append((b, d))
            graph[b].append((a, d))
    # A ramp ends where another road or path joins or crosses it, because that one is at street level
    flat = {n for n, s in ways.items() if n not in down and (len(s) > 2 or any(ps[i].get("skip") or ps[i]["cover"] == HALL_ for i in s))}
    reach = dijkstra({n: 0. for n in mouth}, {n: [] if n in flat else graph[n] for n in graph}, None)
    near = [i for i, (_, ids) in enumerate(runs) if ps[i]["cover"] == RAMP_ and not ps[i].get("skip") and any(reach.get(n, 1e9) < RAMP for n in ids)]
    others = [q for q in pieces() if not q["bridge"] and not q["tunnel"] and q["level"] <= 0]
    tree = STRtree([q["geom"] for q in others])
    q, hit = tree.query([ps[i]["geom"] for i in near], predicate="intersects")
    for a, b in zip(q, hit):
        line, (xy, ids) = ps[near[a]]["geom"], runs[near[a]]
        for c in shapely.get_coordinates(shapely.intersection(line, others[b]["geom"])):
            if min(np.hypot(*(xy[0] - c)), np.hypot(*(xy[-1] - c))) > .5 and not others[b]["geom"].within(line.buffer(.3)):
                wide = others[b]["width"] / 2 + 1
                for n, v in zip(ids, np.hypot(*(xy - c).T)):
                    if v < max(wide, STEP * .6) and n not in down:
                        flat.add(n)
    reach = dijkstra({n: 0. for n in mouth}, {n: [] if n in flat else graph[n] for n in graph}, None)
    zone = {n for n, d in reach.items() if d < RAMP and n not in flat} | down
    top = {m: 0. for n in zone for m, _ in graph[n] if m not in zone}
    top.update({n: 0. for n in mouth if any(ps[i]["cover"] == HALL_ for i in ways[n])})
    far = dijkstra(top, graph, zone)
    z = {n: min(DEEP, GRADE * far.get(n, 1e9)) for n in zone}
    for _ in range(6):
        z = {n: (v + sum(z.get(m, 0.) for m, _ in graph[n]) / max(1, len(graph[n]))) / 2 for n, v in z.items()}
    return runs, z, mouth, ways


def ashore(rows):
    """Leaves out tunnels in Johor. One below the sea stays, because it comes up on land."""
    _, s = unpack(OUT_LAND.read_bytes())
    xy, n = s["a_xy"].reshape(-1, 2).astype(float), s["a_n"].astype(int)
    end, first, polygons = np.cumsum(n), 0, []
    for kind, rings in zip(s["a_kind"], s["a_rings"].astype(int)):
        parts = [xy[end[r] - n[r]:end[r]] for r in range(first, first + rings)]
        first += rings
        if kind == 0:
            polygons.append(shapely.Polygon(parts[0], parts[1:]))
    land, parent = shapely.union_all(shapely.make_valid(polygons)), {}

    def root(a):
        while parent.setdefault(a, a) != a:
            a = parent[a]
        return a
    for r in rows:
        parent[root(key(r["xy"][0]))] = root(key(r["xy"][-1]))
    near = shapely.dwithin(land, shapely.points([r["xy"][0] for r in rows]), 15) | shapely.dwithin(land, shapely.points([r["xy"][-1] for r in rows]), 15)
    good = {root(key(r["xy"][0])) for r, ok in zip(rows, near) if ok}
    return [r for r in rows if root(key(r["xy"][0])) in good]


def rounded(lines, half):
    """The ground covered by roads: square at loose ends, without notches at bends and joints."""
    ends = collections.Counter(key(c) for g in lines for c in (g.coords[0], g.coords[-1]))
    inner = [shapely.Point(g.coords[k]).buffer(h - .02, quad_segs=6) for g, h in zip(lines, half) for k in (0, -1) if ends[key(g.coords[k])] > 1]
    return shapely.union_all([*shapely.buffer(np.array(lines, object), np.array(half), cap_style="flat", join_style="round", quad_segs=6), *inner])


def main():
    ps = sort()
    runs, z, mouth, ways = sink(ps)
    rows = []
    for p, (xy, ids) in zip(ps, runs):
        if p.get("skip"):
            continue
        d = np.array([z.get(n, 0.) if p["cover"] != HALL_ else 0. for n in ids])
        if p["cover"] == RAMP_:
            on = d > .02
            on = on | np.r_[on[1:], False] | np.r_[False, on[:-1]]
            edge = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0]))
            rows += [dict(p, xy=xy[a:b], d=d[a:b]) for a, b in zip(edge[::2], edge[1::2]) if b - a > 1]
        else:
            rows.append(dict(p, xy=xy, d=d))
    rows = ashore(rows)
    for r in rows:
        r["geom"] = shapely.LineString(r["xy"])
    kinds = [[r for r in rows if r["cover"] == k] for k in (RAMP_, TUNNEL, HALL_)]
    area = [rounded([r["geom"] for r in k], [r["half"] for r in k]) for k in kinds]
    # Roads that stay at street level beside a ramp keep their surface
    sunk = STRtree([r["geom"] for r in kinds[RAMP_]])
    beside = []
    for p, (xy, ids) in zip(ps, runs):
        if p["cover"] == RAMP_ and not p.get("skip") and p["level"] <= 0 and max(z.get(n, 0) for n in ids) < .02 and len(sunk.query(p["geom"], predicate="dwithin", distance=20)):
            beside.append(shapely.buffer(p["geom"], p["width"] / 2 * .85, cap_style="flat"))
    keep = shapely.union_all(shapely.buffer(np.array([r["geom"] for r in kinds[RAMP_]], object), 3, cap_style="flat"))
    area[RAMP_] = shapely.difference(area[RAMP_], shapely.difference(shapely.union_all(beside), keep))
    area[RAMP_] = shapely.difference(area[RAMP_], area[TUNNEL])

    # Doorways: where a covered stretch meets the open road
    doors = []
    where = collections.defaultdict(list)
    for r in rows:
        for k in (0, -1):
            where[key(r["xy"][k])].append((r, k))
    for n, s in where.items():
        inside = [(r, k) for r, k in s if r["cover"] != RAMP_]
        if not inside or len(inside) == len(ways[n]) and len(ways[n]) > 1:
            continue
        if len(ways[n]) == 1 and inside[0][0]["cover"] == TUNNEL:
            continue        # the mapped tunnel just ends, as in a car park
        r, k = max(inside, key=lambda q: q[0]["half"])
        a, b = (r["xy"][0], r["xy"][1]) if k == 0 else (r["xy"][-1], r["xy"][-2])
        out = (a - b) / max(np.hypot(*(a - b)), 1e-6)
        doors.append((a, out, r["half"], r["d"][k], r["cover"]))
    gate = shapely.union_all([shapely.LineString([a - np.array([-o[1], o[0]]) * (h + .3), a + np.array([-o[1], o[0]]) * (h + .3)]).buffer(.4, cap_style="flat") for a, o, h, *_ in doors])

    s = collections.defaultdict(list)
    for r in rows:
        s["l_xy"].append(np.rint(r["xy"] * 10).astype(int).ravel())
        s["l_down"].append(np.rint(r["d"] * 50).astype(int))
        s["l_n"].append(len(r["xy"]))
        s["l_half"].append(round(r["half"] * 10))
        s["l_cover"].append(r["cover"])
    # Walls, with the depth of the nearest road
    for kind in (RAMP_, TUNNEL, HALL_):
        pts = np.concatenate([r["xy"] for r in kinds[kind]])
        deep, tree = np.concatenate([r["d"] for r in kinds[kind]]), STRtree(shapely.points(pts))
        edge = shapely.difference(shapely.boundary(area[kind]), gate)
        for other in (RAMP_, TUNNEL, HALL_):
            if other != kind:
                edge = shapely.difference(edge, shapely.buffer(area[other], .12))
        for g in shapely.get_parts(shapely.line_merge(edge) if edge.geom_type == "MultiLineString" else edge):
            if g.length < .4:
                continue
            xy = shapely.get_coordinates(shapely.segmentize(g.simplify(.08), 8))
            d = deep[tree.nearest(shapely.points(xy))]
            if kind == RAMP_ and d.max() < .05:
                continue
            m = shapely.line_interpolate_point(g, .5, normalized=True)
            i = max(1, int(np.argmin(shapely.distance(shapely.linestrings(np.stack([xy[:-1], xy[1:]], 1)), m))) + 1)
            t = xy[i] - xy[i - 1]
            if not shapely.contains(area[kind], shapely.Point(m.x - t[1] / np.hypot(*t) * .15, m.y + t[0] / np.hypot(*t) * .15)):
                xy, d = xy[::-1], d[::-1]        # the road is on the left of every wall
            s["w_xy"].append(np.rint(xy * 20).astype(int).ravel())
            s["w_down"].append(np.rint(d * 50).astype(int))
            s["w_n"].append(len(xy))
            s["w_cover"].append(kind)
    for g in shapely.get_parts(area[RAMP_]):
        g = shapely.segmentize(g.simplify(.08), 20)
        for i, ring in enumerate([g.exterior, *g.interiors]):
            xy = np.asarray(ring.coords)[:-1]
            s["o_xy"].append(np.rint(xy * 20).astype(int).ravel())
            s["o_n"].append(len(xy))
            s["o_hole"].append(int(i > 0))
    cat = lambda k: np.concatenate(s[k])
    extra = {"roads.bin": {
        "l_xy": ("i4", cat("l_xy")), "l_down": ("u2", cat("l_down")), "l_n": ("u2", s["l_n"]), "l_half": ("u1", s["l_half"]), "l_cover": ("u1", s["l_cover"]),
        "w_xy": ("i4", cat("w_xy")), "w_down": ("u2", cat("w_down")), "w_n": ("u2", s["w_n"]), "w_cover": ("u1", s["w_cover"]),
        "o_xy": ("i4", cat("o_xy")), "o_n": ("u2", s["o_n"]), "o_hole": ("u1", s["o_hole"])}}
    at, out = np.array([d[0] for d in doors]), np.array([d[1] for d in doors])
    low = np.array([d[3] for d in doors])
    km = {k: round(sum(r["geom"].length for r in kinds[k]) / 1000, 1) for k in (RAMP_, TUNNEL, HALL_)}
    print("km", km, "doors", len(doors), "below street", int(np.sum(low > HIGH)), "part way", int(np.sum((low > .3) & (low <= HIGH))), "level", int(np.sum(low <= .3)))
    lta = "https://www.lta.gov.sg/content/ltagov/en/getting_around/public_transport/bus_network.html"
    publish("tunnels", "Road tunnels", at, heading=np.arctan2(out[:, 0], out[:, 1]) % (2 * np.pi), kind=[d[4] for d in doors],
            items={"d_half": ("u1", [round(d[2] * 10) for d in doors]), "d_down": ("u2", np.rint(low * 50).astype(int))}, extra=extra,
            measured="where roads run in tunnels and through buildings, and where they come out",
            estimated="how deep they lie, their ramps, walls, roofs and lamps, and the inside of bus interchanges",
            sources=[OSM],
            checks=[dict(name="Boon Lay Bus Interchange", lat=1.33932, lon=103.70556, within=200, url=lta),
                    dict(name="Bedok Bus Interchange", lat=1.32472, lon=103.92917, within=200, url=lta),
                    dict(name="Woodlands Bus Interchange", lat=1.43722, lon=103.78639, within=250, url=lta)])


if __name__ == "__main__":
    main()
