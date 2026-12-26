"""What is where: buildings, roads and pavements as the app draws them. For placing things, and for checking that they stand free.

    space = Space()
    xy = xy[~space.built(xy, 0.5) & ~space.road(xy)]        # leave out what stands in the way
    xy, ok = space.clear(xy, 2.5)                            # or move it a little

Run it to see how many items of every part stand more than a metre inside a building or a road, or in the way on a cycling path: python pipeline/city/space.py [part...]
"""
import json
import sys
from functools import lru_cache

import numpy as np
import shapely

from common import DEST, UNIT
from config import OUT, TILE_M
from container import unpack

CLEAR = 35          # decimetres: whatever starts higher than this can be walked and driven under
STREET = 40         # units per metre in public/data/streets
RED = 5             # p_kind of a red cycling path there
CAR, BRIDGE, CYCLE = 1, 16, 128      # e_flags in public/data/nav


def polygons(xy, n, rings, mid):
    """Polygons with holes from the packed rings of a tile, in scene metres."""
    n, rings = n.astype(int), rings.astype(int)
    if not len(rings):
        return np.empty(0, object)
    n3 = np.maximum(n, 3)          # GEOS wants closed rings, so the first point is added again at the end
    start, size = np.cumsum(n) - n, n3 + 1
    ring = np.repeat(np.arange(len(n)), size)
    step = np.arange(len(ring)) - np.repeat(np.cumsum(size) - size, size)
    pick = start[ring] + np.where(step < n3[ring], step % np.maximum(n, 1)[ring], 0)
    lines = shapely.linearrings(xy[pick] + mid, indices=ring)
    out = shapely.polygons(lines, indices=np.repeat(np.arange(len(rings)), rings))      # the first ring of each is the outer one
    bad = ~shapely.is_valid(out)
    out[bad] = shapely.make_valid(out[bad])
    return out


