"""Nothing grows on a park connector, a cycling path, a footpath or a low deck."""
import sys

import numpy as np
import pytest
import shapely

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent / "city"))
import keepclear  # noqa: E402
from common import DEST, TILE_M, UNIT  # noqa: E402
from container import unpack  # noqa: E402

CLUMP, KNOWN = 64, 128                # bits of p_kind in trees.py
TILES = [(4, 3), (3, 3), (6, -5), (7, -3), (1, 0), (-4, -4), (8, -1), (-12, 0)]


@pytest.mark.parametrize("tile", TILES)
def test_paths_are_free(tile):
    paths = shapely.STRtree(keepclear.around(tile))
    for part in ("trees", "planting"):
        s = unpack((DEST / part / f"{tile[0]}_{tile[1]}.bin").read_bytes())[1]
        use = s["p_kind"] & (CLUMP | KNOWN) == 0 if part == "trees" else (s["p_kind"] > 0) & (s["p_kind"] != 5)
        xy = s["p_xy"].reshape(-1, 2)[use] * UNIT + (np.array(tile) + .5) * TILE_M
        on = np.unique(paths.query(shapely.points(xy), predicate="intersects")[0])
        assert not len(on), f"{len(on)} {part} on a path, such as {xy[on][:3].round(1).tolist()}. Run python pipeline/city/trees.py clear"
