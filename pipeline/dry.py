"""Takes red cycling paths off open water. Usage, after nav.py: python pipeline/dry.py. The last step of `streets.py paint` runs it too.

LTA's line of a cycling path runs straight on over a river, a few metres beside the bridge that the app draws from OpenStreetMap.
The pavement under the red and the bicycle marks go with it, but not the ground of a path that somebody follows there.
Running it again changes nothing."""
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely import STRtree

from config import OUT, TILE_M
from container import pack, unpack

sys.path.append(str(Path(__file__).parent / "city"))
from space import polygons  # noqa: E402
from streets import BICYCLE, RED, SCALE, solid  # noqa: E402

OVER = .5         # metres that the hole reaches past the water, so nothing sticks out over the edge
PATH = 1.3        # half the ground that stays along a path


def cleared(s, at, hole, stay):
    """The sections of one tile without red path, the pavement under it and bicycle marks inside `hole`. Pavement stays where it touches `stay`."""
    ground = polygons(s["p_xy"].reshape(-1, 2) / SCALE, s["p_n"], s["p_rings"], at)
    size = np.add.reduceat(s["p_n"].astype(int), np.cumsum(s["p_rings"].astype(int)) - s["p_rings"])      # points of each polygon
    point = np.split(s["p_xy"].reshape(-1, 2), np.cumsum(size)[:-1])
    ring = np.split(s["p_n"], np.cumsum(s["p_rings"].astype(int))[:-1])
    xy, n, rings, kinds = [], [], [], []
    for k, kind in enumerate(s["p_kind"]):
        gone = hole if kind == RED else shapely.difference(hole, stay) if kind == 0 else None
        if gone is None or not shapely.intersects(ground[k], gone):
            xy.append(point[k]), n.append(ring[k]), rings.append(len(ring[k])), kinds.append(kind)      # as it was, to the last unit
            continue
        for q in solid(shapely.difference(ground[k], gone)):
            r = [np.rint((np.array(c.coords)[:-1] - at) * SCALE).astype(int) for c in (q.exterior, *q.interiors)]
            xy += r
            n.append([len(c) for c in r]), rings.append(len(r)), kinds.append(kind)
    mark = s["g_xy"].reshape(-1, 2)
    keep = (s["g_type"] != BICYCLE) | ~shapely.contains_xy(hole, *(mark / SCALE + at).T)
    return dict(s, p_xy=np.concatenate(xy).ravel(), p_n=np.concatenate(n), p_rings=rings, p_kind=kinds,
                g_xy=mark[keep].ravel(), **{k: s[k][keep] for k in ("g_turn", "g_type", "g_up")})


def main():
    from placement import BRIDGE, flooded, network, red
    red.cache_clear(), flooded.cache_clear()
    hole = shapely.buffer(flooded(), OVER, join_style="mitre")
    line, flags, cls, level, _ = network()
    line = line[(cls == 7) & (flags & BRIDGE == 0) & (level == 0)]
    stay = shapely.union_all(shapely.buffer(line[np.unique(STRtree(line).query(hole, predicate="dwithin", distance=PATH)[1])], PATH))
    some = 0
    for x, y in sorted({(int(a), int(b)) for v in (shapely.bounds(hole)[:, :2], shapely.bounds(hole)[:, 2:]) for a, b in np.floor(v / TILE_M)}):
        f = OUT / "streets" / f"{x}_{y}.bin"
        s = unpack(f.read_bytes())[1]
        f.write_bytes(pack({k: (f"{s[k].dtype.kind}{s[k].dtype.itemsize}", v) for k, v in cleared(s, (np.array([x, y]) + .5) * TILE_M, shapely.union_all(hole), stay).items()}))
        some += 1
    print(f"{len(hole)} pieces of red path taken off the water, {shapely.area(flooded()).sum():.0f} m², in {some} tiles")


if __name__ == "__main__":
    main()