class Space:
    def __init__(self, without=True):
        """`without` leaves out the mapped buildings that a part replaces with a model of its own."""
        self.tiles = {(t[0], t[1]): i for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"])}
        gone = [json.loads(p.read_text()).get("replaces", []) for p in DEST.glob("*/manifest.json")] if without else []
        gone = np.concatenate([np.reshape(g, (-1, 2)) for g in gone]) if gone else np.empty((0, 2))
        self.gone = shapely.points(gone)
        self._buildings, self._streets = lru_cache(None)(self._read_buildings), lru_cache(None)(self._read_streets)
        self._red, self._paths = lru_cache(None)(self._read_red), lru_cache(None)(self._read_paths)

    def _read_buildings(self, tile):
        if tile not in self.tiles:
            return np.empty(0, object)
        _, s = unpack((OUT / "tiles" / f"{self.tiles[tile]}.bin").read_bytes())
        g = polygons(s["b_xy"].reshape(-1, 2) / 10, s["b_n"], s["b_rings"], (np.array(tile) + .5) * TILE_M)
        # A point takes away the whole building, all its parts, as in src/city/cut.ts
        hit = shapely.STRtree(g).query(self.gone, predicate="intersects")[1] if len(g) and len(self.gone) else []
        return g[(s["b_base"] < CLEAR) & ~np.isin(s["b_id"], s["b_id"][hit])]

    def _read_streets(self, tile):
        f = OUT / "streets" / f"{tile[0]}_{tile[1]}.bin"
        if not f.exists():
            return np.empty(0, object)
        _, s = unpack(f.read_bytes())
        return polygons(s["a_xy"].reshape(-1, 2) / STREET, s["a_n"], s["a_rings"], (np.array(tile) + .5) * TILE_M)

    def _read_red(self, tile):
        f = OUT / "streets" / f"{tile[0]}_{tile[1]}.bin"
        if not f.exists():
            return np.empty(0, object)
        _, s = unpack(f.read_bytes())
        return polygons(s["p_xy"].reshape(-1, 2) / STREET, s["p_n"], s["p_rings"], (np.array(tile) + .5) * TILE_M)[s["p_kind"] == RED]

    def _read_paths(self, tile):
        f = OUT / "nav" / f"{tile[0]}_{tile[1]}.bin"
        if not f.exists():
            return np.empty(0, object)
        _, s = unpack(f.read_bytes())
        n = s["e_n"].astype(int)
        line = shapely.linestrings(s["e_xy"].reshape(-1, 2) / 10 + (np.array(tile) + .5) * TILE_M, indices=np.repeat(np.arange(len(n)), n))
        return line[((s["e_flags"] & (CAR | BRIDGE | CYCLE)) == CYCLE) & (s["e_level"] == 5)]

    def _hits(self, xy, find, margin):
        xy = np.asarray(xy, float).reshape(-1, 2)
        tiles, out = np.floor(xy / TILE_M).astype(int), np.zeros(len(xy), bool)
        for t in np.unique(tiles, axis=0) if len(xy) else ():
            i = np.flatnonzero((tiles == t).all(1))
            g = find((int(t[0]), int(t[1])))
            if len(g):
                p = shapely.points(xy[i])
                # A negative margin forgives things that touch the edge: the point has to lie that far inside
                hit = shapely.STRtree(g).query(p, predicate="dwithin", distance=margin) if margin > 0 else shapely.STRtree(g).query(p, predicate="intersects")
                if margin < 0 and hit.size:
                    hit = hit[:, shapely.distance(p[hit[0]], shapely.boundary(g[hit[1]])) > -margin]
                out[i[np.unique(hit[0])]] = True
        return out

    def built(self, xy, margin=0.):
        """True for each point inside a building, or nearer to one than `margin` metres."""
        # An outline is stored with the tile of its centre, so look in the neighbours as well
        around = lambda t: np.concatenate([self._buildings((t[0] + i, t[1] + j)) for i in (-1, 0, 1) for j in (-1, 0, 1)])
        return self._hits(xy, around, margin)

    def road(self, xy, margin=0.):
        """True for each point on the asphalt that vehicles use, seen from above: also under a flyover."""
        return self._hits(xy, self._streets, margin)

    def clear(self, xy, most, road=.35, built=.3, paths=False):
        """Moves each point that stands on the asphalt or in a building, and with `paths` also on a cycling path, to the nearest free spot, at most `most` metres away.

        Returns the points and whether each is free now. Positions are surveyed, but the edge of the asphalt is an estimate
        where no kerb was surveyed, so a small step puts a post back beside the road. `most` is one number or one per point.
        """
        xy = np.array(xy, float).reshape(-1, 2)
        most, out = np.broadcast_to(most, len(xy)), xy.copy()
        taken = lambda p: self.road(p, road) | self.built(p, built) | (self.cycling(p, .5) if paths else False)      # with room for the post itself
        bad = self.road(xy) | self.built(xy) | (self.cycling(xy, .05) if paths else False)
        left = np.flatnonzero(bad | (self.cycling(xy, .4) if paths else False))
        ok = ~bad               # one that only touches the edge of a path stays if there is no room beside it
        a = np.arange(24) * np.pi / 12
        star = np.column_stack([np.sin(a), np.cos(a)])
        r = .4
        while len(left := left[most[left] >= r]):
            spots = xy[left, None] + star * r
            good = ~taken(spots.reshape(-1, 2)).reshape(len(left), -1)
            hit = good.any(1)
            out[left[hit]] = spots[hit, good[hit].argmax(1)]
            ok[left[hit]] = True
            left, r = left[~hit], r + .4
        return out, ok


    def cycling(self, xy, spare=0.):
        """True for each point in the way of a bicycle on a path: over 30 cm inside a red cycling path, or within 50 cm of the middle of a mapped cycleway, park connectors included. `spare` asks for so many metres more."""
        return self._hits(xy, self._red, spare - .3) | self._hits(xy, self._paths, .5 + spare)


def items(part):
    """Positions of everything in a part, in scene metres, with the kind of each. "roadside" is lamps (0), traffic lights (1) and signs (2)."""
    if part == "roadside":
        xy, kind = [], []
        for f in sorted((OUT / "roadside").glob("*_*.bin")):
            _, s = unpack(f.read_bytes())
            for k, name in enumerate("lsi"):
                on = s[f"{name}_up"] == 0      # not the ones that stand on a flyover, or hang from one
                if name == "i":
                    on &= s["i_hang"] != 1
                at = f"{name}_xy" if name == "l" else f"{name}_base"      # lights and signs hang over the road, their posts stand beside it
                xy.append((s[at].reshape(-1, 2) / STREET + (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M)[on])
                kind.append(np.full(on.sum(), k))
        return np.concatenate(xy), np.concatenate(kind)
    xy, kind = [np.empty((0, 2))], [np.empty(0, int)]
    for name in json.loads((DEST / part / "manifest.json").read_text())["tiles"]:
        _, s = unpack((DEST / part / f"{name}.bin").read_bytes())
        xy.append(s["p_xy"].reshape(-1, 2) * UNIT + (np.array([int(v) for v in name.split("_")]) + .5) * TILE_M)
        kind.append(s["p_kind"].astype(int) if "p_kind" in s else np.zeros(len(xy[-1]), int))
    return np.concatenate(xy), np.concatenate(kind)


if __name__ == "__main__":
    space = Space()
    for part in sys.argv[1:] or ["roadside", *sorted(p.parent.name for p in DEST.glob("*/manifest.json"))]:
        xy, kind = items(part)
        if not len(xy):
            continue
        built, road, cycling = space.built(xy, -1), space.road(xy, -1), space.cycling(xy)
        worst = lambda bad: ", ".join(f"kind {k}: {(bad & (kind == k)).sum()}" for k in sorted(np.unique(kind), key=lambda k: -(bad & (kind == k)).sum())[:4] if (bad & (kind == k)).any())
        print(f"{part:11} {len(xy):8} items  {built.sum():6} in buildings ({worst(built)})  {road.sum():6} on roads ({worst(road)})  {cycling.sum():6} on cycling paths ({worst(cycling)})", flush=True)
