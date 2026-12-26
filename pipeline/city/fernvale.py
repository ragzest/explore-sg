"""The estate around Block 415B Fernvale Link: the car park deck between the blocks with its lawn, playground and pavilions, and the
condominium with red roofs across Buangkok Drive.

    python pipeline/city/fernvale.py

Outlines are mapped. What they look like follows photographs, see docs/city/fernvale.md. Run it again after a tile rebuild.
"""
import json
import re
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import DEST, ROOT, UNIT, data_gov, open_data, publish  # noqa: E402
from config import OUT, TILE_M  # noqa: E402
from container import pack, unpack  # noqa: E402
from decks import Ground  # noqa: E402
from placement import CAR, footpaths, network  # noqa: E402
from space import Space, polygons  # noqa: E402

HDB, STOPS = "d_16b157c52ed637edd6ba1232e026258d", "d_3f172c6feb3f4f92a2f47d93eed2908a"
DECK, CONDO, LINK = range(3)                            # p_kind
TILE = (3, 2)
PODIUM = (5205., 3295.)                                 # a point in the deck, and one in each roof on it
ROOFS = ((5186., 3239.), (5213., 3352.))
TOWERS = ((5219, 3198), (5146, 3213), (5250, 3254), (5151, 3273), (5161, 3330), (5168, 3390), (5250, 3383), (5251, 3315))
CONDOS = ((5175, 3102), (5102, 3119), (5027, 3126), (5120, 3062), (5023, 3067), (5098, 3002))
LEVEL = 4.4                                             # metres above the sea: the pavement of Buangkok Drive beside the deck
LAWN, PATH, BED, GREEN, ORANGE, YELLOW, RIM = range(7)    # what a piece of the deck is
PLAY, SWEEP = (5207., 3235.), 8.6                       # middle and radius of the playground
TREE, HEDGE, SHRUB, SMALL, VINE = range(5)                  # what grows on the deck
STREET = 8                                              # added to these on the median of the road, whose plants stand on the land
DRIVE = (5126, 3110, 5236, 3190)                        # the part of Buangkok Drive that has a median and was photographed
GREEN_FROM, HEDGE_FROM = 5160, 5196                     # east of here the median has grass, and hedges
FRONT = (5076, 3095, 5238, 3170)                        # where the condominium faces that road
BRIDGE = (5250, 3095, 5330, 3150)                       # the bridge at its eastern end, with a noise barrier on either side
STOP_AT = ((5172.8, 3171.6), (5172.8, 3151.5))          # its two bus stops


def buildings():
    index = json.loads((OUT / "index.json").read_text())["tiles"]
    i = next(k for k, t in enumerate(index) if (t[0], t[1]) == TILE)
    _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
    return polygons(s["b_xy"].reshape(-1, 2) / 10, s["b_n"], s["b_rings"], (np.array(TILE) + .5) * TILE_M), s["b_id"], s["b_style"]


def solid(g):
    return Polygon(g.exterior) if g.geom_type == "Polygon" else shapely.union_all([Polygon(p.exterior) for p in g.geoms])


def pick(shapes, styles, at, style=None):
    """The mapped outline around a point, or the nearest one: the middle of a block with wings may lie outside it."""
    hit = [k for k, g in enumerate(shapes) if g.distance(Point(at)) < 8 and (style is None or styles[k] == style)]
    assert hit, f"no building at {at}: has the map changed?"
    return min(hit, key=lambda k: (round(shapes[k].distance(Point(at)), 1), shapes[k].area))


