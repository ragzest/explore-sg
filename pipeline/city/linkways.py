"""Covered linkways: roofs over the footpaths between blocks, bus stops and stations. Usage: python pipeline/city/linkways.py"""
import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import shapely
from shapely.ops import substring

from common import publish
from mapped import HALF_WIDTH, OSM, drawn, layer, roads
from space import Space
from obstacles import CITY, tiles
from spans import UNIT, items, spans
from walkways import APPROACH

# MRT stations with covered walks to the blocks around them. Positions from Wikipedia, not from the map data
STATIONS = [("Tampines", 1.35253, 103.94530), ("Woodlands", 1.43701, 103.78648), ("Clementi", 1.31516, 103.76524), ("Punggol", 1.40531, 103.90238), ("Bishan", 1.35083, 103.84813)]
APART, WIDE = 3.6, 2.7        # metres between pairs of posts, and the width of the roof. src/city/linkways/index.ts has the same numbers
REACH = 12                    # metres a roof may span without a post
WALK = .9                     # metres to each side of the middle of any path that no post may stand in. A post is 1.03 m from the middle of its own
KERB = 16                     # metres from the middle of a public road that count as beside it
SHORTEST = 2.0      # metres left after cutting away buildings and roads


def flags(r, name):
    return [tuple(f["between"] or (0, 1)) for f in r["road_flags"] or [] if name in f["values"]]


def ramps():
    """Slopes up to bridges, as walkways.py laid them. They bring their own roof, which rises with them. So run this again after walkways.py."""
    out = []
    for mid, s in tiles(CITY / "walkways"):
        on = s["p_kind"] & APPROACH > 0
        at, v = s["p_xy"].reshape(-1, 2)[on] * UNIT + mid, np.column_stack([s["p_dx"], s["p_dy"]])[on] * UNIT
        out.append(np.stack([at - v, at + v], 1))
    return shapely.buffer(shapely.linestrings(np.concatenate(out)), 1.2)


def held(lines, space, lane_tree):
    """For each line, the stretches [(from, to)] longer than REACH where no post can stand on either side."""
    at = [np.arange(.5, g.length, 1.) for g in lines]
    n = np.array([len(a) for a in at])
    who, t = np.repeat(np.arange(len(lines)), n), np.concatenate(at)
    g = np.array(lines, object)[who]
    p, q = (shapely.get_coordinates(shapely.line_interpolate_point(g, v)) for v in (np.maximum(t - .3, 0), t + .3))
    d = (q - p) / np.maximum(np.hypot(*(q - p).T), 1e-6)[:, None]
    ok = np.zeros(len(t), bool)
    for o in (-1, 1):
        x = (p + q) / 2 + np.column_stack([-d[:, 1], d[:, 0]]) * o * (WIDE / 2 - .32)
        in_lane = np.zeros(len(t), bool)
        in_lane[lane_tree.query(shapely.points(x), predicate="dwithin", distance=3.4 - WIDE / 2)[0]] = True
        ok |= ~in_lane & ~space.road(x, .15)
    out, start = [], np.cumsum(n) - n
    for i, k in enumerate(n):
        bad = np.r_[False, ~ok[start[i]:start[i] + k], False].astype(int)
        a, b = np.flatnonzero(np.diff(bad) == 1), np.flatnonzero(np.diff(bad) == -1)
        out.append([(int(u), int(v)) for u, v in zip(a, b) if v - u > REACH])
    return out


def aside(lines, space, lane_tree):
    """A roof beside a road needs posts. Lines that would hang free move aside by up to 5 m, or lose the stretch that hangs."""
    lines = list(lines)
    gaps = held(lines, space, lane_tree)
    left = [i for i, g in enumerate(gaps) if g]
    count = len(left)
    for d in np.arange(.5, 5.1, .5):
        for side in (d, -d):
            if not left:
                break
            tries = [lines[i].offset_curve(side, join_style="mitre") for i in left]
            fit = [j for j, g in enumerate(tries) if g.geom_type == "LineString" and g.length > SHORTEST and not drawn(g)]
            good = {left[j]: tries[j] for j, bad in zip(fit, held([tries[j] for j in fit], space, lane_tree)) if not bad} if fit else {}
            for i, g in good.items():
                lines[i], gaps[i] = g, []
            left = [i for i in left if i not in good]
    lost = 0
    for i in left:
        g, at, parts = lines[i], 0, []
        for a, b in gaps[i] + [(g.length, g.length)]:
            if a - at >= SHORTEST:
                parts.append(substring(g, at, a))
            at, lost = b, lost + b - a
        lines[i] = shapely.MultiLineString(parts)
    print(count, "walkways hang free beside a road:", count - len(left), "moved aside,", len(left), "cut,", round(lost), "m left out")
    return [p for g in lines for p in shapely.get_parts(g)]


def beside(lines, tree):
    """Whether most of each line runs along a public road. Those get a flat roof on steel posts, the others an arched one."""
    out = []
    for g in lines:
        public = [tree.geometries[i] for i in tree.query(g, predicate="dwithin", distance=KERB)]
        out.append(bool(public) and g.intersection(shapely.union_all([p.buffer(KERB) for p in public])).length > g.length / 2)
    return out


