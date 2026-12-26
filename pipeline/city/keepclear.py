"""Ground that belongs to people on foot and on bicycles, where no trunk or shrub may stand: footpaths and cycling paths as
the street files draw them, park connectors as the part `pcn` draws them, and the low decks of the part `walkways`. The paved yards of bus interchanges count as well."""
from functools import lru_cache

import numpy as np
import shapely

from common import DEST, UNIT
from config import OUT, TILE_M
from container import unpack
from space import STREET, polygons

PATHS = (0, 5)                                  # p_kind in the street files: mapped footpaths and red cycling paths
STAIRS, POSTS, HIGH = 2, 48, 25                 # bits of p_kind in walkways.py, and decimetres: a deck over this can be walked under
TRUNK = np.array([.62 / 11, .5 / 7.5, .3 / 5.6, .3 / 4.6, .16 / 3, .2 / 2.8, .5 / 7, .13 / 3.4, .09 / 2.2, .22 / 2.7, .8 / 9])
"""Radius of a trunk at breast height for each metre of crown radius, by shape. As `trunk` and `r` in src/city/trees/species.ts."""


def spans(part, tile, read):
    f = DEST / part / f"{tile[0]}_{tile[1]}.bin"
    if not f.exists():
        return np.empty(0, object)
    s = unpack(f.read_bytes())[1]
    if not len(s["p_kind"]):
        return np.empty(0, object)
    use, left, right = read(s)
    mid, half = s["p_xy"].reshape(-1, 2) * UNIT + (np.array(tile) + .5) * TILE_M, np.column_stack([s["p_dx"], s["p_dy"]]) * UNIT
    way = half / np.maximum(np.hypot(*half.T), 1e-6)[:, None]
    side, far = np.column_stack([-way[:, 1], way[:, 0]]), half + way * .3           # a little longer, so that corners have no gap
    q = np.stack([mid - far + side * left[:, None], mid + far + side * left[:, None], mid + far - side * right[:, None], mid - far - side * right[:, None]], 1)
    return shapely.polygons(q[use])


@lru_cache(None)
def yards(tile):
    """The paving and the bays of bus interchanges, as interchanges.py stores them with one tile."""
    f = DEST / "interchanges" / f"{tile[0]}_{tile[1]}.bin"
    if not f.exists():
        return np.empty(0, object)
    s = unpack(f.read_bytes())[1]
    mid, bay = s["p_xy"].reshape(-1, 2) * UNIT + (np.array(tile) + .5) * TILE_M, s["p_kind"] == 0
    way = s["p_way"][bay] / 65536 * 2 * np.pi
    ahead, side = np.column_stack([np.sin(way), np.cos(way)]) * s["p_long"][bay, None] / 20, np.column_stack([np.cos(way), -np.sin(way)]) * s["p_wide"][bay, None] / 40
    corners = np.stack([s[f"p_{k}"] for k in ("ax", "ay", "bx", "by", "cx", "cy")], 1).reshape(-1, 3, 2) / 100
    return np.concatenate([shapely.polygons(np.stack([mid[bay] + ahead * a + side * b for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))], 1)), shapely.polygons(mid[~bay, None] + corners[~bay])])


@lru_cache(None)
def ground(tile):
    """Every such surface that is stored with one tile."""
    out = [spans("pcn", tile, lambda s: (np.ones(len(s["p_kind"]), bool), np.maximum(s["p_la"], s["p_lb"]) / 50, np.maximum(s["p_ra"], s["p_rb"]) / 50)),
           spans("walkways", tile, lambda s: ((s["p_kind"] & POSTS == 0) & (np.minimum(s["p_za"], s["p_zb"]) <= HIGH), s["p_w"] / 20 + .1, s["p_w"] / 20 + .1)), yards(tile)]
    f = OUT / "streets" / f"{tile[0]}_{tile[1]}.bin"
    if f.exists():
        s = unpack(f.read_bytes())[1]
        out.append(polygons(s["p_xy"].reshape(-1, 2) / STREET, s["p_n"], s["p_rings"], (np.array(tile) + .5) * TILE_M)[np.isin(s["p_kind"], PATHS)])
    return np.concatenate(out)


def around(tile):
    """The same with the tiles beside it, because a line is stored with the tile of its middle."""
    g = np.concatenate([ground((tile[0] + i, tile[1] + j)) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    return g[~shapely.is_empty(g)]
