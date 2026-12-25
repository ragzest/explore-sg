"""The lane that a bus drives in, along every leg of every service.

Usage, after bus.py, nav.py and city/traffic.py: python pipeline/buslanes.py
Buses keep to the leftmost lane that the traffic uses there, and take the rightmost one before they turn right.
"""
import json

import numpy as np
import shapely
from shapely.strtree import STRtree

from config import OUT, TILE_M
from container import pack, unpack

BUS = OUT.parent / "bus"
TRAFFIC = OUT.parent / "city" / "traffic"
CAR, BIKE, FWD, BACK, BRIDGE = (1 << i for i in range(5))
STEP = 8            # metres between two values
TURN = 50           # degrees within 32 m that make a right turn
BEFORE = 72         # metres before a right turn in which the bus is in the rightmost lane
AFTER_STOP = 24     # it leaves the kerb only so far after a stop


def network():
    """Every road for cars, with its lanes as rows of offsets at even steps: metres left of the middle line."""
    lines, flags, lanes = [], [], []
    for key in json.loads((OUT / "nav" / "index.json").read_text())["tiles"]:
        _, nav = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
        _, s = unpack((TRAFFIC / f"lanes_{key}.bin").read_bytes())
        assert len(s["k"]) == len(nav["e_n"]), f"{key}: run city/traffic.py after nav.py"
        pts = nav["e_xy"].reshape(-1, 2) / 10 + (np.array([int(v) for v in key.split("_")]) + .5) * TILE_M
        off, a, c = (s["off"].astype(float) - 128) / 10, 0, 0
        for i, n in enumerate(nav["e_n"].astype(int)):
            k, ahead, back = int(s["k"][i]), int(s["n"][2 * i]), int(s["n"][2 * i + 1])
            rows = off[c:c + (ahead + back) * k].reshape(-1, k) if ahead + back else np.zeros((0, 1))
            c += (ahead + back) * k
            if nav["e_flags"][i] & CAR and ahead + back:
                lines.append(shapely.LineString(pts[a:a + n]))
                flags.append(int(nav["e_flags"][i]))
                lanes.append((rows[:ahead], rows[ahead:]))
            a += n
    return np.array(lines, object), np.array(flags), lanes


def legs():
    _, s = unpack((BUS / "bus.bin").read_bytes())
    at = 0
    for i, n in enumerate(s["leg_n"].tolist()):
        step = s["leg_step"][2 * (at - i):2 * (at - i + n - 1)].reshape(-1, 2)
        at += n
        yield np.vstack([s["leg_start"][2 * i:2 * i + 2], step]).cumsum(0) * .25


def main():
    lines, flags, lanes = network()
    tree = STRtree(lines)
    count, pts, way, right, first = [], [], [], [], []
    for xy in legs():
        line = shapely.LineString(xy) if len(xy) > 1 else None
        n = int(np.ceil(line.length / STEP)) + 1 if line and line.length else 1
        s = np.arange(n) * STEP
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s, line.length))) if n > 1 else xy[:1]
        d = np.gradient(p, axis=0) if n > 1 else np.zeros((1, 2))
        turn = np.zeros(n, bool)
        if n > 5:
            h = np.unwrap(np.arctan2(d[:, 0], d[:, 1]))
            sharp = np.zeros(n, bool)
            sharp[2:-2] = np.degrees(h[4:] - h[:-4]) > TURN
            for k in np.flatnonzero(sharp):
                turn[max(int(AFTER_STOP / STEP), k - BEFORE // STEP):k + 1] = True
        count.append(n), pts.append(p), way.append(d), right.append(turn)
    pts, way, right = np.concatenate(pts), np.concatenate(way), np.concatenate(right)
    way /= np.maximum(np.hypot(*way.T), 1e-9)[:, None]
    i, e = tree.query(shapely.points(pts), predicate="dwithin", distance=1.5)
    at = shapely.line_locate_point(lines[e], shapely.points(pts[i]))
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(lines[e], np.clip(at + o, 0, shapely.length(lines[e])))) for o in (-1.5, 1.5))
    t = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-9)[:, None]
    dot = (t * way[i]).sum(1)
    far = shapely.distance(lines[e], shapely.points(pts[i]))
    good = (np.abs(dot) > .8) & np.where(dot > 0, flags[e] & FWD, flags[e] & BACK).astype(bool)
    out = np.zeros(len(pts), int)            # 0: not known
    order = np.argsort(far[good], kind="stable")[::-1]
    for j in np.flatnonzero(good)[order]:
        rows = lanes[e[j]][0 if dot[j] > 0 else 1]
        if not len(rows):
            continue
        row = rows[-1 if right[i[j]] else 0]
        f = at[j] / max(lines[e[j]].length, 1e-6) * (len(row) - 1)
        # Offsets count to the left of the way the road is mapped, here to the left of the bus
        out[i[j]] = int(np.clip(round(np.interp(f, np.arange(len(row)), row) * 10 * (1 if dot[j] > 0 else -1)), -126, 126)) + 128
    (BUS / "lanes.bin").write_bytes(pack({"o_n": ("u2", count), "o_off": ("u1", out)}))
    print(f"{len(count)} legs, lane known on {np.mean(out > 0):.1%}, rightmost on {np.mean(right):.1%},", round((BUS / "lanes.bin").stat().st_size / 1000), "KB")


if __name__ == "__main__":
    main()
