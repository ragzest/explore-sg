"""Places where somebody can stand and look at a shop: in front of the window or of the goods outside, clear of the way in, of
footpaths and of whatever stands there. Uses the shop bays of city/shopfronts.py, which follow the wall shader."""
import numpy as np
import shapely
from shapely.strtree import STRtree

from city.names import ground
from city.shopfronts import EAT, LOT, SELL, bays, play
from config import OUT
from container import unpack
from obstacles import CITY, discs, fences
from placement import asphalt, base, footpaths, lots
from space import polygons

# Metres: from the wall to the middle of a body, and where goods may stand outside. Half the room a body needs, and room beside the middle of a footpath
WINDOW, GOODS, HALF, PASS = .85, 1.35, .32, .75
APART = .66                                        # between two who look together
LEVEL = .18                                        # a shop floor further above or below the pavement than this has steps
SHARE = .3                                         # of the places that are free, so that a row of shops does not look like a parade
TILE = 1500                                        # metres of a tile of the car parks


def shoppers():
    """x, y, heading, whether there is room for a second person, and on which side: 1 to the left of the first, -1 to the right, 0 for no room."""
    b, here, corners, block = bays()
    rest, high = b[:, 6] * 23 % 1, ground()
    old = np.array([block[int(i)][0] == 2 for i in b[:, 7]])
    slot = b[:, 5].astype(int)
    b, old, slot = (v[here & (rest >= .32) & (rest <= .9) & (old | ~np.isin(slot, EAT))] for v in (b, old, slot))
    way, wide, own = b[:, 2:4], b[:, 4], b[:, 6]
    along = np.column_stack([-way[:, 1], way[:, 0]])
    goods = ~old & np.isin(slot, SELL) & (own * 41 % 1 < .7)
    # On the side of the window that the door is not on. doorOf() in src/city/shopfronts/front.ts
    door = wide / 2 - (.18 + (wide - .36) * (.2 + .6 * (own * 7 % 1)))
    luck = own * 1009.7 % 1
    side = np.where(door > 0, -1, 1)
    at = b[:, :2] + way * np.where(goods, GOODS, WINDOW)[:, None] + along * (side * wide * (.12 + .16 * luck))[:, None]
    level = []
    for r, (deck, top) in zip(corners, block):
        g = high(r)
        level.append(max(g.mean(), g.max() + 1.5 - top, g.max() - .3 if deck == 1 else -np.inf))
    level = np.array(level)[b[:, 7].astype(int)]
    solid = base()[0]
    parking = []
    for f in sorted((CITY / "carparks").glob("a*_*.bin")):
        s = unpack(f.read_bytes())[1]
        parking.append(polygons(s["s_xy"].reshape(-1, 2) * LOT, s["s_n"], s["s_rings"], (np.array([int(v) for v in f.stem[1:].split("_")]) + .5) * TILE))
    spot, radius, _ = discs()
    areas = [(STRtree(g), far) for g, far in ((np.concatenate([asphalt(), lots(), base()[1], *parking, play(), fences()]), HALF), (solid["geom"][solid["base"] < 3.5], HALF), (footpaths()[0], PASS))]
    posts = STRtree(shapely.points(spot))

    def clear(p):
        here = shapely.points(p)
        ok = np.abs(level - high(p)) <= LEVEL
        for tree, far in areas:
            ok[tree.query(here, predicate="dwithin", distance=far)[0]] = False
        a, c = posts.query(here, predicate="dwithin", distance=2.)
        ok[a[np.hypot(*(p[a] - spot[c]).T) < radius[c] + HALF]] = False
        return ok

    ok, two = clear(at), clear(at - along * (side * APART)[:, None])
    print(f"{ok.sum()} shops of {len(at)} that are open have room for somebody in front, {(ok & old).sum()} of them shophouses", flush=True)
    ok &= own * 613.3 % 1 < SHARE
    return at[ok], np.arctan2(-way[ok, 0], -way[ok, 1]) % (2 * np.pi), (side * two)[ok]


def shopper_file(at, heading, two):
    return {"xy": ("f4", at.astype("f4").ravel()), "dir": ("u1", np.rint(heading / (2 * np.pi) * 256).astype(int) % 256), "two": ("i2", two.astype(int))}