def pieces(shape, kind, height, size):
    """Triangles that follow the height of the deck, cut along a grid so that a picture can repeat on them."""
    out, (x0, y0, x1, y1) = [], shape.bounds
    for i in range(int(x0 // size), int(x1 // size) + 1):
        for j in range(int(y0 // size), int(y1 // size) + 1):
            for p in shapely.get_parts(shape.intersection(box(i * size, j * size, (i + 1) * size, (j + 1) * size))):
                if p.geom_type == "Polygon" and p.area > .01:
                    for t in shapely.get_parts(shapely.constrained_delaunay_triangles(p)):
                        out.append(shapely.get_coordinates(shapely.orient_polygons(t))[:3])
    xy = np.array(out).reshape(-1, 2)
    return np.column_stack([xy, height(xy)]), np.full(len(out), kind)


def scatter(area, gap, tries, seed):
    """Points in an area that keep their distance."""
    rng, (x0, y0, x1, y1), got = np.random.default_rng(seed), area.bounds, []
    shapely.prepare(area)
    for x, y in rng.uniform((x0, y0), (x1, y1), (tries, 2)):
        if area.contains(Point(x, y)) and all((x - a) ** 2 + (y - b) ** 2 > gap * gap for a, b in got):
            got.append((x, y))
    return np.array(got).reshape(-1, 2)


def runs(line, gap, off=0.):
    """Points along lines with their headings."""
    out = []
    for g in shapely.get_parts(line):
        if g.length < gap:
            continue
        n = int(g.length // gap)
        for d in (np.arange(n) + .5) * g.length / n:
            a, b = g.interpolate(max(0, d - .3)), g.interpolate(min(g.length, d + .3))
            out.append((*g.interpolate(d).coords[0], np.arctan2(b.x - a.x, b.y - a.y)))
    return np.array(out).reshape(-1, 3)


def deck(shape, ids, styles, ground, space):
    podium = solid(shapely.union_all(shape[ids == ids[pick(shape, styles, PODIUM)]]).buffer(.15).buffer(-.15))
    towers = [solid(shape[pick(shape, styles, t, 4)]) for t in TOWERS]
    blocks = shapely.union_all(towers)
    roofs = [solid(shape[pick(shape, styles, r, 20)]) for r in ROOFS]
    whole = shapely.union_all([podium, blocks])
    floor = max(shapely.get_parts(podium.difference(blocks.buffer(.02))), key=lambda g: g.area)
    height = lambda xy: np.maximum(LEVEL, ground.at(np.asarray(xy, float).reshape(-1, 2)) + .3)

    # The playground: green, orange and yellow rubber in curved bands, inside a pale rim
    disc = Point(PLAY).buffer(SWEEP, 24)
    play = shapely.union_all([disc, Point(PLAY[0] - 4, PLAY[1] + 4).buffer(6.2, 24)]).intersection(floor.buffer(-1.2)).difference(blocks.buffer(1.5)).difference(roofs[0].buffer(-1.5))
    play = max(shapely.get_parts(play), key=lambda g: g.area)
    green = play.intersection(Point(PLAY[0] - 9, PLAY[1] + 6.5).buffer(10.5, 32))
    yellow = play.intersection(Point(PLAY[0] + 9, PLAY[1] - 8).buffer(8.2, 32)).difference(green)
    rim = play.buffer(.35).difference(play).intersection(floor)

    # Pebble-washed paths: around the blocks, under the pavilions, and from each block to the middle
    spine = LineString([(5205, 3222), (5196, 3252), (5199, 3300), (5204, 3340), (5207, 3378)])
    ways = [spine.buffer(1.8)] + [r.buffer(1.2) for r in roofs]
    ways += [LineString([p.coords[0] for p in nearest_points(t, spine)]).buffer(1.2) for t in towers]
    path = shapely.union_all(ways + [blocks.buffer(2.2)]).intersection(floor).difference(shapely.union_all([play, rim]))
    path = shapely.union_all([g for g in shapely.get_parts(path) if g.area > 4])
    rest = floor.difference(shapely.union_all([path, play, rim]))
    edge = LineString(whole.exterior.coords)
    bed = rest.intersection(edge.buffer(2.6))
    lawn = rest.difference(bed)
    floors = [pieces(g, k, height, s) for g, k, s in ((lawn, LAWN, 8), (path, PATH, 8), (bed, BED, 8), (green, GREEN, 4),
              (play.difference(shapely.union_all([green, yellow])), ORANGE, 4), (yellow, YELLOW, 4), (rim, RIM, 8))]

    # Plants. Trees keep away from the blocks, the paths and the playground
    grow = lawn.buffer(-1).difference(shapely.union_all([blocks.buffer(5.5), play.buffer(4), *[r.buffer(6) for r in roofs]]))
    trees = scatter(grow, 9, 6000, 415)
    # A tree belongs into a bed or a lawn, not over the ventilation box
    vents = [(PLAY[0] - 5.5, PLAY[1] + 15.5, .5), (5215., 3300., 1.6), (5190., 3355., 0.)]
    trees = trees[[min(np.hypot(x - v[0], y - v[1]) for v in vents) > 6 for x, y in trees]]
    small = scatter(bed.buffer(-.7), 9, 3000, 416)
    hedge = runs(edge.parallel_offset(1.3, "left" if shapely.is_ccw(edge) else "right").intersection(bed), 1.9)
    hedge = hedge[[np.hypot(*(small - h[:2]).T).min() > .1 for h in hedge]]
    shrubs = scatter(bed.buffer(-.4).difference(shapely.union_all([Point(h[:2]).buffer(.9) for h in hedge])), 1.7, 6000, 417)
    rng = np.random.default_rng(7)
    grows = [(x, y, TREE, rng.uniform(5.5, 8.5), 0) for x, y in trees] + [(x, y, SMALL, rng.uniform(2.6, 3.6), 0) for x, y in small]
    grows += [(x, y, HEDGE, 1.05, a) for x, y, a in hedge] + [(x, y, SHRUB, rng.uniform(.5, .95), rng.uniform(0, 6)) for x, y in shrubs]
    grows = np.array(grows)

    # The edge, a wall down to the land outside: beside a block it hangs in front of the block's own wall
    ring = shapely.get_coordinates(shapely.orient_polygons(whole.buffer(.06, join_style="mitre")).simplify(.12).exterior)[:-1]
    seg = np.concatenate([[a + (b - a) * k / n for k in range(n)] for a, b in zip(ring, np.roll(ring, -1, 0)) for n in [max(1, int(np.hypot(*(b - a)) // 6 + 1))]])
    nxt = np.roll(seg, -1, 0)
    mid = (seg + nxt) / 2
    own = shapely.distance(blocks, shapely.points(mid)) < .5
    # Ways into the car park, where a mapped service road ends at the deck
    streets = shapely.union_all(space._streets(TILE))
    doors = np.zeros(len(seg), bool)
    for d in ((5180.5, 3190.), (5215., 3398.)):
        near = np.argsort(np.hypot(*(mid - d).T) + 100 * (np.hypot(*(nxt - seg).T) < 3.6))[0]
        doors[near] = True
    walls = np.column_stack([seg, nxt, height(seg), height(nxt), own + 2 * doors])

    # Pale retaining wall between the pavement and the road below it, open where the covered way comes through
    red = shapely.union_all(space._red(TILE))
    link = np.array([[5183.2, 3176.4], [5190.4, 3190.6]])
    low = []
    for x in np.arange(5146, 5236, .5):
        cut = streets.intersection(LineString([(x, 3150), (x, 3196)]))
        parts = [g for g in shapely.get_parts(cut) if g.geom_type == "LineString" and g.bounds[3] > 3171]
        low.append((x, min(parts, key=lambda g: -g.bounds[1]).bounds[1] - .55 if parts else np.nan))
    low = np.array(low)
    ok = np.isfinite(low[:, 1]) & ~space.road(low, .3) & (shapely.distance(red, shapely.points(low)) > .5) & (np.abs(low[:, 0] - link[0, 0]) > 2.2)
    keep = np.flatnonzero(ok[1:] & ok[:-1] & (np.abs(np.diff(low[:, 1])) < .5))
    keep = keep[keep % 4 == 0]
    keep = keep[[ok[k:k + 5].all() and k + 4 < len(low) for k in keep]]
    bank = np.column_stack([low[keep], low[np.minimum(keep + 4, len(low) - 1)]])
    print(f"deck {floor.area:.0f} m2, {sum(len(k) for _, k in floors)} triangles, {len(trees)} trees, {len(hedge)} pieces of hedge, {len(shrubs)} shrubs, {len(seg)} pieces of edge, {len(bank)} of retaining wall")
    return dict(podium=podium, floors=floors, grows=grows, walls=walls, bank=bank, link=link, roofs=roofs, vents=vents, height=height)


@lru_cache(1)
def feet():
    line = footpaths()[0]
    return line[shapely.dwithin(line, box(*DRIVE), 20)]


def drive(space):
    """Buangkok Drive beside the deck: grass, trees and hedges on its median, concrete in its bus bays, and lamps. Follows the asphalt of streets.py."""
    lines, flags, cls, level, half = network()
    c = shapely.get_coordinates(shapely.line_interpolate_point(lines, .5, normalized=True))
    way = shapely.get_coordinates(shapely.get_point(lines, -1)) - shapely.get_coordinates(shapely.get_point(lines, 0))
    x0, y0, x1, y1 = DRIVE
    main = (flags & CAR > 0) & (cls == 2) & (level == 0) & (c[:, 0] > x0) & (c[:, 0] < x1) & (c[:, 1] > y0) & (c[:, 1] < y1) & (shapely.length(lines) > 60)
    there, back = (next(g for g, w in zip(lines[main], way[main]) if w[0] * s > 0) for s in (1, -1))      # to the east, on the north side, and to the west
    wide = half[main][0]
    asphalt = shapely.union_all(space._streets(TILE))
    between = Polygon([*there.coords, *back.coords]).buffer(0).intersection(box(x0, y0, x1, y1))
    median = max(shapely.get_parts(between.difference(asphalt)), key=lambda g: g.area)
    inner = median.buffer(-.35)
    grass = inner.intersection(box(GREEN_FROM, y0, x1, y1))
    left = lambda g, d: g.parallel_offset(d, "left")
    beside = shapely.union_all([shapely.buffer(left(g, wide + 2.5), 2.5, cap_style="flat") for g in (there, back)])
    bays = shapely.union_all([g for g in shapely.get_parts(asphalt.intersection(beside)) if g.area > 15])
    edge = shapely.union_all([shapely.buffer(g, wide + .05, cap_style="flat") for g in (there, back)])
    bays = bays.difference(edge)
    gutter = bays.intersection(shapely.boundary(asphalt).buffer(.42))
    flat = lambda xy: np.zeros(len(xy))
    floors = [pieces(g, k, flat, 4) for g, k in ((grass, 0), (bays.difference(gutter), 1), (gutter, 2))]

    middle = LineString([(there.interpolate(there.project(Point(p))).coords[0] + np.array(p)) / 2 for p in shapely.get_coordinates(shapely.line_interpolate_point(back, np.linspace(back.length, 0, 30)))])
    grows, rng = [], np.random.default_rng(67799)
    for x, y, a in runs(middle, 8.6):
        if grass.contains(Point(x, y)):
            grows.append((x, y, TREE + STREET, rng.uniform(7, 8.6), 0))
    trees = np.array([g[:2] for g in grows])
    for x, y, a in runs(middle, 1.45):
        if grass.contains(Point(x, y).buffer(.5)) and np.hypot(*(trees - (x, y)).T).min() > .9 and x < HEDGE_FROM and rng.random() < .6:
            grows.append((x, y + rng.uniform(-.4, .4), SHRUB + STREET, rng.uniform(.5, .95), rng.uniform(0, 6)))
    for d in (-.72, .72):
        for x, y, a in runs(middle.parallel_offset(d, "left"), 1.9):
            if x >= HEDGE_FROM and grass.buffer(-.3).contains(Point(x, y)):
                grows.append((x, y, HEDGE + STREET, .8, a))

    stops = np.array([p[:2] for p in STOP_AT])
    lamps = []
    for g in (there, back):
        for x, y, a in runs(left(g, wide + .9), 34):
            for step in (0, 4, -4, 8, -8):                    # along the kerb, until it stands clear of the bays, stops and paths
                p = np.array([x + np.sin(a) * step, y + np.cos(a) * step])
                if not (space.road(p, .5) | space.built(p, .5) | space.cycling(p, .3))[0] and np.hypot(*(stops - p).T).min() > 11 and shapely.distance(feet(), Point(p)).min() > .9:
                    lamps.append((*p, a + np.pi / 2))          # the arm points to the road
                    break
    print(f"Buangkok Drive: median {median.area:.0f} m2, {len(trees)} trees, {len(grows) - len(trees)} shrubs and hedges, bays {bays.area:.0f} m2, {len(lamps)} lamps")
    return floors, grows, np.array(lamps)


def bridge():
    """The outline of the road decks at the bridge, and the tops of their outer parapets where the noise barrier stands: x, y and metres above the land, from post to post."""
    _, s = unpack((OUT / "decks.bin").read_bytes())
    xy, n = s["d_xy"].reshape(-1, 2) / 10, s["d_n"].astype(int)
    x0, y0, x1, y1 = BRIDGE
    outline, sides = [], []
    for a, b in zip(np.cumsum(n) - n, np.cumsum(n)):
        p = xy[a:b]
        if not ((p > (x0, y0)) & (p < (x1, y1))).all(1).any() or np.hypot(*(p[-1] - p[0])) < 20:
            continue
        way = np.gradient(p, axis=0)
        way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
        left = np.column_stack([-way[:, 1], way[:, 0]])
        l, r = s["d_left"][a:b] / 10, s["d_right"][a:b] / 10
        outline.append(Polygon(np.concatenate([p + left * l[:, None], (p - left * r[:, None])[::-1]])).buffer(0))
        rail = (s["d_fit"][a:b] & 1 > 0) & (s["d_open"][list(np.cumsum(n)).index(b)] == 1)
        top = np.column_stack([p + left * (l[:, None] + .17), s["d_lift"][a:b] / 100 + np.where(s["d_lift"][a:b] > 80, .95, .12)])
        sides += [np.r_[top[k], top[k + 1]] for k in range(len(p) - 1) if rail[k] and rail[k + 1]]
    return shapely.union_all(outline), np.array(sides)


def front(space):
    """What grows between Buangkok Drive and the wall of the condominium: a trimmed hedge at the path, shrubs, trees, and a tall hedge that hides the wall."""
    at = lambda part: unpack((DEST / part / f"{TILE[0]}_{TILE[1]}.bin").read_bytes())[1]
    place = lambda s: s["p_xy"].reshape(-1, 2) * UNIT + (np.array(TILE) + .5) * TILE_M
    lines, flags, cls, level, _ = network()
    x0, y0, x1, y1 = FRONT
    near = shapely.intersects(lines, box(x0, y0, x1, y1)) & (flags & CAR > 0) & (cls == 2) & (level == 0)
    ends = [shapely.get_coordinates(g)[[0, -1]] for g in lines[near]]
    road = shapely.line_merge(shapely.union_all([g for g, e in zip(lines[near], ends) if e[1][0] < e[0][0]]))
    road = max(shapely.get_parts(road), key=lambda g: g.length)
    wall = place(at("fences"))[at("fences")["p_kind"] == 2]
    off = shapely.distance(road, shapely.points(wall))
    wall = wall[(off < 24) & (off > 10) & (wall[:, 0] > x0) & (wall[:, 0] < x1) & (wall[:, 1] < [road.interpolate(road.project(Point(p))).y for p in wall])]
    wall = LineString(wall[np.argsort(wall[:, 0])])
    own = Polygon([*wall.coords, *[c for c in road.coords if x0 < c[0] < x1 + 20]]).buffer(0)
    land = own.difference(shapely.union_all([wall.buffer(.55), *space._streets(TILE)])).difference(shapely.union_all([*shapely.buffer(feet(), 1.15), Point(STOP_AT[1]).buffer(11)]))
    land = land.difference(shapely.union_all(shapely.buffer(shapely.points(place(at("furniture"))), 1.2))).buffer(-.35)
    land = max(shapely.get_parts(land.buffer(-.2).buffer(.2)), key=lambda g: g.area) if land.geom_type == "Polygon" else shapely.union_all([g for g in shapely.get_parts(land) if g.area > 30])
    old = place(at("trees"))
    clear_of = lambda p, pts, d: not len(pts) or np.hypot(*(np.reshape(pts, (-1, 2)) - p).T).min() > d
    rng, grows = np.random.default_rng(792415), []
    for x, y, a in runs(wall.parallel_offset(1.15, "left"), 1.05):
        if land.contains(Point(x, y)) and clear_of((x, y), old, .8):
            grows.append((x, y, HEDGE + STREET, rng.uniform(2.3, 3.1), a))
    trees = [p for p in scatter(land.buffer(-1.4), 5.6, 5000, 3) if clear_of(p, old, 4.2)]
    grows += [(x, y, (TREE if rng.random() < .75 else SMALL) + STREET, rng.uniform(5, 7.5), 0) for x, y in trees]
    tall = np.array([g[:2] for g in grows])
    edge = land.buffer(-.35)
    for g in shapely.get_parts(shapely.boundary(edge)):
        for x, y, a in runs(g, 1.85):
            if road.distance(Point(x, y)) < 9.5 and clear_of((x, y), tall, 1) and clear_of((x, y), old, .8):
                grows.append((x, y, HEDGE + STREET, .75, a))
    low = np.array([g[:2] for g in grows])
    grows += [(x, y, SHRUB + STREET, rng.uniform(.6, 1.3), rng.uniform(0, 6)) for x, y in scatter(land.buffer(-.8), 2, 6000, 5) if clear_of((x, y), low, 1.3) and clear_of((x, y), old, .8)]
    print(f"in front of the condominium: {land.area:.0f} m2, {len(trees)} trees, {len(grows) - len(trees)} hedges and shrubs")
    return grows


def clear(shape, deck):
    """Takes trees and plants off the bridge, which trees.py does not know, and the shopfronts and shop names off the deck, which the map calls shops. shopfronts.py leaves them out by itself when it runs again."""
    for part, area, room in (("shopfronts", shape, 4), ("shopnames", shape, 4), ("trees", deck, .6), ("planting", deck, .3)):
        folder = DEST / part
        f, note = folder / f"{TILE[0]}_{TILE[1]}.bin", folder / "manifest.json"
        meta, s = unpack(f.read_bytes())
        xy = s["p_xy"].reshape(-1, 2) * UNIT + (np.array(TILE) + .5) * TILE_M
        stay = shapely.distance(area, shapely.points(xy)) > room
        if stay.all():
            continue
        size = f.stat().st_size
        f.write_bytes(pack({k: (f"{v.dtype.kind}{v.dtype.itemsize}", v.reshape(-1, 2)[stay].ravel() if k == "p_xy" else v[stay] if k.startswith("p_") else v) for k, v in s.items()}, meta))
        m = json.loads(note.read_text())
        m["count"] -= int((~stay).sum())
        m["bytes"] += f.stat().st_size - size
        note.write_text(json.dumps(m, ensure_ascii=False, separators=(",", ":")))
        print(f"{part}: {(~stay).sum()} taken away")


def main():
    shape, ids, styles = buildings()
    ground, space = Ground(), Space()
    d = deck(shape, ids, styles, ground, space)
    anchor = np.array(PODIUM)
    base = ground.at(anchor[None])[0]
    tri = np.concatenate([p for p, _ in d["floors"]])
    kinds = np.concatenate([k for _, k in d["floors"]])
    ways, green, lamps = drive(space)
    over, sides = bridge()
    vines = [(*(a + (b - a) * f)[:2], VINE + STREET, tall, np.arctan2(*(b - a)[:2]), (a + (b - a) * f)[2]) for a, b in zip(sides[:, :3], sides[:, 3:]) for n in [int(np.hypot(*(b - a)[:2]) // 1.05)]
             for f, tall in zip((np.arange(n) + .5) / n, np.random.default_rng(int(a[0])).uniform(1.5, 3, n))]
    wild = np.array([(*q, .13) for q in green + front(space)] + vines)
    g = np.concatenate([d["grows"], wild[:, :5]])
    gz = np.concatenate([d["height"](d["grows"][:, :2]), base + wild[:, 5]])
    rings = [shapely.get_coordinates(shapely.orient_polygons(r).simplify(.05).exterior)[:-1] for r in d["roofs"]]
    vz = d["height"]([v[:2] for v in d["vents"]])

    homes, replaces = [], [PODIUM, *ROOFS]
    for at in CONDOS:
        k = pick(shape, styles, at, 7)
        c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(shape[k]))
        e = np.diff(c[:3], axis=0)
        n = np.hypot(*e.T)
        long, mid = int(np.argmax(n)), c[:4].mean(0)
        a = np.arctan2(e[long][0], e[long][1]) % np.pi                         # clockwise from north, along the building
        homes.append((*mid, a, n[long], n[1 - long], ground.at(shapely.get_coordinates(shape[k])).max() - ground.at(mid[None])[0]))
        replaces.append(shape[k].representative_point().coords[0])
    homes = np.array(homes)
    link = d["link"]
    items = [(DECK, *anchor), *[(CONDO, *h[:2]) for h in homes], (LINK, *link[0])]

    release = re.search(r"\d{4}-\d\d-\d\d", (ROOT / "pipeline" / "config.py").read_text().split("OVERTURE_RELEASE")[1])[0]
    path, seen = data_gov(HDB, "hdb_existing.geojson")
    checks = []
    for f in json.loads(path.read_text())["features"]:
        p = f["properties"]
        if str(p.get("BLK_NO", "")).strip() in ("414B", "415B", "415C", "416C") and Point(103.8800, 1.3896).distance(shapely.geometry.shape(f["geometry"])) < .003:
            c = shapely.geometry.shape(f["geometry"]).centroid
            checks.append(dict(name=f"Block {p['BLK_NO'].strip()} Fernvale Link, by HDB", lat=round(c.y, 6), lon=round(c.x, 6), within=130, url=f"https://data.gov.sg/datasets/{HDB}/view"))
    checks.sort(key=lambda c: c["name"])
    stops, _ = data_gov(STOPS, "bus_stops.geojson")
    for f in json.loads(stops.read_text())["features"]:
        if "67799" in map(str, f["properties"].values()):
            lon, lat = f["geometry"]["coordinates"][:2]
            checks.append(dict(name="Bus stop 67799, by LTA", lat=round(lat, 6), lon=round(lon, 6), within=30, url=f"https://data.gov.sg/datasets/{STOPS}/view"))
    cm = lambda v: np.rint(np.asarray(v) * 100).astype(int)
    publish(
        "fernvale", "Fernvale Link", [i[1:] for i in items], kind=[i[0] for i in items], items={"p_ref": ("u1", [0, *range(len(homes)), 0])},
        extra={"place.bin": dict(
            d_xyz=("i2", cm(tri - [*anchor, base]).ravel()), d_kind=("u1", kinds),
            g_xyz=("i2", cm(np.column_stack([g[:, :2] - anchor, gz - base])).ravel()), g_kind=("u1", g[:, 2].astype(int)), g_h=("u1", np.rint(g[:, 3] * 20)), g_dir=("u1", np.rint(g[:, 4] / (2 * np.pi) * 256).astype(int) % 256),
            w_xy=("i2", cm(d["walls"][:, :4] - np.tile(anchor, 2)).ravel()), w_z=("i2", cm(d["walls"][:, 4:6] - base).ravel()), w_kind=("u1", d["walls"][:, 6].astype(int)),
            r_xy=("i2", cm(np.concatenate(rings) - anchor).ravel()), r_n=("u1", [len(r) for r in rings]), r_z=("i2", cm([LEVEL - base] * len(rings))),
            v_at=("f4", np.column_stack([np.array(d["vents"])[:, :2] - anchor, vz - base, np.array(d["vents"])[:, 2]]).ravel()),
            s_at=("f4", [PLAY[0] - anchor[0], PLAY[1] - anchor[1], LEVEL - base]),
            b_xy=("i2", cm(d["bank"] - np.tile(anchor, 2)).ravel()), l_xy=("f4", link.ravel()),
            t_xy=("i2", cm(np.concatenate([p for p, _ in ways])[:, :2] - anchor).ravel()), t_kind=("u1", np.concatenate([k for _, k in ways])), p_at=("f4", lamps.ravel()), n_at=("f4", sides.ravel()),
            h_at=("f4", homes.ravel()))},
        sources=[dict(name="Outlines of the buildings in Overture Maps, from OpenStreetMap", publisher="OpenStreetMap contributors", url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=release),
                 open_data("HDB Existing Building, for checking", "Housing and Development Board", HDB, seen)],
        measured="the outlines of the deck, its two pavilions and the six buildings of the condominium",
        estimated="everything on the deck, its height, the retaining wall and covered way, the width, planting and lamps of Buangkok Drive, the noise barrier on its bridge, and the height, roofs, windows and awnings of the condominium. They follow photographs of December 2026",
        checks=checks, replaces=replaces)
    clear(d["podium"], over)


if __name__ == "__main__":
    main()
