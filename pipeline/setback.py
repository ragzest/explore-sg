"""Take buildings off the asphalt of the streets. Usage, after kerbs.py: python pipeline/setback.py

Many outlines come from satellite pictures and lie a few metres off, so that houses stand with a corner on the road. The edge of the
road is better known: LTA surveyed most kerbs. Here
- a building from a satellite picture that touches the asphalt moves away from it, by MOST_M at the most, together with those built on
  to it, if there is room: off every other building, footpath, bus shelter, tree and post;
- where there is no room, what lies on the asphalt is cut off. So are houses that people drew in OpenStreetMap. Their other buildings
  stay whole: those are drawn with care, and a drive that runs under a porch is asphalt too;
- a small nameless outline from a satellite picture that lies mostly on the asphalt is no building and goes.
kerbs.py does this for the lanes alone, and for all kinds of building. This leaves HDB blocks, roofs on posts and what is below a flyover
as they are. Edits public/data/tiles in place and changes nothing when run again.
"""
import collections
import json
import sys

import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely import STRtree
from shapely.affinity import translate

import heights as H
import overlaps as O
import styles as S
from config import OUT, ROOT, TILE_M
from container import pack, unpack

sys.path.insert(0, str(ROOT / "pipeline" / "city"))
from obstacles import discs  # noqa: E402
from openings import opened  # noqa: E402
from placement import BIKE, BRIDGE, CAR, asphalt, footpaths, lots, network, stops  # noqa: E402

CLEAR_M = 4               # what starts higher than this can be driven under
MOST_M, STEP_M = 4., .5   # how far a building may move, and the steps in which places are tried
ROOM_M = .6               # between a moved building and the asphalt
APART_M = .3              # between a moved building and its neighbours. Nearer than this it is built on to them
PATH_M = .9               # between a moved building and the middle of a footpath
LEAST_M2 = .5             # on the asphalt that counts
HOMES = S.HOUSE, S.HOUSE_ROW
SMALL_M2, LOW_M = 300, 12
MOSTLY = .55              # of an outline on the asphalt: then it is a lorry, a tree or a shade on the picture
A = np.arange(24) * np.pi / 12
SPOTS = np.concatenate([np.column_stack([np.sin(A), np.cos(A)]) * r for r in np.arange(STEP_M, MOST_M + .01, STEP_M)])


