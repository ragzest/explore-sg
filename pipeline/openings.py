"""Where a public street runs under a building, as drawn by city/tunnels.py."""
from functools import cache

import numpy as np
import shapely
from shapely.strtree import STRtree

from config import OUT
from container import unpack

HALL, INTERCHANGE = 2, 56    # a road through a building, and the half width in decimetres of one in a bus interchange


@cache
def openings():
    """The ground of each opening."""
    f = OUT.parent / "city" / "tunnels" / "roads.bin"
    if not f.exists():
        return np.array([], object)
    s = unpack(f.read_bytes())[1]
    n = s["l_n"].astype(int)
    line = shapely.linestrings(s["l_xy"].reshape(-1, 2) / 10, indices=np.repeat(np.arange(len(n)), n))
    pick = (s["l_cover"] == HALL) & (s["l_half"] != INTERCHANGE)
    return shapely.buffer(line[pick], s["l_half"][pick] / 10, cap_style="square")


def opened(shapes):
    """The same buildings, or lanes, without what lies in an opening."""
    gaps, out = openings(), np.array(shapes, object)
    i, j = STRtree(gaps).query(out, predicate="intersects")
    for k in np.unique(i):
        out[k] = shapely.difference(out[k], shapely.union_all(gaps[j[i == k]]))
    return out
