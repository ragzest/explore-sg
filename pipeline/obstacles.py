"""What stands in the way of somebody on foot: posts, trunks, bins, benches, shrubs and hoardings, as the app draws them.

Reads the finished files of the other parts, so run it after them. Positions are scene metres."""
import numpy as np
import shapely

from config import OUT, ROOT, TILE_M
from container import unpack

CITY = ROOT / "public" / "city"
UNIT = 1 / 40
# Radius of each kind of street furniture, in the order of KINDS in furniture.py. A rack is a row of circles
FURNITURE = [.75, .3, .35, .3, .2, .15, .7, .7, .12, .9, .4, .55]
RACK, TRUNK, CLUMP = 9, .065, 64
HOARDING = 1
DECK = 2                                           # decimetres above the ground: a deck this low lies on the water, to walk on


def tiles(folder):
    for f in sorted(folder.glob("*.bin")):
        try:
            t = [int(v) for v in f.stem.split("_")]
        except ValueError:
            continue
        if len(t) == 2:
            yield (np.array(t) + .5) * TILE_M, unpack(f.read_bytes())[1]


def discs():
    """Centres, radii, and which are only leaves, that somebody may brush in passing."""
    xy, r, soft = [], [], []

    def add(at, radius, leaves=False):
        xy.append(np.reshape(at, (-1, 2)))
        r.append(np.broadcast_to(np.asarray(radius, float), len(xy[-1])))
        soft.append(np.full(len(xy[-1]), leaves))
    for mid, s in tiles(OUT / "roadside"):
        for k, wide in (("l", .16), ("s", .12), ("i", .08), ("w", .08)):
            add(s[f"{k}_xy"].reshape(-1, 2) * UNIT + mid, wide)
    for mid, s in tiles(CITY / "trees"):
        one = s["p_kind"] & CLUMP == 0
        add(s["p_xy"].reshape(-1, 2)[one] * UNIT + mid, np.maximum(.1, s["p_r"][one] / 2 * TRUNK))
    for mid, s in tiles(CITY / "planting"):
        up = s["p_kind"] > 0                                   # the first kind is the soil around a tree
        add(s["p_xy"].reshape(-1, 2)[up] * UNIT + mid, np.where(s["p_kind"][up] < 6, .4, 1.), True)      # 6 and up are beds two metres wide
    for mid, s in tiles(CITY / "furniture"):
        at, kind = s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_kind"]
        add(at, np.array(FURNITURE)[kind])
        for i in np.flatnonzero(kind == RACK):
            turn, half = s["p_dir"][i] / 256 * 2 * np.pi, min(14, int(s["p_n"][i])) * .3
            along = np.arange(-half + .5, half, 1.2)[:, None]
            add(at[i] + along * [np.cos(turn), -np.sin(turn)], .9)
    for name, off, apart in (("linkways", 1.03, 3.6), ("walkways", None, 4)):
        for mid, s in tiles(CITY / name):
            at, v = s["p_xy"].reshape(-1, 2) * UNIT + mid, np.column_stack([s["p_dx"], s["p_dy"]]) * UNIT
            for i in range(len(at)):
                if name == "linkways" and s["p_kind"][i] or name == "walkways" and not DECK < max(s["p_za"][i], s["p_zb"][i]) <= 25:
                    continue                                   # over a lane, high enough to walk under, or a deck to walk on
                half = max(np.hypot(*v[i]), .01)
                n = max(1, round(half * 2 / apart))
                k = ((np.arange(n) + .5) / n * 2 - 1)[:, None] * v[i]
                side = np.array([-v[i][1], v[i][0]]) / half
                for o in (-1, 1) if off else ():
                    add(at[i] + k + side * o * off, .1)
    return np.concatenate(xy), np.concatenate(r), np.concatenate(soft)


def fences():
    """Hoardings around building sites, as lines."""
    out = []
    for mid, s in tiles(CITY / "sites"):
        on = s["p_kind"] == HOARDING
        at, h, wide = s["p_xy"].reshape(-1, 2)[on] * UNIT + mid, s["p_dir"][on] / 256 * 2 * np.pi, s["p_size"][on] / 20
        v = np.column_stack([-np.cos(h), np.sin(h)]) * wide[:, None] / 2
        out.append(np.stack([at - v, at + v], 1))
    return shapely.linestrings(np.concatenate(out))



def boundaries():
    """Fences, walls and hedges that are on the map, as lines."""
    out = []
    for mid, s in tiles(CITY / "fences"):
        on = s["p_kind"] < 4                                   # the last kind is a lift gate
        at, v = s["p_xy"].reshape(-1, 2)[on] * UNIT + mid, np.column_stack([s["p_dx"], s["p_dy"]])[on] * UNIT
        out.append(np.stack([at - v, at + v], 1))
    return shapely.linestrings(np.concatenate(out))
