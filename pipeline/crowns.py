"""Outlines of the towers opposite Marina Bay Sands that carry lights of their own, for src/engine/skyline.ts.

They are cut from the published building tiles, so the lights sit on the walls that are drawn.
Run after build.py: python pipeline/crowns.py
"""
import json
import math
from pathlib import Path

import numpy as np

from container import unpack

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
OUT = ROOT / "src" / "engine" / "crowns.json"
UNIT = 0.1  # metres per stored footprint unit
# Name in skyline.ts: a point on the building (scene metres, east and north) and roughly how high its top is
TOWERS = {
    "ocean": (2086, -8495, 245), "republic": (1959, -8508, 280), "bayfront": (2177, -8522, 100), "capitagreen": (1864, -8640, 242),
    "collyer16": (2140, -8388, 179), "capitaspring": (1864, -8410, 280), "raffles1": (1976, -8315, 283), "collyer20": (2158, -8320, 55),
    "boc": (2106, -8204, 168), "maybank": (2137, -8184, 175), "uob": (1880, -8233, 280), "uobmid": (1880, -8233, 260), "uoblow": (1880, -8233, 226), "sail1": (2179, -8701, 245), "sail2": (2181, -8757, 215),
    "quay": (2089, -8667, 245), "ntuc": (2152, -8581, 163), "mbfc1": (2324, -8814, 245), "mbfc2": (2283, -8885, 245), "mbfc3": (2178, -9075, 207),
    "bayhotel": (2252, -8475, 22), "clifford": (2242, -8398, 8), "pavilion": (2301, -8322, 5),
}


def solids(tile_size, tiles):
    """Yields (outer ring, base, top) for every building near the bay."""
    for i, (tx, ty, *_) in enumerate(tiles):
        mid = (tx + 0.5) * tile_size, (ty + 0.5) * tile_size
        if math.hypot(mid[0] - 2150, mid[1] + 8550) > 1100 + tile_size:
            continue
        _, s = unpack((DATA / "tiles" / f"{i}.bin").read_bytes())
        xy = s["b_xy"].reshape(-1, 2) * UNIT + mid
        at = ring = 0
        for b, holes in enumerate(s["b_rings"].tolist()):
            n = int(s["b_n"][ring])
            yield xy[at:at + n], float(s["b_base"][b]) / 10, float(s["b_top"][b]) / 10
            at += int(s["b_n"][ring:ring + holes].sum())
            ring += holes


def main():
    index = json.loads((DATA / "index.json").read_text())
    every = [v for v in solids(index["tileSize"], index["tiles"]) if len(v[0]) > 2]
    out = {}
    for name, (x, y, top) in TOWERS.items():
        off = [math.hypot(*(r.mean(0) - (x, y))) + 2 * abs(t - top) - min(8, np.ptp(r[:, 0]) * np.ptp(r[:, 1]) / 200) for r, _, t in every]
        r, base, t = every[int(np.argmin(off))]
        print(f"{name:12} off {min(off):6.1f}  top {t:5.1f}  base {base:4.1f}  {len(r)} corners  {np.ptp(r[:, 0]):.0f} x {np.ptp(r[:, 1]):.0f} m  {r.mean(0).round()}")
        out[name] = {"top": round(t, 1), "ring": [round(float(v), 1) for v in r.ravel()]}
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
