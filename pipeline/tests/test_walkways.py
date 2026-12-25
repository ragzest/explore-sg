"""Bridges, ramps and stairs leave the road free."""
import json
import sys

import numpy as np

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent / "city"))
from container import unpack  # noqa: E402
from space import DEST, TILE_M, UNIT, Space  # noqa: E402

HEAD, POSTS = 3.8, 48        # metres; the bits of p_kind for piers and towers


def test_no_stair_or_ramp_ends_on_a_road():
    points = []
    for name in json.loads((DEST / "walkways" / "manifest.json").read_text())["tiles"]:
        _, s = unpack((DEST / "walkways" / f"{name}.bin").read_bytes())
        on = (s["p_kind"] & POSTS) == 0
        mid = s["p_xy"].reshape(-1, 2)[on] * UNIT + (np.array([int(v) for v in name.split("_")]) + .5) * TILE_M
        half, za, zb = np.column_stack([s["p_dx"], s["p_dy"]])[on] * UNIT, s["p_za"][on] / 10., s["p_zb"][on] / 10.
        for t in np.linspace(-1, 1, 13):
            z = za + (zb - za) * (t + 1) / 2
            points.append((mid + half * t)[(z < HEAD) & (z > .15)])      # decks 10 cm above water are not in the way
    points = np.concatenate(points)
    bad = points[Space().road(points, -.3)]
    assert len(bad) == 0, bad[:10].round().tolist()
