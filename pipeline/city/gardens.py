"""Front yards of terraced houses, semi-detached houses and bungalows: the car porch, the wall along the street and its gate.
And the roof over the way into offices, hotels and condominium towers.

    python pipeline/city/gardens.py

Nobody publishes these. What is recorded is where the house stands and where the pavement or the road begins, and the yard is
the ground between the two. Run it again after the building tiles, the terrain, the streets, the trees, the footpaths or fences.py change. See docs/city/gardens.md.
"""
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import publish  # noqa: E402
from config import OUT  # noqa: E402
from decks import Ground  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import boundaries, discs, fences  # noqa: E402
from placement import asphalt, base, files, footpaths, lots, network  # noqa: E402
from space import polygons  # noqa: E402

HOUSE, ROW, TOWER, GLASS, GRID, HOTEL = 8, 9, 6, 11, 12, 13    # b_style, and the last is a b_cat
FAR = 14.                                   # metres from a house to the street, at the most
WALL, PAVED, PORCH, CAR, LEFT, RIGHT, ENTRY, POSTS = 1, 2, 4, 8, 16, 32, 64, 128     # p_kind, added up. Left and right as seen from the house
NARROW, LONG = 1.5, 4.7                     # metres: the shallowest yard with a wall, and the shallowest with room for a car
CARS = .55                                  # share of porches with a car, a guess


def chance(xy, k):
    """A number from 0 to 1 that stays the same for the same house."""
    v = np.sin(np.round(xy[:, 0], 1) * 12.9898 + np.round(xy[:, 1], 1) * 78.233 + k * 37.719) * 43758.5453
    return v - np.floor(v)


def rectangle(at, along, way, a, b, near, far):
    """Per row: from a to b metres along the wall, and from near to far metres off it."""
    c = [at + along * u[:, None] + way * v[:, None] for u, v in ((a, near), (b, near), (b, far), (a, far))]
    return shapely.polygons(np.stack(c, 1))


def nearest(shape, at, way, tree, most, own=None):
    """How far out of `at`, along `way`, each shape first meets something in the tree."""
    out = np.full(len(shape), most)
    i, j = tree.query(shape, predicate="intersects")
    if own is not None:
        i, j = i[j != own[i]], j[j != own[i]]
    part = shapely.intersection(shape[i], tree.geometries[j])
    xy, k = shapely.get_coordinates(part, return_index=True)
    np.minimum.at(out, i[k], ((xy - at[i[k]]) * way[i[k]]).sum(1))
    return np.maximum(out, 0)


def fronts(geom, street, solid, own, least=3., one=True):
    """For each house the side that looks at the nearest street: direction, and the wall as two distances along it and one out."""
    ring = shapely.get_exterior_ring(geom)
    xy, k = shapely.get_coordinates(ring, return_index=True)
    e = np.flatnonzero(k[1:] == k[:-1])
    v = xy[e + 1] - xy[e]
    size = np.hypot(*v.T)
    e, v, size = e[size > least], v[size > least], size[size > least]
    k = k[e]
    way = np.column_stack([v[:, 1], -v[:, 0]]) / size[:, None]
    way *= np.where(shapely.is_ccw(ring[k]), 1, -1)[:, None]
    mid = xy[e] + v / 2
    if not one:                                                            # every long side, for the caller to choose from
        return k, way, np.column_stack([-way[:, 1], way[:, 0]]), mid, size
    ray = shapely.linestrings(np.stack([mid + way * .05, mid + way * FAR], 1))
    road, house = nearest(ray, mid, way, street, 99.), nearest(ray, mid, way, solid, 99., own[k])
    good = np.flatnonzero((road < FAR) & (road < house))
    good = good[np.lexsort((road[good] - .25 * np.minimum(size[good], 8), k[good]))]
    k, first = np.unique(k[good], return_index=True)
    way = way[good[first]]
    along = np.column_stack([-way[:, 1], way[:, 0]])                       # towards the left hand of somebody who looks out
    xy, i = shapely.get_coordinates(ring[k], return_index=True)
    a, b, out = np.full(len(k), np.inf), np.full(len(k), -np.inf), np.full(len(k), -np.inf)
    u, o = (xy * along[i]).sum(1), (xy * way[i]).sum(1)
    np.minimum.at(a, i, u), np.maximum.at(b, i, u), np.maximum.at(out, i, o)
    return k, way, along, along * ((a + b) / 2)[:, None] + way * out[:, None], b - a


def floors(geom, ids, top, ground):
    """Height of each house's floor above the sea, as footing() in src/engine/solids.ts works it out."""
    _, who = np.unique(ids, return_inverse=True)
    xy, k = shapely.get_coordinates(shapely.get_exterior_ring(geom), return_index=True)
    last = np.r_[k[1:] != k[:-1], True]                                    # the first corner, once more
    xy, k = xy[~last], who[k[~last]]
    h, n = ground.at(xy), who.max() + 1
    mean, high, roof = np.bincount(k, h, n) / np.maximum(np.bincount(k, minlength=n), 1), np.full(n, -np.inf), np.zeros(n)
    np.maximum.at(high, k, h), np.maximum.at(roof, who, top)
    return np.maximum(np.maximum(mean, high + 1.5 - roof), np.minimum(high - .3, mean + 3))[who]


