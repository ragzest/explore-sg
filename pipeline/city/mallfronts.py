"""The main entrances of shopping centres: a tall glass front, a canopy over the doors, and a screen beside it.

    python pipeline/city/mallfronts.py

Nobody publishes where the doors of a mall are. What is recorded is where its walls, the streets, the footpaths and the station
exits are, so the doors go in the walls that most people arrive at. Run it again after any of these change, and names.py after it,
which puts the mall's name over the doors. See docs/city/mallfronts.md.
"""
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import publish, scene  # noqa: E402
from decks import Ground  # noqa: E402
from gardens import chance, floors, fronts, nearest, rectangle, turn_rest  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import boundaries, discs, fences  # noqa: E402
from placement import asphalt, base, footpaths, lots, network  # noqa: E402
from space import items as placed  # noqa: E402

MALL, SHOP = 13, 8.                     # b_style, and how wide a shop bay is in src/engine/facades.ts
FRAME, STREET = .9, 45.                 # metres the frame stands out from the wall, and how far away the street may be
APART = 55.                             # metres between two entrances of one mall
SIGN = 6.4                              # metres under the roof that stay free for the name of the mall
MOST = 28.                              # metres above the street that glass fronts and screens stay under, where a mall is part of a tower
SCREEN = 9.                             # metres a screen and its rim take up along the wall


ION, TANGS, TOWER = 10, 11, 12           # p_kind of what src/city/mallfronts/known.ts draws
KNOWN = [(ION, (1.3040, 103.8319), 13), (TANGS, (1.30508, 103.83290), 12), (TOWER, (1.30512, 103.83286), 11)]     # kind, latitude and longitude, b_style


