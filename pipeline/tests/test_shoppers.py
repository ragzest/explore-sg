"""Whoever looks at a shop stands on free ground: not on the road, in a wall or in the way of those who walk by."""
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from container import unpack  # noqa: E402
from placement import CITY, asphalt, footpaths, walls  # noqa: E402


def test_shoppers_stand_clear():
    s = unpack((CITY / "people" / "shops.bin").read_bytes())[1]
    at, turn, two = s["xy"].reshape(-1, 2).astype(float), s["dir"] / 256 * 2 * np.pi, s["two"].astype(int)
    second = (at - np.column_stack([np.cos(turn), -np.sin(turn)]) * (two * .66)[:, None])[two != 0]
    spots = shapely.points(np.concatenate([at, second]))
    assert len(at) > 8000
    for area, far in ((asphalt(), .2), (walls(), .2), (footpaths()[0], .6)):
        assert len(np.unique(STRtree(area).query(spots, predicate="dwithin", distance=far)[0])) == 0
