import sys
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from dry import cleared  # noqa: E402
from streets import BICYCLE, RED, SCALE  # noqa: E402


def test_red_path_ends_at_the_bank():
    """A strip of 40 m with a river across its middle, pavement under it, a verge, and a footpath that somebody follows."""
    boxes, kinds = [(0, 0, 40, 2), (0, 0, 40, 2), (0, 5, 40, 6), (0, -4, 40, -2)], [RED, 0, 2, 0]
    ring = lambda a, b, c, d: np.array([(a, b), (c, b), (c, d), (a, d)])
    s = dict(p_xy=(np.concatenate([ring(*b) for b in boxes]) * SCALE).astype("i2").ravel(), p_n=np.full(4, 4, "u2"), p_rings=np.ones(4, "u2"), p_kind=np.array(kinds, "u1"),
             g_xy=np.array([5, 1, 20, 1, 20, 1], "i2") * SCALE, g_turn=np.zeros(3, "i2"), g_type=np.array([BICYCLE, BICYCLE, 3], "u1"), g_up=np.zeros(3, "u1"))
    out = cleared(s, np.zeros(2), shapely.box(15, -10, 25, 10), shapely.box(0, -4, 40, -2))
    assert list(out["p_kind"]) == [RED, RED, 0, 0, 2, 0]
    x = out["p_xy"].reshape(-1, 2)[:16, 0] / SCALE
    assert not ((x > 15) & (x < 25)).any()
    assert list(out["g_type"]) == [BICYCLE, 3]