def entrances(b, solid, street, tarmac, things, passing, paths):
    """A roof over the way in, on the side nearest to a street where all of it stays clear of the road, of other buildings and of posts.

    Where people pass under it, it hangs from the wall."""
    own = np.flatnonzero(((b["style"] == GLASS) | (b["style"] == GRID) | (b["style"] == TOWER)) & (b["base"] == 0) & (b["top"] > 9) & (shapely.get_type_id(b["geom"]) == 3))
    k, way, along, at, size = fronts(b["geom"][own], None, None, None, 9., False)
    own, half = own[k], np.minimum(12, size / 2) / 2
    ray = shapely.linestrings(np.stack([at + way * .05, at + way * 60], 1))
    far = nearest(ray, at, way, street, 60.) - .4 * np.minimum(size, 40)
    done = np.zeros(len(own), int)                                        # decimetres deep
    for deep in (6., 3.2, 2.2, 1.5):
        g = rectangle(at, along, way, -half, half, np.full(len(own), .08), np.full(len(own), deep))
        ok = (done == 0) & ((deep < 6) | (b["cat"][own] == HOTEL))
        for tree, gap in ((tarmac, .4), (things, .1), (solid, 0)):
            i, j = tree.query(g, predicate="dwithin", distance=gap)
            ok[i[j != own[i]] if tree is solid else i] = False
        done[ok] = round(deep * 10)
    use = np.flatnonzero(done)
    use = use[np.lexsort((far[use], own[use]))]
    use = use[np.unique(own[use], return_index=True)[1]]
    deep = done[use] / 10
    foot = [shapely.points(at[use] + along[use] * (s * (half[use] - .5))[:, None] + way[use] * (deep - .45)[:, None]) for s in (1, -1)]
    held = deep > 3
    for f in foot:
        held[passing.query(f, predicate="dwithin", distance=.7)[0]] = False
    deep = np.where(held, deep, np.minimum(deep, 2.4))                     # nothing holds a deeper roof without posts
    print(len(use), "of", len(np.unique(own)), "offices, hotels and condominium towers have a roof over the way in,", int(held.sum()), "on posts")
    clear = nearest(rectangle(at[use], along[use], way[use], -half[use], half[use], np.full(len(use), .05), deep), at[use], way[use], paths, 99.)
    return own[use], way[use], at[use], half[use] * 2, deep, ENTRY + POSTS * held, np.minimum(clear, deep)


