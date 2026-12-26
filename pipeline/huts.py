"""One storey for small buildings that stand alone and have no recorded height. Usage: python pipeline/huts.py

Guard posts, pump houses, stores and sheds got the usual height of their kind, two or three storeys, and looked like towers.
build.py does this by itself now. This script does it for tiles that were built before. Edits public/data/tiles in place and
changes nothing when run again. Afterwards run what reads the heights of buildings: city/gardens.py, city/plots.py, city/yards.py.
"""
import json

import numpy as np
import shapely
from shapely import STRtree

import heights as H
import styles as S
from config import OUT, TILE_M
from container import pack, unpack
from overlaps import read

APART_M = .4             # nearer than this to a neighbour counts as built on to it, as in build.py


def lower(write=True):
    """Lowers them, and returns how many there were."""
    count, was = 0, []
    for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        path = OUT / "tiles" / f"{i}.bin"
        meta, s = unpack(path.read_bytes())
        if not len(s["b_id"]):
            continue
        g = np.array([o.g for o in read(s, 10, (np.array(t[:2]) + .5) * TILE_M, lambda k: k, 0, False)], object)
        area, top = shapely.area(g), s["b_top"].copy()
        parts = np.bincount(s["b_id"])[s["b_id"]]
        a, b = STRtree(g).query(g, predicate="dwithin", distance=APART_M)
        alone = np.ones(len(g), bool)
        alone[a[a != b]] = False
        hut = alone & (parts == 1) & (area < H.HUT_M2) & (s["b_base"] == 0) & np.isin(s["b_src"], (H.SRC_NEIGHBOURS, H.SRC_TYPE)) & ~np.isin(s["b_style"], (S.CANOPY, S.TANK))
        low = [round(H.hut_height(v) * 10) for v in area[hut]]
        top[hut] = np.minimum(top[hut], low)
        if (top != s["b_top"]).any():
            was += (s["b_top"][top != s["b_top"]] / 10).tolist()
            count += int((top != s["b_top"]).sum())
            s["b_levels"] = np.where(hut, 1, s["b_levels"])
            s["b_top"] = top
            if write:
                path.write_bytes(pack({k: (v.dtype.str[1:], v) for k, v in s.items()}, meta))
    print(count, "small buildings lowered to one storey", f"from {np.mean(was):.1f} m on average" if was else "")
    return count


if __name__ == "__main__":
    lower()
