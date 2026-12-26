"""Overhead bridges, footbridges and boardwalks. Usage: python pipeline/city/walkways.py

Lines, stairs and roofs come from OpenStreetMap. It does not record heights, so those follow rules, given in docs/city/walkways.md.
"""
import collections
import json

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely.geometry import LineString, Point
from shapely.ops import substring

from common import publish
from config import BOAT_AREAS, OUT, ROOT, TILE_M
from container import unpack
from heights_at import ground as ground_level
from mapped import HALF_WIDTH, OSM, drawn, layer, roads, settle
from space import STREET, Space, polygons
from spans import items, spans
from waters import published

OVER_ROAD, OVER_BOATS, LOW = 6.1, 4.8, .45      # metres from the ground, or the water, to the deck
STOREY = 6.0                                    # one more level: over a flyover
TOUCH = .6
WIDE = {"cycleway": 3.4, "pedestrian": 4.0, "steps": 2.2, "footway": 2.6, "path": 2.0}
BROAD = {"Cavenagh Bridge": 7.0, "Henderson Waves Bridge": 6.0}               # old road bridges that only people on foot use now, and one wide footbridge
STRAIGHT = {"Henderson Waves Bridge"}                  # crosses a valley from bank to bank in one line, and brings its own piers (src/engine/civic.ts)
SKIP = {"helix": 170}                           # landmarks that are drawn by hand, with metres around them
ELSEWHERE = {"Fort Siloso Skywalk"}             # bridges that another part draws: city/sentosa.py
ROOF, STAIRS, GREEN, OPEN = 1, 2, 4, 8          # bits of p_kind. OPEN has no railing
MOUTH = 128                                     # the same: no railing on the left, where a ramp joins
FLUSH, WET = .1, 4                              # a path that the map runs over water without a bridge: its deck, and the shortest one drawn
BESIDE = 14                                     # a footway this near to a road bridge, all along it, is part of that bridge
APPROACH = 64                                   # a slope on the path that leads to a bridge, where the bridge itself has no room to come down
GENTLE, STEEPEST = 14, 6                        # metres of such a slope for each metre up: what it gets where there is room, and the least
FOLD = 9                                        # metres between the two halves of a ramp that turns back beside itself, at the most
JOINS = 2.6                                     # no railing this near to another such path
MARINA = next(a["box"] for a in BOAT_AREAS if a["id"] == "marina")
# Positions from Wikipedia and Wikidata, not from the map data
PLACES = [("Alexandra Arch", 1.27614, 103.80294), ("Cavenagh Bridge", 1.28657, 103.85237), ("Jubilee Bridge", 1.28822, 103.85389),
          ("Punggol Waterway Kelong Bridge", 1.41222, 103.90449), ("Henderson Waves", 1.27597, 103.81533)]


HEAD = 4.2                                      # lower than this, a stair or a ramp is in the way of traffic
STEEP = 7.5                                     # metres of stair for one level, at the least


def flags(r, name):
    return [tuple(f["between"] or (0, 1)) for f in r["road_flags"] or [] if name in f["values"]]


def level(r, a, b):
    for v in r["level_rules"] or []:
        s, e = v["between"] or (0, 1)
        if s <= (a + b) / 2 <= e:
            return v["value"]
    return 0


def ponds():
    """Open water. Drains and streams known only as a line are left out: the verge or the pavement of a road usually covers those."""
    return np.array([shapely.make_valid(r["shape"]) for r in layer("water", ["class", "subtype"]) if "Polygon" in r["shape"].geom_type
                     and r["subtype"] not in ("ocean", "physical") and r["class"] not in ("swimming_pool", "reflecting_pool", "wastewater", "fountain")], object)


