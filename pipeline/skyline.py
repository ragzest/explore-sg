"""Works out the skyline on the title screen from the published building tiles.

The view is a full turn from the Marina East shore. Every building that shows
above the ones in front of it becomes one bar: where it starts, how wide it is
and how high it stands, all as angles seen from that spot. Landmarks are drawn
by hand in src/landing/, at the bearings computed there from the same spot.

Run after build.py: python pipeline/skyline.py
"""
import json
import math
from pathlib import Path

import numpy as np

from container import unpack

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT = ROOT / "src" / "landing" / "skyline.json"
EYE = (4350.0, -8200.0)  # scene metres, east and north
BANDS = [(500, 1500), (1500, 3300), (3300, 9000)]  # metres away
STEP = 0.05  # degrees per column
UNIT = 0.1  # metres per stored footprint unit


def buildings(tile_size, tiles):
    """Yields (bearing from, bearing to, distance, height, category) per solid."""
    for i, (tx, ty, *_) in enumerate(tiles):
        cx, cy = (tx + 0.5) * tile_size, (ty + 0.5) * tile_size
        if math.hypot(cx - EYE[0], cy - EYE[1]) > BANDS[-1][1] + tile_size:
            continue
        _, s = unpack((DATA / "tiles" / f"{i}.bin").read_bytes())
        if not len(s.get("b_n", [])):
            continue
        xy = s["b_xy"].reshape(-1, 2) * UNIT + (cx - EYE[0], cy - EYE[1])
        at = ring = 0
        for b, holes in enumerate(s["b_rings"].tolist()):
            n = int(s["b_n"][ring])
            p = xy[at:at + n]
            at += int(s["b_n"][ring:ring + holes].sum())
            ring += holes
            d = float(np.hypot(p[:, 0], p[:, 1]).min())
            a = np.degrees(np.arctan2(p[:, 0], p[:, 1]))
            mid = a[0]
            a = (a - mid + 180) % 360 - 180 + mid
            yield float(a.min()), float(a.max()), d, s["b_top"][b] / 10, int(s["b_cat"][b])


def visible(items):
    """Drops what is hidden behind nearer buildings. Returns bars from back to front."""
    front, keep = np.zeros(round(360 / STEP)), []
    for a, b, d, h, cat in sorted(items, key=lambda v: v[2]):
        up = math.degrees(math.atan2(h, d))
        cols = np.arange(math.floor(a / STEP), math.ceil(b / STEP) + 1) % len(front)
        if (up > front[cols] + 0.12).mean() < 0.15 or up < 0.45 or b - a > 40:
            continue
        front[cols] = np.maximum(front[cols], up)
        keep.append([round((a % 360) * 100), max(4, round((b - a) * 100)), round(up * 100), cat])
    return keep[::-1]


def main():
    index = json.loads((DATA / "index.json").read_text())
    every = list(buildings(index["tileSize"], index["tiles"]))
    bands = [visible([v for v in every if lo <= v[2] < hi]) for lo, hi in BANDS]
    marks = {}
    for m in index["landmarks"]:
        dx, dy = m["x"] - EYE[0], m["y"] - EYE[1]
        d = math.hypot(dx, dy)
        marks[m["id"]] = [round(math.degrees(math.atan2(dx, dy)) % 360, 2), round(d)]
    OUT.write_text(json.dumps({"marks": marks, "bands": [[n for bar in b for n in bar] for b in bands]}, separators=(",", ":")))
    print([len(b) for b in bands], OUT.stat().st_size, marks)


if __name__ == "__main__":
    main()
