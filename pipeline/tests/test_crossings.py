"""Tactile tiles lie on the pavement, and crossings.py has run since streets.py laid the kerbs."""
import sys
from pathlib import Path

import numpy as np
import shapely

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "city")]
from crossings import TILES  # noqa: E402
from placement import OUT, asphalt, files, lines  # noqa: E402


def test_tiles_lie_on_the_pavement():
    got = []
    for at, s in files(OUT / "streets"):
        if (s["m_style"] == TILES).any():
            got.append(lines(s["m_xy"].reshape(-1, 2) / 40 + at, s["m_n"].astype(int))[s["m_style"] == TILES])
    tiles = np.concatenate(got)
    assert len(tiles) > 4000, "run python pipeline/crossings.py"
    on = np.unique(shapely.STRtree(asphalt()).query(shapely.buffer(tiles, .1, cap_style="flat"), predicate="intersects")[0])
    assert len(on) < len(tiles) * .02, f"{len(on)} of {len(tiles)} rows of tiles reach onto the road"
