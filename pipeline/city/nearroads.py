"""The road network of public/data/nav for city parts: which road is here, and which way does its traffic go?"""
import json

import numpy as np
import shapely
from shapely.strtree import STRtree

import common  # noqa: F401  puts the pipeline folder on the path
from config import OUT, TILE_M
from container import unpack

CAR, BACK, BRIDGE = 1, 8, 16


def carriageways():
    """((x, y) of the middle, road surfaces in scene metres) of every street tile: what is drawn as a road."""
    for f in sorted((OUT / "streets").glob("*.bin")):
        s, mid = unpack(f.read_bytes())[1], (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        xy, ends = s["a_xy"].reshape(-1, 2) / 40 + mid, np.r_[0, np.cumsum(s["a_n"].astype(int))]
        first = np.r_[0, np.cumsum(s["a_rings"].astype(int))].tolist()
        rings = [[xy[ends[k]:ends[k + 1]] for k in range(a, b)] for a, b in zip(first, first[1:])]
        yield mid, shapely.buffer(np.array([shapely.Polygon(r[0], r[1:]) for r in rings], object), 0)


class Roads:
    def __init__(self):
        lines, flags, name, cls = [], [], [], []
        index = json.loads((OUT / "nav" / "index.json").read_text())
        for key in index["tiles"]:
            _, s = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
            xy = s["e_xy"].reshape(-1, 2) / 10 + (np.array([int(v) for v in key.split("_")]) + .5) * TILE_M
            car = (s["e_flags"] & CAR) > 0
            lines.append(shapely.linestrings(xy, indices=np.repeat(np.arange(len(s["e_n"])), s["e_n"]))[car])
            flags.append(s["e_flags"][car])
            cls.append(s["e_cls"][car])
            name += [index["names"][i] for i in s["e_name"][car]]
        self.lines, self.flags, self.cls, self.name = np.concatenate(lines), np.concatenate(flags), np.concatenate(cls), name
        self.tree = STRtree(self.lines)

    def along(self, i, xy):
        """Direction in which road i was drawn, next to a point. One-way traffic goes this way."""
        line = self.lines[i]
        d = shapely.line_locate_point(line, shapely.Point(xy))
        a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, v))[0] for v in (max(d - 3, 0), min(d + 3, line.length)))
        return (b - a) / max(np.hypot(*(b - a)), 1e-6)

    def beside(self, xy, reach=40):
        """Direction of the traffic that passes a point on its left-hand kerb, or None far from any road."""
        i = self.tree.query(shapely.Point(xy), predicate="dwithin", distance=reach)
        if not len(i):
            return None
        i = i[shapely.distance(self.lines[i], shapely.Point(xy)).argmin()]
        way = self.along(i, xy)
        if not self.flags[i] & BACK:
            return way
        at = shapely.get_coordinates(shapely.line_interpolate_point(self.lines[i], shapely.line_locate_point(self.lines[i], shapely.Point(xy))))[0]
        off = np.asarray(xy) - at
        return way if way[0] * off[1] - way[1] * off[0] > 0 else -way