def place(shape, road, others, ways, room):
    """The shortest way out of the road for this shape, as (east, north), or None. It keeps `room` metres off each of `ways`, unless it is
    nearer to it already: then it comes no nearer."""
    now = shapely.distance(shape, ways)
    if (~shapely.covers(shape, ways[now < .05])).any():     # it stands against one, so every way could be the wrong one
        return None
    room = np.minimum(room, now)
    moved = shapely.transform(np.repeat(np.array([shape], object), len(SPOTS)), lambda c: c + np.repeat(SPOTS, len(c) // len(SPOTS), axis=0))
    shapely.prepare(moved)
    ok = shapely.distance(moved, road) >= ROOM_M
    if not others.is_empty:
        ok[ok] = shapely.distance(moved[ok], others) >= APART_M
    return next((SPOTS[k] for k in np.flatnonzero(ok) if (shapely.distance(moved[k], ways) >= room - .01).all()), None)


def cut(o, road, own, named):
    """What is left of a part when what lies on the road is cut off. `own` is false for an outline from a satellite picture."""
    left = [p for p in O.tidy(shapely.difference(o.g, road.buffer(.3).simplify(.25), grid_size=.1), .1) if p.area > 6]
    rest = sum(p.area for p in left) / o.g.area
    if not own and not named and rest < 1 - MOSTLY and o.g.area < SMALL_M2 and o.top < LOW_M:
        return []
    if not left or rest < .5:            # the road is as likely to be wrong here
        return [o]
    return [o.but(p) for p in left]


def sort(solids, sketch, named, road, ways, room, free=True):
    """`solids` with keys of the building each belongs to. `sketch` and `named` tell for each if it is from a satellite picture, and if it
    has a name, `free` if it may be changed at all. A building keeps `room` metres off each of `ways`. Returns {place in the list: list of solids} for those that change."""
    g = np.array([o.g if o.g.is_valid else o.g.buffer(0) for o in solids], object)
    fit = np.array([o.base < CLEAR_M and o.look["b_style"] != S.CANOPY and o.look["b_cat"] != H.SHELTER and o.look["b_src"] != H.SRC_HDB
                    and o.look["b_roof"] < S.SHAPED["dome"] and not S.HDB_SLAB <= o.look["b_style"] <= S.HDB_TOWER for o in solids]) & free
    fit &= sketch | np.isin([o.look["b_style"] for o in solids], HOMES)
    tar = STRtree(road)
    a, b = tar.query(g, predicate="intersects")
    a, b = a[fit[a]], b[fit[a]]
    on = np.zeros(len(g))
    np.add.at(on, a, shapely.area(shapely.intersection(g[a], road[b])))
    bad = np.flatnonzero(on > LEAST_M2)
    # Houses that are built on to one another move together, and so do the parts of one building
    tree = STRtree(g)
    i, j = tree.query(g, predicate="dwithin", distance=APART_M)
    key = np.unique([o.key for o in solids], axis=0, return_inverse=True)[1].ravel()
    first = np.unique(key, return_index=True)[1][key]
    group = connected_components(coo_matrix((np.ones(len(i) + len(key)), (np.r_[i, np.arange(len(key))], np.r_[j, first])), shape=(len(g),) * 2))[1]
    members = collections.defaultdict(list)
    for k in np.flatnonzero(np.isin(group, group[bad])):
        members[group[k]].append(k)
    hold = STRtree(ways)
    out, count = {}, collections.Counter()
    for ks in members.values():
        ks = np.array(ks)
        ill = ks[on[ks] > LEAST_M2]
        shape, way = shapely.union_all(g[ks]), None
        mostly = on[ill] > MOSTLY * shapely.area(g[ill])
        if sketch[ks].all() and fit[ks].all() and not mostly.any() and shape.area < 4000:
            near = shapely.union_all(road[tar.query(shape, predicate="dwithin", distance=MOST_M + 2)])
            others = np.setdiff1d(tree.query(shape, predicate="dwithin", distance=2 * MOST_M + 1), ks)     # those may have moved themselves
            by = hold.query(shape, predicate="dwithin", distance=MOST_M + 2)
            way = place(shape, near, shapely.union_all(g[others]), ways[by], room[by])
        if way is not None:
            for k in ks:
                o = solids[k]
                g[k] = translate(g[k], *way)
                out[k] = [O.Solid(translate(o.g, *way), o.base, o.top, o.lo, o.look, o.key, o.order, o.raw and [r + way for r in o.raw])]
            count["moved"] += len(ks)
            count["steps"] += np.hypot(*way) * len(ks)
            continue
        for k in ill:
            where = shapely.union_all(road[tar.query(g[k], predicate="dwithin", distance=1)])
            new = cut(solids[k], where, not sketch[k], named[k])
            if new != [solids[k]]:
                out[k] = new
            count["gone" if not new else "left" if new == [solids[k]] else "cut back"] += 1
    return out, count


def in_the_way():
    """What a building may not be moved on to, and the metres it keeps off each: paths, bus shelters, parked cars, trees and posts."""
    walk, kind = footpaths()
    line, flags, _, level, half = network()
    ride = (flags & BIKE > 0) & (flags & CAR == 0) & (level == 0)
    xy, r, soft = discs()
    things = [(walk[kind != 9], PATH_M), (line[ride], np.maximum(half[ride], PATH_M)), (stops(), .3), (lots(), .3), (shapely.points(xy[~soft]), r[~soft])]
    return np.concatenate([g for g, _ in things]), np.concatenate([np.broadcast_to(np.asarray(m, float), len(g)) for g, m in things])


def fixed(solids):
    """The buildings to leave alone: those with a street on top or upper floors of their own, and those that a part of the city replaces, which it finds by a point."""
    g, base = np.array([o.g for o in solids], object), np.array([o.base for o in solids])
    line, flags, _, level, half = network()
    high = ((flags & BRIDGE > 0) | (level > 0)) & (flags & CAR > 0)
    under = STRtree(shapely.buffer(line[high], half[high] + 1, cap_style="flat")).query(g, predicate="intersects")[0]      # the asphalt may be the one above
    gone = [json.loads(p.read_text()).get("replaces", []) for p in (ROOT / "public" / "city").glob("*/manifest.json")]
    gone.append(json.loads((ROOT / "src" / "engine" / "shapes.json").read_text())["gone"])
    replaced = STRtree(shapely.points(np.concatenate([np.reshape(p, (-1, 2)) for p in gone]))).query(g, predicate="intersects")[0]
    up = np.flatnonzero(base > .5)
    holds = STRtree(g[up]).query(g, predicate="intersects")
    holds = holds[0][up[holds[1]] != holds[0]]
    keys = {solids[k].key for k in (*under, *replaced, *holds)}
    return np.array([o.key in keys for o in solids])


def main():
    road = shapely.get_parts(shapely.get_parts(shapely.make_valid(asphalt())))
    road = opened(road[shapely.get_type_id(road) == 3])
    ways, room = in_the_way()
    files, solids, sketch, named = [], [], [], []
    for f, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        path, at = OUT / "tiles" / f"{f}.bin", np.array([(tx + .5) * TILE_M, (ty + .5) * TILE_M])
        s, meta = unpack(path.read_bytes())[1], json.loads((OUT / "tiles" / f"{f}.json").read_text())
        mine = O.read(s, 10, at, lambda k, s=s, f=f: (f, int(s["b_id"][k])), len(solids), False)
        files.append((path, at, s, len(solids), len(mine)))
        sketch += ["o" not in meta[k] for k in s["b_id"]]
        named += ["n" in meta[k] for k in s["b_id"]]
        solids += mine
    free = ~fixed(solids)
    now, new = list(enumerate(solids)), {}              # (place in the list at first, solid)
    for _ in range(4):                                  # one that moves may make room for another
        of = np.array([k for k, _ in now])
        out, count = sort([o for _, o in now], np.array(sketch)[of], np.array(named)[of], road, ways, room, free[of])
        print(dict(count), "mean", round(count["steps"] / max(1, count["moved"]), 2), "m")
        if not out:
            break
        now = [(k, p) for i, (k, o) in enumerate(now) for p in out.get(i, [o])]
        new.update({of[i]: [] for i in out})
    for k, o in now:
        if k in new:
            new[k].append(o)
    for path, at, s, first, n in files:
        if any(k in new for k in range(first, first + n)):
            path.write_bytes(pack(O.write(s, [o for k in range(first, first + n) for o in new.get(k, [solids[k]])], 10, at)))


if __name__ == "__main__":
    main()
