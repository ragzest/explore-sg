"""Paint on the road belongs to the road one can see."""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from config import OUT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402


def markings(x, y):
    """Every corner of a marking on the ground, in the tile of a point, in scene metres."""
    tx, ty = int(x // TILE_M), int(y // TILE_M)
    _, s = unpack((OUT / "streets" / f"{tx}_{ty}.bin").read_bytes())
    xy = s["m_xy"].reshape(-1, 2) / 40 + (np.array([tx, ty]) + .5) * TILE_M
    return xy[np.repeat(s["m_up"], s["m_n"]) == 0]


def test_tunnel_markings_stay_underground():
    # The Kallang-Paya Lebar Expressway runs under Pelton Canal
    at = np.array([5757, -3387])
    assert np.hypot(*(markings(*at) - at).T).min() > 25


def test_surface_markings_are_kept():
    at = np.array([1737, -6927])     # Orchard Road and Fort Canning Road
    assert (np.hypot(*(markings(*at) - at).T) < 60).sum() > 100