def roadside():
    """Everything that the street files draw over the water: asphalt, pavements, verges and islands, but not the mapped footpaths."""
    out = []
    for f in (OUT / "streets").glob("*_*.bin"):
        _, s = unpack(f.read_bytes())
        mid = (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        for k in "ap":
            g = polygons(s[f"{k}_xy"].reshape(-1, 2) / STREET, s[f"{k}_n"], s[f"{k}_rings"], mid)
            out += list(shapely.make_valid(g if k == "a" else g[~np.isin(s["p_kind"], (0, 5))]))
    return np.array(out, object)


def boardwalks(rows, bridges):
    """[(line, width)] where a path crosses open water and no bridge is recorded. Meeting paths are cut at the junction."""
    water, land = ponds(), roadside()
    land_tree, tree, have = shapely.STRtree(land), shapely.STRtree(water), shapely.STRtree(bridges)
    found, wide = [], []
    for r in rows:
        g = r["shape"]
        near = tree.query(g, predicate="intersects")
        if r["class"] == "steps" or not len(near) or any(flags(r, k) for k in ("is_tunnel", "is_indoor", "is_abandoned", "is_under_construction")) or level(r, 0, 1) < 0:
            continue
        g = g.intersection(shapely.union_all(water[near]).buffer(1))
        dry = land_tree.query(g, predicate="intersects")
        if len(dry):
            g = g.difference(shapely.union_all(land[dry]))
        over = have.query(g, predicate="dwithin", distance=1.5)
        if len(over):
            g = g.difference(shapely.union_all([bridges[i].buffer(1.5) for i in over]))
        for p in shapely.get_parts(g):
            if p.geom_type == "LineString" and p.length > .3:
                found.append(p); wide.append(WIDE[r["class"]])
    source, boats = shapely.STRtree(found), list(published().values())
    out, closed = [], []
    for g in shapely.get_parts(shapely.line_merge(shapely.union_all(found))):
        if g.length >= WET + 2:
            # Boats sail here, so the path in the map is wrong or gone, and a deck would be in their way
            if any(b.at(shapely.get_coordinates(g.segmentize(4))).max() > .5 for b in boats):
                closed.append(g)
                continue
            i = source.query(g.interpolate(.5, normalized=True), predicate="dwithin", distance=.05)
            out.append((g, max((wide[k] for k in i), default=2.6)))
    print("left out on water that boats use:", [(round(g.length), *map(round, g.centroid.coords[0])) for g in closed])
    return out


def road_decks():
    """Tells how high the deck of the road bridge beside a line is at its middle, or 0 where the road has none."""
    _, s = unpack((OUT / "decks.bin").read_bytes())
    at = s["d_xy"].reshape(-1, 2) / 10
    up, tree = s["d_lift"] / 100, shapely.STRtree(shapely.points(at))

    def decked(g):
        i = tree.query(g.interpolate(.5, normalized=True), predicate="dwithin", distance=BESIDE + 6)
        return round(float(up[i].max()), 1) if len(i) else 0
    return decked


def dry_run(space, at, run, top, least):
    """The longest stair or ramp, up to `run` metres, that is not in the way on a road. `at` gives points for distances from the top, a list for each."""
    d = np.arange(.25, run + .01, .5)
    points = [(k, q) for k in d for q in at(k)]
    if not points:
        return run
    where = np.array([k for k, _ in points])
    wet = where[space.road(np.array([q for _, q in points]), .8)]
    for r in np.arange(run, least - .01, -.5):
        if not ((wet < r) & (top * (1 - wet / r) < HEAD)).any():
            return r
    return None


def trail(at, back, ground, tree, far):
    """The path that goes on from the end of a bridge, as straight as it can, for up to `far` metres. `back` is a point on the bridge."""
    line, used = [np.array(back, float), np.array(at, float)], set()
    long = 0
    while long < far:
        way = line[-1] - line[-2]
        best = None
        for i in tree.query(Point(line[-1]), predicate="dwithin", distance=TOUCH):
            if i in used or ground[i].length < .3:
                continue
            g = ground[i]
            s = g.project(Point(line[-1]))
            for part in (substring(g, s, g.length), substring(g, s, 0)):
                if part.geom_type != "LineString" or part.length < .3:
                    continue
                ahead = np.array(part.interpolate(min(3, part.length)).coords[0]) - line[-1]
                straight = ahead @ way / (np.hypot(*ahead) * np.hypot(*way) or 1)
                if straight > .5 and (best is None or straight > best[0]):
                    best = straight, i, part
        if best is None:
            break
        used.add(best[1])
        more = np.array(best[2].coords)
        long += best[2].length
        line += list(more[1:] if np.hypot(*(more[0] - line[-1])) < TOUCH else more)
    return substring(LineString(line[1:]), 0, far) if long > .3 else None


def approach(space, at, back, top, ground, tree, crossed):
    """The line of a slope from the end of a bridge down along its path, or None where a road or a building leaves no room.
    `crossed` tells for points whether they are on a mapped road."""
    g = trail(at, back, ground, tree, top * GENTLE)
    if g is None or not g.is_simple:
        return None
    d = np.arange(.5, g.length, .5)
    hit = d[space.built(shapely.get_coordinates(g.interpolate(d)), 1.)] if len(d) else d
    room = min([g.length, *(hit[:1] - 1)])
    if room < top * STEEPEST:
        return None
    wet = d[crossed(g.interpolate(d))]
    for far in np.arange(room, top * STEEPEST - .01, -.5):
        run = dry_run(space, lambda x: [g.interpolate(x).coords[0]], far, top, top * STEEPEST)
        if run is None:
            return None
        if run == far and not ((wet < far) & (top * (1 - wet / far) < HEAD)).any():
            return substring(g, 0, far)
    return None


def folded(at, first, ground, tree, far):
    """True for a path that leaves the side of a bridge and comes back beside itself. That is how ramps for wheelchairs and bicycles are built."""
    g = trail(at, at - first, ground, tree, far)
    if g is None:
        return False
    d = np.arange(0, g.length - 1, 1.)
    p, q = (shapely.get_coordinates(g.interpolate(d + o)) for o in (0, 1))
    back = (q - p) @ first < -.9
    return bool((back & (np.abs((p - at) @ [first[1], -first[0]]) < FOLD)).sum() > 8)


def opened(s, at, first, half):
    """A span of a bridge in up to three pieces, [(span, MOUTH or 0)], with the railing open where a ramp leaves in the direction `first`. None if that is elsewhere."""
    mid, v, za, zb, ja, jb = s
    long = np.hypot(*v)
    way = v / long
    x, off = (at - mid) @ way, (at - mid) @ [-way[1], way[0]]
    a, b = max(-long, x - WIDE["path"] / 2 - .1), min(long, x + WIDE["path"] / 2 + .1)
    side = first @ [-way[1], way[0]]
    if b - a < .2 or abs(off) > half or abs(side) < .5:
        return None
    a, b = -long if a + long < .3 else a, long if long - b < .3 else b
    z = lambda t: za + (zb - za) * (t / long + 1) / 2
    part = lambda p, q: (mid + way * (p + q) / 2, way * (q - p) / 2, z(p), z(q), ja if p == -long else 0., jb if q == long else 0.)
    m, h, *zs, j0, j1 = part(a, b)
    door = (m, h, *zs, j0, j1) if side > 0 else (m, -h, zs[1], zs[0], -j1, -j0)
    return [(door, MOUTH)] + [(part(p, q), 0) for p, q in ((-long, a), (b, long)) if q - p > .01]


def turned(space, start, heading, top, high):
    """A straight flight from the same landing that ends beside the road, as near to the mapped direction as there is room."""
    for length in (11., 9., STEEP):
        d = np.arange(.5, length + .1, .5)
        for a in sorted(np.arange(-165, 181, 15), key=abs):
            h = heading + np.radians(a)
            q = start + d[:, None] * [np.sin(h), np.cos(h)]
            low = top * (1 - d / length) < HEAD
            if space.road(q[low], 1.).any() or space.built(q, 1.1).any() or len(high.query(shapely.points(q[d > 3]), predicate="dwithin", distance=2.3)[0]):
                continue
            return LineString([start, q[-1]])
    return None


def main():
    space = Space()
    rows = layer("segment", ["class", "names", "road_flags", "level_rules", "sources"], lambda t: pc.is_in(t["class"], pa.array(list(WIDE))))
    water = [w["shape"] for w in layer("water", ["class", "subtype"]) if w["shape"].geom_type != "Point"]
    wet = shapely.STRtree(water)
    lines, road_tree = roads()
    tunnels = {i for i, r in enumerate(lines) if flags(r, "is_tunnel")}
    marks = {m["id"]: Point(m["x"], m["y"]) for m in json.loads((ROOT / "public" / "data" / "index.json").read_text())["landmarks"]}
    skip = shapely.union_all([marks[k].buffer(r) for k, r in SKIP.items()])

    # Jet bridges at the airport are mapped as footways too. The airport part draws those
    way = lambda r: {s["record_id"].split("@")[0] for s in r["sources"] if s["record_id"]}
    jets = {w for r in layer("infrastructure", ["class", "source_tags", "sources"], lambda t: pc.equal(t["class"], "bridge"))
            if "jet_bridge" in dict(r["source_tags"] or []).values() for w in way(r)}
    pieces, steps, ground, covered = [], [], [], []
    for r in rows:
        if way(r) & jets or (r["names"] or {}).get("primary") in ELSEWHERE:
            continue
        bridge = flags(r, "is_bridge")
        roofed = flags(r, "is_covered")
        for a, b in bridge:
            g = substring(r["shape"], a, b, normalized=True)
            if g.length > 1 and not g.intersects(skip) and drawn(g.centroid, 400):
                (steps if r["class"] == "steps" else pieces).append(dict(shape=g, cls=r["class"], wide=BROAD.get((r["names"] or {}).get("primary"), WIDE[r["class"]]), straight=(r["names"] or {}).get("primary") in STRAIGHT, roof=any(s < (a + b) / 2 < e for s, e in roofed), level=level(r, a, b)))
        if r["class"] == "steps" and not bridge and not flags(r, "is_tunnel"):
            steps.append(dict(shape=r["shape"], cls="steps", roof=bool(roofed), level=0))
        elif not bridge:
            ground.append(r["shape"])
            covered.append(bool(roofed))
        else:                                    # the parts between the bridges
            at = 0
            for a, b in sorted(bridge) + [(1, 1)]:
                if a > at + 1e-6:
                    ground.append(substring(r["shape"], at, a, normalized=True))
                at = max(at, b)
    ground_tree, tree = shapely.STRtree(ground), shapely.STRtree([p["shape"] for p in pieces])
    step_tree = shapely.STRtree([s["shape"] for s in steps])

    decked = road_decks()

    # ---- what each piece passes over
    for p in pieces:
        g = p["shape"]
        under = [i for i in road_tree.query(g, predicate="intersects") if i not in tunnels]
        # A bridge at the same or a lower level than the road runs beside or below it
        over = [i for i in under if not flags(lines[i], "is_bridge") or level(lines[i], 0, 1) < p["level"] and p["level"] > 1]
        p["high"] = OVER_ROAD + (STOREY if p["level"] > 1 and any(flags(lines[i], "is_bridge") for i in over) else 0) if over else 0
        soak = shapely.union_all([water[i].intersection(g) for i in wet.query(g, predicate="intersects")]) if len(wet.query(g, predicate="intersects")) else LineString()
        c = g.centroid
        p["boats"] = soak.length > 10 and MARINA[0] < c.x < MARINA[2] and MARINA[1] < c.y < MARINA[3]
        p["wet"] = soak.length > 0
    i, j = tree.query([p["shape"] for p in pieces], predicate="dwithin", distance=TOUCH)
    n, group = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(len(pieces),) * 2), directed=False)
    for k in range(n):
        ps = [pieces[q] for q in np.flatnonzero(group == k)]
        top = max(p["high"] for p in ps)
        indoor = any(drawn(Point(p["shape"].coords[e]), 1.5) for p in ps for e in (0, -1))
        for p in ps:
            p["group"] = k
            # Beside a road bridge that is drawn hardly higher than its banks, a footway lies as low as the road
            along = p["shape"].interpolate([.1, .5, .9], normalized=True)
            road = space.road(shapely.get_coordinates(along), BESIDE).all() or any(flags(lines[i], "is_bridge") and shapely.distance(lines[i]["shape"], along).max() < BESIDE for i in road_tree.query(p["shape"].buffer(BESIDE)))
            if p["boats"] and not p["high"] and road and decked(p["shape"]) < 2:
                print("beside a low road bridge:", p["cls"], round(p["shape"].length), [round(v) for v in p["shape"].centroid.coords[0]])
                p["top"] = LOW
                continue
            # Links between buildings that cross no road still hang one floor up
            p["top"] = p["high"] or top or (OVER_BOATS if any(q["boats"] for q in ps) else OVER_ROAD - 1 if not any(q["wet"] for q in ps) and (p["roof"] or indoor) else LOW)

    def clear_run(g, far):
        """Metres from an end of a line to the first carriageway."""
        near = [(lines[i]["shape"], HALF_WIDTH[lines[i]["class"]]) for i in road_tree.query(g.buffer(16)) if i not in tunnels]
        for d in np.arange(0, g.length, 1.):
            at = g.interpolate(g.length - d if far else d)
            if any(s.distance(at) < h for s, h in near) or space.road(np.array(at.coords), .8)[0]:
                return d
        return g.length * .42

    def onward(g, e, top):
        """The slope beyond one end of a bridge, if there is room for one."""
        back = min(3, g.length / 2)
        return approach(space, np.array(g.coords[e]), g.interpolate(back if e == 0 else g.length - back).coords[0], top, ground, ground_tree, crossed)

    def crossed(points):
        i, j = road_tree.query(points, predicate="dwithin", distance=8)
        out = np.zeros(len(points), bool)
        for a, b in zip(i, j):
            out[a] |= b not in tunnels and lines[b]["shape"].distance(points[a]) < HALF_WIDTH[lines[b]["class"]] + .8
        return out

    def ends(p):
        """Height at both ends, and how far from each end the full height is reached."""
        g, out = p["shape"], []
        for e, far in ((0, False), (-1, True)):
            at = Point(g.coords[e])
            next_ = [pieces[q] for q in tree.query(at, predicate="dwithin", distance=TOUCH) if pieces[q] is not p]
            stairs = len(step_tree.query(at, predicate="dwithin", distance=TOUCH)) > 0
            if p["top"] <= LOW:
                out.append((LOW, 0, False))
            elif stairs or next_ or drawn(at, 3):
                out.append((p["top"], 0, False))
            else:
                # Runs down to the path as a ramp if there is room before the road, or else ends at a lift and stairs
                room = clear_run(g, far)
                on_path = len(ground_tree.query(at, predicate="dwithin", distance=TOUCH)) > 0
                steep = room < p["top"] * STEEPEST and p["cls"] in ("cycleway", "path")
                if on_path and room > p["top"] * 2.6 and not (steep and onward(g, e, p["top"])):
                    out.append((.1, min(room, p["top"] * 14), False))
                else:
                    out.append((p["top"], 0, on_path and p["top"] > 3))
        return out

    span_rows, kinds, widths, towers, lifts = [], [], [], [], collections.Counter()
    slopes = []                                 # lines from the bridge down, and the height they start at

    def put(g, z, breaks, step, wide, kind):
        """Everything outside buildings."""
        block = drawn(g)
        block = [o for o in block if o.intersection(g.buffer(3.5)).area < .7 * o.area]
        rest = g.difference(shapely.union_all(block)) if block else g
        for part in shapely.get_parts(rest):
            if part.geom_type != "LineString" or part.length < .5:
                continue
            base = g.project(Point(part.coords[0]))
            back = g.project(Point(part.interpolate(min(.4, part.length / 2)).coords[0])) < base
            f = (lambda t, b=base: z(b - t)) if back else (lambda t, b=base: z(b + t))
            for s in spans(part.coords, f, step, [abs(b - base) for b in breaks]):
                span_rows.append(s); kinds.append(kind); widths.append(wide * 10)

    def off_road(g):
        """The parts of a low deck that are not on the drawn road."""
        d = np.arange(.25, g.length, .5)
        on = space.road(shapely.get_coordinates(g.interpolate(d)), .5) if len(d) else np.zeros(0, bool)
        return g.difference(shapely.union_all(shapely.points(shapely.get_coordinates(g.interpolate(d[on])))).buffer(.3)) if on.any() else g

    replaces, land = {}, ground_level()
    for p in pieces:
        g, top = p["shape"], p["top"]
        (za, ra, ta), (zb, rb, tb) = ends(p)
        L = g.length
        if ra + rb > L:
            ra, rb = ra * L / (ra + rb), rb * L / (ra + rb)
        z = lambda t, za=za, zb=zb, ra=ra, rb=rb, L=L, top=top: za + (top - za) * t / ra if t < ra - 1e-3 else zb + (top - zb) * max(0, L - t) / rb if L - t < rb - 1e-3 else top
        if p["straight"]:
            # An end without stairs comes in level with its path
            za, zb = (.1 if flag else v for v, flag in ((za, ta), (zb, tb)))
            # and starts beyond a narrow lane that it would cross on the ground
            first = max((t + 1 for t in np.arange(0, 20, .5) if space.road(np.array(g.interpolate(t).coords), .5)[0]), default=0)
            g = substring(g, first, L)
            L = g.length
            low, far = land(np.array([g.coords[0], g.coords[-1]])) + (za, zb)
            z = lambda t, g=g, L=L: max(.05, low + (far - low) * t / L - land(np.array(g.interpolate(t).coords))[0])
            put(g, z, [], 5, p["wide"], 0)
            continue
        kind = (ROOF if p["roof"] else 0) | (GREEN if p["high"] and not p["cls"] == "cycleway" else 0)
        if top > LOW:
            put(g, z, [ra, L - rb], 12, p["wide"], kind)
        else:
            for q in shapely.get_parts(off_road(g)):
                if q.length > .5:
                    put(q, lambda t: LOW, [], 12, p["wide"], kind)
        for flag, e in ((ta, 0), (tb, -1)):
            at = np.array(g.coords[e])
            if flag and p["cls"] in ("cycleway", "path"):
                down = onward(g, e, top)
                lifts["slopes" if down else "no room for a slope"] += 1
                if down:
                    slopes.append((down, top))
                    put(down, lambda t, far=down.length: max(.05, top * (1 - t / far)), [], 12, p["wide"], APPROACH)
                    continue
            if flag and not any(np.hypot(*(at - t[0])) < 6 for t in towers) and not any(lines[i]["shape"].distance(Point(at)) < HALF_WIDTH[lines[i]["class"]] - 1 for i in road_tree.query(Point(at).buffer(20))):
                v = at - np.array(g.interpolate(3).coords[0] if e == 0 else g.interpolate(L - 3).coords[0])
                towers.append((at + v / (np.hypot(*v) or 1) * 1.4, np.arctan2(*v) % (2 * np.pi), top))
        for o in drawn(g):
            if o.area < 900 and o.intersection(g.buffer(3.5)).area >= .7 * o.area:
                q = o.representative_point()
                replaces[(round(q.x, 1), round(q.y, 1))] = 1

    # ---- ramps that leave a bridge at its side or its end and turn back beside themselves
    ramps, doors = [], []
    for k, g in enumerate(ground):
        for e in (0, -1):
            at = np.array(g.coords[e])
            on = [pieces[q] for q in tree.query(Point(at), predicate="dwithin", distance=TOUCH)]
            top = max((p["top"] for p in on), default=0)
            if top < 3 or any(np.hypot(*(at - a)) < 3 for a in ramps):
                continue
            first = np.array(g.interpolate(min(3, g.length / 2) if e == 0 else g.length - min(3, g.length / 2)).coords[0]) - at
            first /= np.hypot(*first) or 1
            if not folded(at, first, ground, ground_tree, 3 * top * GENTLE):
                continue
            down = approach(space, at, at - first, top, ground, ground_tree, crossed)
            lifts["folded ramps" if down else "no room for a folded ramp"] += 1
            if down:
                ramps.append(at)
                slopes.append((down, top))
                half = max(WIDE[p["cls"]] for p in on) / 2
                doors.append((at, first, half))
                z = lambda t, far=down.length, top=top: max(.05, top * (1 - t / far))
                # On the deck of the bridge it has no railing of its own
                put(substring(down, 0, half), z, [], 12, WIDE["path"], APPROACH | OPEN)
                put(substring(down, half, down.length), lambda t, z=z, half=half: z(t + half), [], 12, WIDE["path"], APPROACH | (ROOF if covered[k] else 0))

    for k in range(len(span_rows)):
        for at, first, half in doors:
            if not kinds[k] & (STAIRS | APPROACH | MOUTH) and np.hypot(*(at - span_rows[k][0])) < 20 and (cut := opened(span_rows[k], at, first, half)):
                span_rows[k], kinds[k] = cut[0][0], kinds[k] | cut[0][1]
                for s, bit in cut[1:]:
                    span_rows.append(s); kinds.append(kinds[k] & ~MOUTH | bit); widths.append(widths[k])

    # ---- low decks where a path runs over water. They lie almost on it, because riders and walkers keep to the ground there
    decks = boardwalks(rows, [p["shape"] for p in pieces])
    deck_tree = shapely.STRtree([g for g, _ in decks])
    before = len(span_rows)
    for k, (g, wide) in enumerate(decks):
        others = [decks[i][0] for i in deck_tree.query(g, predicate="dwithin", distance=JOINS) if i != k]
        joins = g.intersection(shapely.union_all([o.buffer(JOINS) for o in others])) if others else LineString()
        for kind, part in ((OPEN, joins), (0, g.difference(joins))):
            for q in shapely.get_parts(shapely.line_merge(part) if part.geom_type == "MultiLineString" else part):
                if q.geom_type == "LineString" and q.length > .3:
                    put(q.simplify(.1), lambda t: FLUSH, [], 12, wide, kind)
    print(len(decks), "low decks over water,", round(sum(g.length for g, _ in decks) / 1000, 1), "km,", len(span_rows) - before, "items; longest", [(round(g.length), *map(round, g.centroid.coords[0])) for g, _ in sorted(decks, key=lambda d: -d[0].length)[:8]])
    # ---- stairs: from the bridge they touch down to the ground, through every flight and landing that follows
    high = [p for p in pieces if p["top"] > 2]
    high_tree = shapely.STRtree([p["shape"] for p in high])
    link = [s["shape"] for s in steps] + [g for g in ground if g.length < 6]
    lt = shapely.STRtree(link)
    done = set()
    for i0, s in enumerate(steps):
        starts = [(e, high[h]["top"]) for e in (0, -1) for h in high_tree.query(Point(s["shape"].coords[e]), predicate="dwithin", distance=TOUCH)]
        if not starts or i0 in done:
            continue
        e, top = starts[0]
        run, seen, queue = 0, {}, [(i0, e, 0.0)]
        while queue:
            k, e, d = queue.pop(0)
            if k in seen or len(seen) > 14:
                continue
            seen[k] = (e, d)
            g = link[k]
            run = max(run, d + g.length)
            far = Point(g.coords[-1 if e == 0 else 0])
            for m in lt.query(far, predicate="dwithin", distance=.3):
                if m not in seen and not len(high_tree.query(Point(link[m].coords[0]), predicate="dwithin", distance=TOUCH)) and not len(high_tree.query(Point(link[m].coords[-1]), predicate="dwithin", distance=TOUCH)):
                    queue.append((m, 0 if Point(link[m].coords[0]).distance(far) < .3 else -1, d + g.length))
        # Both ends on a bridge: a flight between two levels, or a bridge mapped as steps
        both = {h for e, h in starts}
        flat = {e for e, _ in starts} == {0, -1}
        done |= {k for k in seen if k < len(steps)}
        lifts["flights"] += 1
        if not flat:
            along = lambda x: [link[k].interpolate(x - d if e == 0 else link[k].length - x + d).coords[0] for k, (e, d) in seen.items() if d <= x <= d + link[k].length]
            fits, aside = dry_run(space, along, run, top, STEEP), (0., 0.)
            if fits is None:
                # A step aside, still on the same landing
                for by, a in ((by, a) for by in (.6, 1.2) for a in np.arange(0, 2 * np.pi, np.pi / 6)):
                    aside = (by * np.sin(a), by * np.cos(a))
                    fits = dry_run(space, lambda x: np.add(along(x), aside) if along(x) else [], run, top, STEEP)
                    if fits is not None:
                        lifts["moved aside"] += 1
                        break
            if fits is None:
                a, b = np.array(along(.01)[0]), np.array(along(min(run, 3.))[0])
                g = turned(space, a, np.arctan2(*(b - a)), top, high_tree)
                lifts["turned" if g else "no room"] += 1
                if g:
                    put(g, lambda t, L=g.length: max(.05, top * (1 - t / L)), [], 30, 2.2, STAIRS | (ROOF if s["roof"] else 0))
                else:
                    towers.append((a, np.arctan2(*(b - a)) % (2 * np.pi), top))
                continue
            lifts["shortened"] += int(fits < run)
            run = fits
        for k, (e, d) in seen.items():
            g = link[k]
            if d >= run - .3:
                continue
            if not flat:
                g = shapely.transform(g, lambda c: c + aside)
            if d + g.length > run + .01:
                g = substring(g, 0, run - d) if e == 0 else substring(g, g.length - run + d, g.length)
            f = (lambda t, tops=dict(starts), L=g.length: tops[0] + (tops[-1] - tops[0]) * t / L) if flat and k == i0 else \
                (lambda t, e=e, d=d, L=g.length: max(.05, top * (1 - (d + (t if e == 0 else L - t)) / run)))
            put(g, f, [], 30, 2.2, STAIRS | (ROOF if s["roof"] else 0))

    # ---- piers, never on a road
    carriage = shapely.STRtree([r["shape"] for r in lines])
    piers = []
    for p in high:
        if p["straight"]:
            continue
        g = p["shape"]
        (za, ra, _), (zb, rb, _) = ends(p)
        tries = np.arange(1.5, g.length - 1, 1.5)
        asphalt = space.road(shapely.get_coordinates(g.interpolate(tries)), .9) if len(tries) else []
        last = -99
        for t, wrong in zip(tries, asphalt):
            at = g.interpolate(t)
            if wrong or t - last < 14 or t < ra * .4 or g.length - t < rb * .4 or drawn(at, .5):
                continue
            near = [(lines[i]["shape"].distance(at), HALF_WIDTH[lines[i]["class"]]) for i in carriage.query(at.buffer(16)) if i not in tunnels]
            if any(d < h + .8 for d, h in near) or p["boats"] and any(water[i].contains(at) for i in wet.query(at)):
                continue
            z = za + (p["top"] - za) * t / ra if t < ra else zb + (p["top"] - zb) * (g.length - t) / rb if g.length - t < rb else p["top"]
            q = g.interpolate(t + .5)
            piers.append((np.array(at.coords[0]), np.arctan2(q.x - at.x, q.y - at.y) % (2 * np.pi), z))
            last = t
    for g, top in slopes:
        for t in np.arange(6, g.length * (1 - 2.2 / top), 12):
            at, q = g.interpolate(t), g.interpolate(t + .5)
            c = np.array(at.coords[0])
            if space.road(c[None], .9)[0] or crossed(np.array([at]))[0] or drawn(at, .5) or len(ground_tree.query(at, predicate="dwithin", distance=1.2)) > 1:
                continue
            piers.append((c, np.arctan2(q.x - at.x, q.y - at.y) % (2 * np.pi), top * (1 - t / g.length)))

    # A lift tower may stand a little aside, but not in the road
    at, good = settle([t[0] for t in towers], space, reach=2, road=1.6, wall=0)
    towers = [(q, *t[1:]) for q, ok, t in zip(at, good, towers) if ok]
    # One list of items: spans first, then piers and towers, told apart by the kind
    PIER, TOWER = 16, 32
    s = items(span_rows + [(xy, np.zeros(2), z, z, 0, 0) for xy, _, z in piers + towers])
    xy = [r[0] for r in span_rows] + [a for a, *_ in piers + towers]
    heading = [np.arctan2(*r[1]) % (2 * np.pi) for r in span_rows] + [h for _, h, _ in piers + towers]
    s["p_w"] = ("u1", np.r_[np.rint(widths), np.zeros(len(piers) + len(towers))])
    publish("walkways", "Overhead bridges", xy, heading=heading, kind=kinds + [PIER] * len(piers) + [TOWER] * len(towers), items=s, sources=[OSM],
            measured="the line of every bridge and stair, and which ones have a roof",
            estimated="heights, widths, railings, planters, piers, and the lift towers where no stairs are mapped",
            checks=[dict(name=n, lat=a, lon=o, within=120, url="https://en.wikipedia.org/wiki/" + n.replace(" ", "_")) for n, a, o in PLACES if "Punggol" not in n],
            replaces=list(replaces), stands="any")
    print(len(jets), "jet bridges left out")
    print(len(pieces), "bridge pieces in", n, "groups;", collections.Counter("road" if p["high"] else "boats" if p["top"] == OVER_BOATS else "raised" if p["top"] > 2 else "low" for p in pieces),
          "stairs and slopes", dict(lifts), "piers", len(piers), "towers", len(towers), "replaced", len(replaces), "km", round(sum(np.hypot(*r[1]) * 2 for r in span_rows) / 1000, 1))


if __name__ == "__main__":
    main()