def main():
    b, water = base()
    ground, area = Ground(), shapely.area(b["geom"])
    level = floors(b["geom"], b["id"], b["top"], ground)
    # Some malls are drawn as a low ground floor with the rest over it. Their walls are those of the upper part, and the frame reaches down
    use = np.flatnonzero((b["style"] == MALL) & (b["base"] < 6) & (b["top"] > 7) & (area > 700) & (shapely.get_type_id(b["geom"]) == 3))
    k, way, along, wall, size = fronts(b["geom"][use], None, None, None, 11., False)
    own = use[k]
    # ---- every pair of shop bays that could be the way in
    bays = np.maximum(1, np.floor(size / SHOP + .5)).astype(int)
    two = (bays > 2).astype(int)
    n = bays - two
    e = np.repeat(np.arange(len(n)), n)
    slot = np.arange(len(e)) - np.repeat(np.cumsum(n) - n, n)
    bay = size[e] / bays[e]
    wide = np.minimum((1 + two[e]) * bay - .4, 16.)
    at = wall[e] + along[e] * ((slot + (1 + two[e]) / 2) * bay - size[e] / 2)[:, None]
    way, along, own = way[e], along[e], own[e]
    top = np.minimum(b["top"][own], MOST)

    line, flags, _, road, half = network()
    flat = road == 0
    tarmac = STRtree(np.concatenate([asphalt(), shapely.buffer(line[flat], np.maximum(half[flat], .8), cap_style="flat"), lots()]))
    walk, _ = footpaths()
    spot, radius, soft = discs()
    solid = STRtree(b["geom"])
    things = STRtree(np.concatenate([shapely.buffer(shapely.points(spot[~soft]), radius[~soft] + .1, quad_segs=2), fences(), boundaries(), water]))

    def free(wide, near, far, checks):
        g = rectangle(at, along, way, -wide / 2, wide / 2, np.full(len(at), near), np.full(len(at), far))
        ok = np.ones(len(at), bool)
        for tree, gap in checks:
            i, j = tree.query(g, predicate="dwithin", distance=gap)
            if tree is solid:                                             # what hangs over the pavement is in the way too
                i = i[(j != own[i]) & (b["base"][j] < 9)]
            ok[i] = False
        return ok
    ok = free(wide, .1, FRAME + .3, ((tarmac, .2), (STRtree(walk), .2), (things, .1), (solid, 0)))
    ok &= free(wide - 2, .1, 6., ((solid, 0),))
    foot = ground.at(at + way * 1.5)
    lift = level[own] - foot
    ok &= (lift < 2.2) & (lift > -.5) & (np.abs(ground.at(at + way * .5 + along * wide[:, None] / 2) - ground.at(at + way * .5 - along * wide[:, None] / 2)) < .6)
    deep = np.zeros(len(at))                                              # the canopy hangs from the wall, over people but not over cars
    for d in (4.5, 3.4, 2.4):
        deep[(deep == 0) & free(wide + 1, .1, d, ((tarmac, .5), (things, .05), (solid, 0)))] = d

    # ---- which of them people arrive at
    ray = shapely.linestrings(np.stack([at + way * .1, at + way * STREET], 1))
    street = STRtree(np.concatenate([asphalt(), shapely.buffer(walk, .5, quad_segs=1)]))
    far = nearest(ray, at, way, street, 99.)
    shut = nearest(ray, at, way, solid, 99., own)
    ok &= (far < STREET) & (far < shut + 1)
    exits = placed("exits")[0]
    i, d = STRtree(shapely.points(exits)).query_nearest(shapely.points(at + way * 6), max_distance=150, return_distance=True, all_matches=False)
    station = np.full(len(at), 150.)
    station[i[0]] = d
    middle = 1 - np.abs((slot + (1 + two[e]) / 2) / bays[e] * 2 - 1)
    score = np.exp(-far / 25) + 1.4 * np.exp(-station / 45) + .5 * np.minimum(size[e], 80) / 80 + .3 * middle + .4 * (deep > 0) + .3 * two[e]
    kept = []
    for i in np.argsort(-score, kind="stable"):
        if not ok[i]:
            continue
        same = [q for q in kept if b["id"][own[q]] == b["id"][own[i]] or np.hypot(*(at[q] - at[i])) < 25]
        most = 1 + int(area[own[i]] > 2500) + int(area[own[i]] > 7000) + int(area[own[i]] > 14000)
        if len(same) < most and all(np.hypot(*(at[q] - at[i])) > APART or way[q] @ way[i] < .3 and np.hypot(*(at[q] - at[i])) > 30 for q in same):
            kept.append(i)
    kept = np.array(kept)
    main_ = np.array([not any(b["id"][own[q]] == b["id"][own[i]] for q in kept[:n]) for n, i in enumerate(kept)])     # the best one of each mall

    # ---- how high the glass goes, and which side has room for a screen
    clear = np.maximum(top - SIGN, 0) * (top > 13)
    tall = np.where(main_ | (chance(at[kept], 3) < .4), clear[kept], 0)
    left, right = size[e] / 2 - ((at - wall[e]) * along).sum(1) - wide / 2, size[e] / 2 + ((at - wall[e]) * along).sum(1) - wide / 2
    room = [free_side(solid, b, at, along, way, own, wide, s) & (u > SCREEN) & (top > 16) for s, u in ((1, left), (-1, right))]
    side = np.where(room[0], 1, np.where(room[1], 2, 0))[kept] * main_
    design = (chance(at[kept], 7) * 4).astype(int)
    print(len(np.unique(b["id"][use])), "malls,", len(np.unique(b["id"][own[kept]])), "with an entrance,", len(kept), "entrances,", int((deep[kept] > 0).sum()), "with a canopy,", int((tall > 0).sum()), "with a glass front to the roof,", int((side > 0).sum()), "screens")

    # ---- malls that everybody knows by their shape. Their own code draws them from the outlines on the map
    known, outline = [], []
    for kind, near, style in KNOWN:
        near = scene(near[1], near[0])[0]
        i = np.flatnonzero(shapely.dwithin(b["geom"], shapely.Point(near), 30) & (b["base"] < 1) & (area > 1500) & (b["style"] == style))
        i = i[np.argmin(shapely.distance(b["geom"][i], shapely.Point(near)))]
        g = shapely.geometry.polygon.orient(b["geom"][i].simplify(.4))
        c = np.array(g.centroid.coords[0])
        known.append((c, kind, b["top"][i], level[i] - ground.at(c[None])[0]))
        outline.append(shapely.get_coordinates(g.exterior)[:-1] - c)

    def add(v, more):
        return np.concatenate([v, more])
    zero = np.zeros(len(known))
    publish("mallfronts", "Mall entrances", add(at[kept] + way[kept] * .5, [k[0] for k in known]), heading=add(np.arctan2(way[kept, 0], way[kept, 1]) % (2 * np.pi), zero), kind=add(design, [k[1] for k in known]),
            items={"p_wide": ("u1", np.rint(add(wide[kept] * 10, zero))), "p_deep": ("u1", np.rint(add(deep[kept] * 10, zero))), "p_tall": ("u2", np.rint(add(tall * 10, zero))),
                   "p_top": ("u2", np.rint(add(top[kept] * 10, [k[2] * 10 for k in known]))), "p_side": ("u1", add(side, zero)), "p_lift": ("i2", np.rint(add(lift[kept] * 20, [k[3] * 20 for k in known]))),
                   "p_turn": ("i2", add(turn_rest(way[kept]), zero))},
            extra={"known.bin": {"k_kind": ("u1", np.array([k[1] for k in known])), "k_n": ("u2", np.array([len(o) for o in outline])), "k_xy": ("i2", np.rint(np.concatenate(outline) * 40).ravel())}},
            sources=[OSM], measured="where the walls of each mall, the streets, the footpaths and the station exits are",
            estimated="where the doors are, and everything about them: the glass front, the canopy and the screens with their made-up pictures; the sizes of ION's canopy and of Tangs' roofs, judged from photographs",
            checks=[dict(name=n, lat=la, lon=lo, within=80, url="https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view") for n, la, lo in CHECKS])


def free_side(solid, b, at, along, way, own, wide, s):
    """No other building in front of the wall beside the way in, where a screen would hang."""
    u = np.sort(np.stack([s * wide / 2, s * (wide / 2 + SCREEN)]), 0)
    g = rectangle(at, along, way, u[0], u[1], np.full(len(at), .1), np.full(len(at), 8.))
    i, j = solid.query(g, predicate="intersects")
    ok = np.ones(len(at), bool)
    ok[i[j != own[i]]] = False
    return ok


# Station exits that LTA surveyed, each beside a mall with a way in
CHECKS = [("Orchard station Exit 6, beside Wisma Atria", 1.30365, 103.83232), ("Tampines station Exit B, beside Tampines Mall", 1.35354, 103.94509),
          ("Serangoon station Exit E, beside Nex", 1.35082, 103.87290), ("Woodlands station Exit 1, beside Causeway Point", 1.43670, 103.78574),
          ("Bishan station Exit E, beside Junction 8", 1.35103, 103.84843)]

if __name__ == "__main__":
    main()