def main():
    b, water = base()
    low = b["base"] < 3.5
    b = {k: v[low] for k, v in b.items()}
    ground = Ground()
    level = floors(b["geom"], b["id"], b["top"], ground)
    size = shapely.area(b["geom"])
    home = np.flatnonzero(np.isin(b["style"], (HOUSE, ROW)) & (b["base"] == 0) & (b["top"] > 4) & (size > 35) & (size < 900) & (shapely.get_type_id(b["geom"]) == 3))
    paths = [polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], at) for at, s in files(OUT / "streets")]
    line, flags, _, road, half = network()
    ride_line = line[road == 0]
    ride = shapely.buffer(ride_line, np.maximum(half[road == 0], .8), cap_style="flat")
    walk, kind = footpaths()
    way_in = np.concatenate([shapely.buffer(walk, .5, quad_segs=1), ride])
    street = STRtree(np.concatenate([asphalt(), *paths, way_in]))
    solid = STRtree(b["geom"])
    k, way, along, at, wide = fronts(b["geom"][home], street, solid, home)
    home = home[k]
    ok = (wide > 3.6) & (wide < 30)
    home, way, along, at, wide = home[ok], way[ok], along[ok], at[ok], wide[ok]
    print(len(home), "houses with a side to the street")

    # ---- how deep the yard is before something else begins. A little narrower, so that neighbours do not count
    spot, radius, soft = discs()
    h = wide / 2
    strip = rectangle(at, along, way, -h + .25, h - .25, np.full(len(h), .05), np.full(len(h), FAR))
    public = nearest(strip, at, way, street, FAR)
    things = np.concatenate([shapely.buffer(shapely.points(spot[~soft]), radius[~soft] + .1, quad_segs=2), fences(), boundaries(), lots(), water])
    house, thing = nearest(strip, at, way, solid, FAR, home), nearest(strip, at, way, STRtree(things), FAR)
    deep = np.floor((np.minimum(np.minimum(public, house), thing) - .25) * 10) / 10
    # Only where the street really ends the yard. A lamp post or a tree on the way there stays outside the wall
    wall = (public < house) & (public < FAR - .1) & (deep >= NARROW)
    lift = level[home] - ground.at(at + way * .5)
    drop = ground.at(at + way * np.maximum(deep, .5)[:, None]) - ground.at(at + way * .5)

    porch = (deep >= LONG) & (lift < 1.3) & (lift > -.6) & (np.abs(drop) < 1) & (chance(at, 1) < .9)
    car = porch & (chance(at, 2) < CARS) & (wide > 4.4) & (np.abs(lift) < .8)
    kinds = wall * WALL + (wall | porch) * PAVED + porch * PORCH + car * CAR
    use = wall | porch
    # Two houses may claim the same ground at a corner. The one with less of it steps back
    yard = rectangle(at, along, way, -h + .3, h - .3, np.full(len(h), .1), np.maximum(deep, .2))
    n = np.flatnonzero(use)
    i, j = STRtree(yard[n]).query(yard[n], predicate="intersects")
    i, j = n[i], n[j]
    clash = (i != j) & (shapely.area(shapely.intersection(yard[i], yard[j])) > .5)
    area = wide * deep
    lose = np.where(area[i] < area[j], i, np.where(area[i] > area[j], j, np.maximum(i, j)))[clash]
    use[lose] = False
    # Neighbours share the wall between them: the deeper yard draws it
    n = np.flatnonzero(use & wall)
    for bit, s in ((LEFT, 1), (RIGHT, -1)):
        q = shapely.points(at[n] + along[n] * (s * h[n])[:, None] + way[n] * (deep[n] / 2)[:, None])
        i, j = STRtree(yard[n]).query(q, predicate="dwithin", distance=1.2)
        i, j = n[i], n[j]
        kinds[np.setdiff1d(n, i[(i != j) & ((deep[i] < deep[j]) | ((deep[i] == deep[j]) & (i < j)))])] += bit
    print('no wall:', dict(shallow=int((deep < NARROW).sum()), blocked=int(((deep >= NARROW) & (public >= house)).sum()), far=int((public > FAR - .2).sum())))
    print({name: int((kinds[use] & bit > 0).sum()) for name, bit in dict(wall=WALL, porch=PORCH, car=CAR, left=LEFT, right=RIGHT).items()}, "of", int(use.sum()), "| lost to a neighbour", len(np.unique(lose)))
    print("depth, 10th 50th 90th:", np.percentile(deep[use], [10, 50, 90]), " lift:", np.percentile(lift[use], [1, 10, 50, 90, 99]).round(2))

    of, way2, at2, wide2, deep2, kinds2, clear2 = entrances(b, solid, street, STRtree(np.concatenate([asphalt(), ride])), STRtree(np.concatenate([things, water])), STRtree(np.concatenate([walk, ride_line])), STRtree(way_in))
    lift2 = level[of] - ground.at(at2 + way2 * .5)
    way, at, wide, deep, kinds = (np.concatenate([u[use], v]) for u, v in ((way, way2), (at, at2), (wide, wide2), (deep, deep2), (kinds, kinds2)))
    lift, drop = np.concatenate([lift[use], lift2]), np.concatenate([drop[use], clear2])
    mid = at + way * (np.maximum(deep, 1) / 2)[:, None]                    # an item stands in the middle of its yard
    checks = [dict(name=n, lat=la, lon=lo, within=150, url=f"https://en.wikipedia.org/wiki/{u}") for n, la, lo, u in CHECKS]
    publish("gardens", "Front yards and entrances", mid, heading=np.arctan2(way[:, 0], way[:, 1]) % (2 * np.pi), kind=kinds,
            items={"p_wide": ("u1", np.rint(np.minimum(wide, 25.4) * 10).astype(int)), "p_deep": ("u1", np.rint(deep * 10).astype(int)),
                   "p_lift": ("i2", np.rint(np.clip(lift, -6, 6) * 20).astype(int)), "p_drop": ("i2", np.rint(np.clip(drop, -6, 6) * 20).astype(int)),
                   "p_turn": ("i2", turn_rest(way))},
            sources=[OSM], measured="where each house stands and where the pavement or road in front of it begins",
            estimated="everything in between: walls, gates, car porches and cars, how deep each yard is, and where the way into an office or tower is", checks=checks)


def turn_rest(way):
    """What the byte of the heading leaves out, in 1/100 of its step, so that a wall lies flat against its house."""
    turn = np.arctan2(way[:, 0], way[:, 1]) % (2 * np.pi) / (2 * np.pi) * 256
    return np.rint((turn - np.rint(turn)) * 100).astype(int)


CHECKS = [("Serangoon Gardens", 1.3636, 103.8659, "Serangoon_Gardens"), ("Opera Estate", 1.3178, 103.9247, "Opera_Estate"), ("Sembawang Hills Estate", 1.3727, 103.8290, "Sembawang_Hills_Estate")]

if __name__ == "__main__":
    main()
