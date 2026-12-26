"""Which lanes are bus lanes. Usage, after nav.py and city/traffic.py: python pipeline/busonly.py

LTA surveyed the wide yellow line between a bus lane and the lane beside it, with a red one for full-day bus lanes. A road has a bus
lane where such a line runs between its two leftmost lanes for at least half of its length. Writes public/data/nav/buslanes.bin: tile,
number of the road, direction (1 along it, 0 against it), and 1 for a full-day lane. src/city/traffic/drive.ts keeps cars out of them.
"""
import numpy as np
import shapely
from shapely import STRtree

from config import OUT, TILE_M
from container import pack, unpack
from placement import CITY
from roads import geojson

NORMAL, FULL = ("L", "A3"), ("Q", "A7", "Q1", "Q2")
NEAR, SHARE, STEP = 1.1, .5, 4.


def main():
    rows, g = geojson("lta_lane")
    code = np.array([r["TYP_CD"] for r in rows])
    keep = np.isin(code, NORMAL + FULL)
    line, full = g[keep], np.isin(code[keep], FULL)
    tree, out, km = STRtree(line), [], np.zeros(2)
    for f in sorted((CITY / "traffic").glob("lanes_*.bin")):
        tx, ty = (int(v) for v in f.stem[6:].split("_"))
        s, lane = unpack((OUT / "nav" / f"{tx}_{ty}.bin").read_bytes())[1], unpack(f.read_bytes())[1]
        n, k, many = s["e_n"].astype(int), lane["k"].astype(int), lane["n"].astype(int).reshape(-1, 2)
        xy, first = s["e_xy"].reshape(-1, 2) / 10 + (np.array([tx, ty]) + .5) * TILE_M, np.cumsum(n) - n
        row = np.cumsum(many.sum(1) * k) - many.sum(1) * k
        for e in np.flatnonzero((many.max(1) > 1) & (s["e_level"] >= 5)):
            road = shapely.LineString(xy[first[e]:first[e] + n[e]])
            if not len(tree.query(road, predicate="dwithin", distance=12)):
                continue
            offs = (lane["off"][row[e]:row[e] + many[e].sum() * k[e]].astype(float).reshape(-1, k[e]) - 128) / 10
            d = np.arange(STEP / 2, road.length, STEP) if road.length > STEP else np.array([road.length / 2])
            a, b = (shapely.get_coordinates(shapely.line_interpolate_point(road, np.clip(d + q, 0, road.length))) for q in (-.5, .5))
            way = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
            for side, at in ((1, 0), (0, many[e][0])):
                if many[e][1 - side] < 2:
                    continue
                mid = (offs[at] + offs[at + 1]) / 2
                p = shapely.points((a + b) / 2 + np.column_stack([-way[:, 1], way[:, 0]]) * np.interp(d / road.length * (k[e] - 1), np.arange(k[e]), mid)[:, None])
                i, j = tree.query(p, predicate="dwithin", distance=NEAR)
                if len(np.unique(i)) >= SHARE * len(p):
                    day = full[j].mean() > .5
                    out.append((tx, ty, e, side, int(day)))
                    km[int(day)] += road.length / 1000
    (OUT / "nav" / "buslanes.bin").write_bytes(pack({"lane": ("i2", np.array(out).ravel())}))
    print(f"bus lanes: {len(out)} roads, {km[0]:.0f} km in peak hours, {km[1]:.0f} km all day")


if __name__ == "__main__":
    main()
