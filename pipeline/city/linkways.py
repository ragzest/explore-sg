"""Covered linkways: roofs over the footpaths between blocks, bus stops and stations. Usage: python pipeline/city/linkways.py"""
import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import shapely
from shapely.ops import substring

from common import publish
from mapped import HALF_WIDTH, OSM, drawn, layer, roads
from space import Space
from spans import UNIT, items, spans

# MRT stations with covered walks to the blocks around them. Positions from Wikipedia, not from the map data
STATIONS = [("Tampines", 1.35253, 103.94530), ("Woodlands", 1.43701, 103.78648), ("Clementi", 1.31516, 103.76524), ("Punggol", 1.40531, 103.90238), ("Bishan", 1.35083, 103.84813)]
APART, WIDE = 3.6, 2.7        # metres between pairs of posts, and the width of the roof. src/city/linkways/index.ts has the same numbers
SHORTEST = 2.0      # metres left after cutting away buildings and roads


def flags(r, name):
    return [tuple(f["between"] or (0, 1)) for f in r["road_flags"] or [] if name in f["values"]]


def posts(rows, over):
    """For each span, one bit for each post that would stand on the asphalt. Bit 2k is the right post of pair k, bit 2k + 1 the left one."""
    mid, half = np.array([r[0] for r in rows]), np.rint(np.array([r[1] for r in rows]) / UNIT) * UNIT
    long = np.hypot(*half.T)
    n = np.where(np.array(over) == 0, np.maximum(1, np.floor(long * 2 / APART + .5)), 0).astype(int)
    i = np.repeat(np.arange(len(n)), n)
    k = np.arange(len(i)) - np.repeat(np.cumsum(n) - n, n)
    d = half[i] / long[i, None]
    at = mid[i] + half[i] * ((k + .5) / n[i] * 2 - 1)[:, None]
    space, off = Space(), np.zeros(len(n), int)
    for bit, o in ((0, -1), (1, 1)):
        bad = space.road(at + np.column_stack([-d[:, 1], d[:, 0]]) * o * (WIDE / 2 - .32), .15)
        np.bitwise_or.at(off, i[bad], 1 << (2 * k[bad] + bit))
        print("posts", len(bad), "left out on asphalt", bad.sum())
    return off


def main():
    rows = layer("segment", ["class", "road_flags", "level_rules"], lambda t: pc.is_in(t["class"], pa.array(["footway", "cycleway", "path", "pedestrian"])))
    lines, tree = roads()
    rows_out, seen, total = [], [], 0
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
    over = []
    for g in kept:
        g = g.simplify(.15)
        lane = shapely.union_all([lanes[i]["shape"].buffer(3.4) for i in lane_tree.query(g.buffer(4)) if not flags(lanes[i], "is_tunnel")])
        for kind, part in ((0, g.difference(lane)), (1, g.intersection(lane))):
            for p in shapely.get_parts(part):
                if p.geom_type == "LineString" and p.length > .1:
                    new = spans(p.coords, lambda t: 0, 24)
                    rows_out += new
                    over += [kind] * len(new)
    s = items(rows_out)
    for k in ("p_za", "p_zb"):
        del s[k]
    s["p_off"] = ("u2", posts(rows_out, over))
    publish("linkways", "Covered walkways", [r[0] for r in rows_out], kind=over, items=s, sources=[OSM],
            measured="the line of every covered walkway in the open", estimated="the width, the height and the look of the roof and posts",
            checks=[dict(name=f"{n} MRT station", lat=a, lon=o, within=150, url=f"https://en.wikipedia.org/wiki/{n}_MRT_station") for n, a, o in STATIONS], stands="any")
    print(f"{total / 1000:.0f} km mapped as covered, {sum(g.length for g in kept) / 1000:.0f} km drawn, {gone.sum()} doubles dropped")


if __name__ == "__main__":
    main()