def posts(rows, over, paths):
    """For each span, one bit for each post that would stand on the asphalt, or in the middle of another walkway or path. Bit 2k is the right post of pair k, bit 2k + 1 the left one."""
    mid, half = np.array([r[0] for r in rows]), np.rint(np.array([r[1] for r in rows]) / UNIT) * UNIT
    long = np.hypot(*half.T)
    n = np.where(np.array(over) == 0, np.maximum(1, np.floor(long * 2 / APART + .5)), 0).astype(int)
    i = np.repeat(np.arange(len(n)), n)
    k = np.arange(len(i)) - np.repeat(np.cumsum(n) - n, n)
    d = half[i] / long[i, None]
    at = mid[i] + half[i] * ((k + .5) / n[i] * 2 - 1)[:, None]
    space, off = Space(), np.zeros(len(n), int)
    walks = shapely.STRtree(np.concatenate([shapely.linestrings(np.stack([mid - half, mid + half], 1)), paths]))
    road, way = np.zeros((2, len(i)), bool), np.zeros((2, len(i)), bool)
    for side, o in enumerate((-1, 1)):
        spot = at + np.column_stack([-d[:, 1], d[:, 0]]) * o * (WIDE / 2 - .32)
        road[side] = space.road(spot, .15)
        way[side, walks.query(shapely.points(spot), predicate="dwithin", distance=WALK)[0]] = True
    # Beside another walkway all along, a roof still needs posts: where three pairs in a row would go, those off the road stay
    bare = (road | way).all(0)
    run = np.zeros(len(i), bool)
    for q in np.flatnonzero(bare[2:] & bare[1:-1] & bare[:-2] & (i[2:] == i[:-2])):
        run[q:q + 3] = True
    way &= ~run
    for side in (0, 1):
        bad = road[side] | way[side]
        np.bitwise_or.at(off, i[bad], 1 << (2 * k[bad] + side))
    print("posts", 2 * len(i), "left out on asphalt", road.sum(), "in the way of walkers", (way & ~road).sum(), "kept to hold a roof", run.sum())
    return off


def main():
    rows = layer("segment", ["class", "road_flags", "level_rules"], lambda t: pc.is_in(t["class"], pa.array(["footway", "cycleway", "path", "pedestrian"])))
    lines, tree = roads()
    rows_out, seen, total = [], [], 0
    slopes = ramps()
    slope_tree = shapely.STRtree(slopes)
    hidden = [k for k in ("is_bridge", "is_tunnel", "is_indoor", "is_under_construction", "is_abandoned")]
    for r in rows:
        off = [ab for k in hidden for ab in flags(r, k)] + [tuple(v["between"] or (0, 1)) for v in r["level_rules"] or [] if v["value"]]
        for a, b in flags(r, "is_covered"):
            if any(s < (a + b) / 2 < e for s, e in off):
                continue
            g = substring(r["shape"], a, b, normalized=True)
            if g.length < SHORTEST or not drawn(g.centroid, 400):
                continue
            total += g.length
            # A walk under a building is a void deck or an arcade. A roof does not cross a public road at this height
            cut = [o.buffer(.2) for o in drawn(g)] + [lines[i]["shape"].buffer(HALF_WIDTH[lines[i]["class"]]) for i in tree.query(g.buffer(14)) if not flags(lines[i], "is_tunnel")]
            cut += list(slopes[slope_tree.query(g, predicate="intersects")])
            rest = g.difference(shapely.union_all(cut)) if cut else g
            seen += [p for p in shapely.get_parts(rest) if p.geom_type == "LineString" and p.length >= SHORTEST]
    # Mapped twice, side by side: keep the longer one
    seen.sort(key=lambda g: -g.length)
    index, kept = shapely.STRtree(seen), []
    gone = np.zeros(len(seen), bool)
    for i, g in enumerate(seen):
        if gone[i]:
            continue
        kept.append(g)
        for j in index.query(g.buffer(1.2), predicate="contains"):
            gone[j] |= j > i
    # Car park lanes and driveways pass under the roof, so no post may stand there
    lanes, lane_tree = roads(("service",))
    over, look, open_lanes = [], [], [r["shape"] for r in lanes if not flags(r, "is_tunnel")]
    kept = aside([g.simplify(.15) for g in kept], Space(), shapely.STRtree(open_lanes))
    for g, flat in zip(kept, beside(kept, tree)):
        lane = shapely.union_all([lanes[i]["shape"].buffer(3.4) for i in lane_tree.query(g.buffer(4)) if not flags(lanes[i], "is_tunnel")])
        for kind, part in ((0, g.difference(lane)), (1, g.intersection(lane))):
            for p in shapely.get_parts(part):
                if p.geom_type == "LineString" and p.length > .1:
                    new = spans(p.coords, lambda t: 0, 24)
                    rows_out += new
                    over += [kind] * len(new)
                    look += [flat] * len(new)
    s = items(rows_out)
    for k in ("p_za", "p_zb"):
        del s[k]
    s["p_look"] = ("u1", np.array(look, int))
    s["p_off"] = ("u2", posts(rows_out, over, np.array([r["shape"] for r in rows if not any(flags(r, k) for k in hidden) and r["shape"].geom_type == "LineString"])))
    publish("linkways", "Covered walkways", [r[0] for r in rows_out], kind=over, items=s, sources=[OSM],
            measured="the line of every covered walkway in the open", estimated="the width, the height and the look of the roof and posts",
            checks=[dict(name=f"{n} MRT station", lat=a, lon=o, within=150, url=f"https://en.wikipedia.org/wiki/{n}_MRT_station") for n, a, o in STATIONS], stands="any")
    print(f"{total / 1000:.0f} km mapped as covered, {sum(g.length for g in kept) / 1000:.0f} km drawn, {gone.sum()} doubles dropped")


if __name__ == "__main__":
    main()
