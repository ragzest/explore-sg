"""The drawn ground, for parts that need heights above the sea."""
import numpy as np

from config import ROOT
from container import unpack


def ground():
    """Height above the sea at points, the way src/engine/terrain.ts reads it."""
    _, s = unpack((ROOT / "public" / "data" / "terrain.bin").read_bytes())
    x0, y1, step, w, h = s["grid"].tolist()
    z = np.cumsum(s["h_delta"].reshape(h, w).astype(int), 1) / 10

    def at(p):
        u, v = np.clip((p[:, 0] - x0) / step, 0, w - 1.001), np.clip((y1 - p[:, 1]) / step, 0, h - 1.001)
        c, r = u.astype(int), v.astype(int)
        f, g = u - c, v - r
        return (z[r, c] * (1 - f) + z[r, c + 1] * f) * (1 - g) + (z[r + 1, c] * (1 - f) + z[r + 1, c + 1] * f) * g
    return at
