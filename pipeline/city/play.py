"""Playgrounds, ball courts and fitness areas. Usage: python pipeline/city/play.py

Needs land_use.parquet from pipeline/download.py and the finished parts trees, furniture, linkways and people, and nav, because no equipment stands in the way of those.
"""
import json

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import STRtree

from common import DEST, OUT_LAND, RAW, TILE_M, data_gov, open_data, publish, scene
from config import OUT, OVERTURE_RELEASE
from container import unpack
from space import Space, items, polygons

FACILITIES = "d_14d807e20158338fd578c2913953516e"
WIDE = 160                  # square metres; above this the floor lies only round the equipment
UNIT = .05                  # metres per step in the outlines and sizes
# Kinds, the same as in src/city/play/index.ts
FLOOR, COURT, KIT = 0, 10, 30
TENNIS, BASKET, HALF, BADMINTON, VOLLEY, FUTSAL, PLAIN = range(COURT, COURT + 7)
SMALL, MIDDLE, LARGE, SWING, DOME, SPIN, SPRING, SEESAW, BENCH, SIGN, DRAGON = range(KIT, KIT + 11)
PRESS, BAR, WALKER, TWIST, PEDAL = range(KIT + 11, KIT + 16)
# Metres each thing needs, room to walk round it included: across, along the way it faces
ROOM = {SMALL: (5.2, 5.6), MIDDLE: (8.4, 6.4), LARGE: (11, 8), SWING: (4.6, 5), DOME: (5, 5), SPIN: (3.4, 3.4), SPRING: (1.8, 1.8), SEESAW: (1.6, 4), BENCH: (2, .9), SIGN: (1, .6),
        DRAGON: (5, 10), PRESS: (2.4, 2.4), BAR: (3, 2), WALKER: (2, 2), TWIST: (2.2, 2.2), PEDAL: (2, 1.8)}
# Court lines (metres, across and along), and how far they may shrink to fit a mapped outline
SIZE = {TENNIS: (10.97, 23.77, .9), BASKET: (15, 28, .72), HALF: (15, 14, .7), BADMINTON: (6.1, 13.4, .85), VOLLEY: (9, 18, .8), FUTSAL: (20, 38, .5)}
SPORT = {"tennis": [TENNIS], "basketball": [BASKET, HALF], "badminton": [BADMINTON], "pickleball": [BADMINTON], "volleyball": [VOLLEY], "futsal": [FUTSAL],
         "multi": [BASKET, VOLLEY, BADMINTON], "soccer": [FUTSAL]}
SOFT = {"grass", "sand", "ground", "dirt", "artificial_turf"}
DRAGONS = [("Lorong 6 Toa Payoh", 1.33199, 103.85433), ("Ang Mo Kio Avenue 3", 1.3697, 103.8554)]


def overture():
    t = pq.read_table(RAW / "land_use.parquet", columns=["id", "class", "geometry", "source_tags"], filters=[("class", "in", ["pitch", "playground"])]).sort_by("id")
    g = shapely.transform(shapely.force_2d(shapely.from_wkb(t["geometry"].to_pylist())), lambda c: scene(*c.T))
    tags = [dict(x or []) for x in t["source_tags"].to_pylist()]
    # The download reaches across the border
    _, s = unpack(OUT_LAND.read_bytes())
    land = polygons(s["a_xy"].reshape(-1, 2).astype(float), s["a_n"], s["a_rings"], 0)[s["a_kind"] == 0]
    here = np.unique(STRtree(land).query(shapely.centroid(g), predicate="intersects")[0])
    return shapely.make_valid(g)[here], np.array(t["class"].to_pylist())[here], [tags[i] for i in here]


def paths():
    """Every line that somebody walks or rides along on the ground: the footpaths of the people part and the roads and paths of public/data/nav."""
    out = []
    middle = lambda f: (np.array([int(v) for v in f.stem.split("_")[-2:]]) + .5) * TILE_M
    for f in sorted((OUT / "nav").glob("*_*.bin")):
        _, s = unpack(f.read_bytes())
        n = s["e_n"].astype(int)
        g = shapely.linestrings(s["e_xy"].reshape(-1, 2) / 10 + middle(f), indices=np.repeat(np.arange(len(n)), n))
        out.append(g[s["e_level"] == 5])            # levels are stored with 5 added
    for f in sorted((DEST / "people").glob("walk_*.bin")):
        _, s = unpack(f.read_bytes())
        n = s["e_n"].astype(int)
        zigzag = s["e_step"].astype(int) + 256 * s["e_more"].astype(int)
        step, jump = np.where(zigzag % 2, -(zigzag + 1) // 2, zigzag // 2).reshape(2, -1).T, s["e_at"].astype(int).reshape(2, -1).T
        # Each path starts where the one before ended, plus a jump
        move = np.zeros((n.sum(), 2), int)
        first = np.cumsum(n) - n
        move[first] = jump
        move[np.setdiff1d(np.arange(n.sum()), first)] = step
        out.append(shapely.linestrings(np.cumsum(move, axis=0) / 10 + middle(f), indices=np.repeat(np.arange(len(n)), n)))
    return np.concatenate(out)


def share(shapes, others):
    """How much of each shape lies under some others, 0 to 1."""
    a, b = STRtree(others).query(shapes, predicate="intersects")
    out = np.zeros(len(shapes))
    np.add.at(out, a, shapely.area(shapely.intersection(shapes[a], others[b])))
    return out / shapely.area(shapes)


def courts(area, sport):
    """Splits one mapped pitch into its courts: rows of (x, y, heading, kind, width, length, sides)."""
    c = shapely.get_coordinates(shapely.oriented_envelope(area))
    sides = np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1]))
    if area.area < .9 * sides[0] * sides[1]:
        return []
    best = None
    for kind in SPORT[sport]:
        w, l, least = SIZE[kind]
        for turn in (0, 1):
            across, along = sides[turn], sides[1 - turn]
            n, m = max(1, int((across + .6) / (w + .6))), max(1, int((along + .6) / (l + .6)))
            if kind in (HALF, FUTSAL):
                n = m = 1
            fit = min(across / n / w, along / m / l)
            # The courts have to explain the outline: a badminton court does not fill a football field
            used = n * m * w * l * min(fit, 1) ** 2 / (across * along)
            if fit >= least and used > .42 and (best is None or used > best[0]):
                best = used, kind, turn, n, m
        if best:
            break
    if not best:
        return []
    _, kind, turn, n, m = best
    u, v = ((c[1] - c[0]), (c[2] - c[1])) if not turn else ((c[2] - c[1]), (c[1] - c[0]))
    heading = np.arctan2(*v) % (2 * np.pi)
    corner = c[:4].mean(0) - u / 2 - v / 2
    # Sides on the outline, where a fence can stand: 1 left, 2 right, 4 behind, 8 in front
    right = u[0] * v[1] - u[1] * v[0] > 0
    side = lambda i, j: (i == (0 if right else n - 1)) + 2 * (i == (n - 1 if right else 0)) + 4 * (j == 0) + 8 * (j == m - 1)
    return [(*(corner + u * (i + .5) / n + v * (j + .5) / m), heading, kind, np.hypot(*u) / n, np.hypot(*v) / m, side(i, j)) for i in range(n) for j in range(m)]


def box(x, y, heading, size):
    w, d = np.array(ROOM[size] if np.isscalar(size) else size) / 2
    f, r = np.array([np.sin(heading), np.cos(heading)]), np.array([np.cos(heading), -np.sin(heading)])
    return shapely.Polygon([(x, y) + r * i * w + f * j * d for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def mats(area, things):
    """The rubber floor under the equipment: a metre and a half round every piece, joined where pieces stand close, inside the outline."""
    a = shapely.union_all([shapely.buffer(box(*t), 1.4) for t in things])
    a = shapely.buffer(shapely.buffer(a, 2.5, quad_segs=4), -2.5, quad_segs=4).intersection(area)
    a = shapely.simplify(shapely.buffer(shapely.buffer(a, -.6), .6, quad_segs=3), .1)
    # A floor is stored as one ring, so a hole is filled
    return [shapely.Polygon(p.exterior) for p in shapely.get_parts(a) if p.area > 6]


def furnish(area, wishes, stop, first=(), spread=7):
    """Places equipment inside an outline, clear of `stop` and of each other: (x, y, heading, kind)."""
    x0, y0, x1, y1 = area.bounds
    step = max(.6, np.sqrt((x1 - x0) * (y1 - y0)) / 26)
    grid = np.stack(np.meshgrid(np.arange(x0 + step / 2, x1, step), np.arange(y0 + step / 2, y1, step)), -1).reshape(-1, 2)
    free = shapely.buffer(area, -.25)
    grid = grid[shapely.contains_xy(free, *grid.T)]
    if not len(grid):
        return []
    c = shapely.get_coordinates(shapely.oriented_envelope(area))
    long = max(c[1] - c[0], c[2] - c[1], key=lambda e: np.hypot(*e))
    main, middle = np.arctan2(*long), np.array(shapely.centroid(area).coords[0])
    edge = shapely.distance(shapely.points(grid), area.boundary)
    out, busy = list(first), [box(*p) for p in first]
    for kind in wishes:
        centre = np.hypot(*(grid - middle).T)
        apart = np.min([np.hypot(*(grid - p[:2]).T) for p in out], 0) if out else np.zeros(len(grid))
        # The big set in the middle, seats and signs at the edge looking in, the rest wherever there is most room
        cost = centre if kind in (SMALL, MIDDLE, LARGE) else edge if kind in (BENCH, SIGN) else -np.minimum(apart, spread) + (.15 if spread > 5 else .4) * centre
        for i in np.argsort(cost, kind="stable")[:260]:
            p = grid[i]
            inward = np.arctan2(*(middle - p)) if kind in (BENCH, SIGN) else main
            turns = [main + np.pi / 2 * round((inward - main) / (np.pi / 2))] if kind in (BENCH, SIGN) else [main + np.pi / 2 + k * np.pi / (12 if kind == DRAGON else 2) for k in range(24 if kind == DRAGON else 4)]
            spot = next((b for h in turns if free.contains(b := box(*p, h, kind)) and not b.intersects(stop) and not any(b.intersects(o) for o in busy)), None)
            if spot is not None:
                h = next(h for h in turns if box(*p, h, kind).equals(spot))
                out.append((*p, h % (2 * np.pi), kind))
                busy.append(spot)
                break
    return out


def wishes(area, n):
    big = [LARGE, MIDDLE, SMALL] if area > 330 else [MIDDLE, SMALL] if area > 130 else [SMALL]
    out = [big[0], SIGN, BENCH]
    if area > 90:
        out += [[SWING, SPIN, SEESAW][n % 3], SPRING]
    if area > 200:
        out += [DOME if n % 2 else SWING, SPRING, BENCH]
    if area > 450:
        out += [MIDDLE, SWING, SPIN, SEESAW, SPRING, BENCH]
    if area > 900:
        out += [LARGE, DOME, SWING, SPRING, SPIN, BENCH, BENCH]
    return out, big[1:]


def main():
    path, date = data_gov(FACILITIES, "parkfac.geojson")
    facts = json.loads(path.read_text())["features"]
    at = scene(*np.array([f["geometry"]["coordinates"][:2] for f in facts]).T)
    cls = np.array([f["properties"]["CLASS"] for f in facts])
    shapes, sort, tags = overture()
    space = Space()
    walls = np.concatenate([space._buildings(t) for t in sorted(space.tiles)])
    roads = np.concatenate([space._streets(t) for t in sorted(space.tiles)])
    wall_tree, road_tree = STRtree(walls), STRtree(roads)
    solid = shapely.points(np.concatenate([items(p)[0] for p in ("trees", "furniture", "linkways")]))
    solid_tree = STRtree(solid)
    ways = paths()
    way_tree = STRtree(ways)
    rows, floors = [], []           # x, y, heading, kind, three numbers

    # A court on a roof or in a hall is part of that building, which hides it
    out = (share(shapes, walls) > .03) | (share(shapes, roads) > .01)
    pitch = np.flatnonzero((sort == "pitch") & ~out)
    for i in pitch:
        sport = tags[i].get("sport", "")
        area, soft = shapes[i].area, tags[i].get("surface") in SOFT
        # A small football pitch is a street soccer court, a large one is a field
        found = courts(shapes[i], sport) if sport in SPORT and not (sport == "soccer" and (soft or area > 900)) else []
        if not found and not soft and area < 700 and sport in ("", "multi", *SPORT):
            c = shapely.get_coordinates(shapely.oriented_envelope(shapes[i]))
            u, v = sorted((c[1] - c[0], c[2] - c[1]), key=lambda e: np.hypot(*e))
            if area > .95 * np.hypot(*u) * np.hypot(*v):
                found = [(*c[:4].mean(0), np.arctan2(*v) % (2 * np.pi), PLAIN, np.hypot(*u), np.hypot(*v), 0)]
        rows += [(x, y, h, k, w / UNIT, l / UNIT, e) for x, y, h, k, w, l, e in found]
    # Where a path runs over a court, a fence would stand across it
    crossed = np.zeros(len(rows), bool)
    ground = np.array([box(*q[:3], (q[4] * UNIT, q[5] * UNIT)) for q in rows])
    crossed[way_tree.query(shapely.buffer(ground, .3), predicate="intersects")[0]] = True
    rows = [(*q[:6], 0) if c else q for q, c in zip(rows, crossed)]
    print(f"{len(rows)} courts, {crossed.sum()} of them crossed by a path, on {len(pitch)} pitches in the open")
    laid = shapely.union_all(shapes[pitch])
    shapely.prepare(laid)

    def cleared(a):
        """What is left of an area next to walls, roads and courts."""
        near = [shapely.buffer(shapely.union_all(t[k]), m) for tree, t, m in ((wall_tree, walls, .4), (road_tree, roads, .5)) if len(k := tree.query(a, predicate="intersects"))]
        for n in near:
            a = a.difference(n)
        a = a.difference(laid) if laid.intersects(a) else a
        a = shapely.simplify(shapely.buffer(shapely.buffer(a, -.5), .5, quad_segs=3), .08)
        return max(shapely.get_parts(a), key=lambda p: p.area, default=None)

    def stops(a):
        k = solid_tree.query(a, predicate="dwithin", distance=1)
        w = way_tree.query(a, predicate="dwithin", distance=1)
        return shapely.union_all([*shapely.buffer(solid[k], .45), *shapely.buffer(ways[w], .7)]) if len(k) + len(w) else shapely.Point(1e7, 1e7)

    def lay(a, things, look):
        floor(a, look)
        rows.extend((x, y, h, k, look, 0, 0) for x, y, h, k in things)

    def floor(a, look):
        ring = shapely.get_coordinates(shapely.orient_polygons(shapely.Polygon(a.exterior)))[:-1]
        mid = np.array(a.representative_point().coords[0])
        rows.append((*mid, 0, FLOOR, len(floors), look, 0))
        floors.append((mid, ring))

    dragons = scene(*np.array([(lon, lat) for _, lat, lon in DRAGONS]).T)
    play, grounds, cut = np.flatnonzero(sort == "playground"), [], []
    dragons = [play[np.argmin(shapely.distance(shapes[play], shapely.Point(d)))] for d in dragons]
    for n, i in enumerate(play):
        a = cleared(shapes[i])
        # Whole parks are mapped as playgrounds too, and a rubber floor there would be wrong
        if a is None or a.area < 30 or a.area < .5 * shapes[i].area or a.area > 2500:
            continue
        grounds.append(a)
        stop, dragon = stops(a), i in dragons
        sand = tags[i].get("surface") == "sand" or dragon
        if dragon:
            things = furnish(a, [DRAGON, BENCH, BENCH, SIGN], stop)
            print("dragon", [t[3] for t in things], round(a.area))
        else:
            wish, less = wishes(a.area, n)
            wide = a.area > WIDE and not sand
            seats = [k for k in wish if k in (BENCH, SIGN)]
            things = furnish(a, [k for k in wish if k not in seats] if wide else wish, stop, spread=4 if wide else 7)
            for k in less:
                if not any(t[3] in (SMALL, MIDDLE, LARGE) for t in things):
                    things = furnish(a, [k], stop, things)
            # A mapped outline often holds the lawn and the paths too: the rubber goes only where something stands
            if wide and things and (under := mats(a, things)):
                rug = shapely.union_all(under)
                near = max(shapely.get_parts(shapely.buffer(rug, 2.2).intersection(a)), key=lambda p: p.area)
                placed = len(things)
                things = furnish(near, seats, shapely.union_all([stop, shapely.buffer(rug, .15)]), things)
                for m in under:
                    floor(m, n % 6)
                rows.extend((x, y, h, k, n % 6, 0, 0) for x, y, h, k in things)
                cut.append((a.area, rug.area, placed))
                continue
        lay(a, things, 15 if sand else n % 6)
    print(f"{len(cut)} wide playgrounds: median outline {np.median([c[0] for c in cut]):.0f} m2, floor {np.median([c[1] for c in cut]):.0f} m2")
    print(f"{len(grounds)} of {len(play)} playgrounds in the open, {sum(r[3] in (SMALL, MIDDLE, LARGE, DRAGON) for r in rows)} with a climbing set")

    # NParks lists playgrounds and fitness areas as points. The size of the mat is a guess
    def points(name, radius, clear, look, equip):
        done, known = [], STRtree(shapes[play])
        for n, p in enumerate(at[cls == name]):
            a = shapely.Point(p).buffer(radius, quad_segs=4)
            if len(known.query(shapely.Point(p), predicate="dwithin", distance=clear)) or any(np.hypot(*(p - q)) < 2 * radius + 3 for q in taken):
                continue
            a = cleared(a)
            if a is None or a.area < .6 * np.pi * radius ** 2:
                continue
            done.append(p)
            taken.append(p)
            lay(a, equip(a, n), look(n))
        print(f"{len(done)} of {(cls == name).sum()} points: {name}")

    taken = []
    points("PLAYGROUND", 6.5, 40, lambda n: n % 6, lambda a, n: furnish(a, [SMALL, SIGN, BENCH, SPRING, SPRING], stops(a)))
    points("FITNESS AREA", 4.6, 5.5, lambda n: 6 + n % 2, lambda a, n: furnish(a, [BAR, PRESS, WALKER, TWIST, PEDAL, SIGN], stops(a)))

    r = np.array(rows, float)
    known = at[cls == "PLAYGROUND"]
    far = np.hypot(*(known[:, None] - np.array([shapely.centroid(g).coords[0] for g in grounds])[None]).transpose(2, 0, 1)).min(1)
    kit = np.array([box(*q[:4]) for q in rows if q[3] >= KIT])
    print(f"{len(np.unique(way_tree.query(kit, predicate='intersects')[0]))} of {len(kit)} pieces on a path, {len(np.unique(solid_tree.query(kit, predicate='intersects')[0]))} with something in them")
    print(f"NParks lists {len(known)} playgrounds: {(far < 30).sum()} within 30 m of a drawn one, {(far < 60).sum()} within 60 m")
    # A spread of the ones both sources know
    lonlat = np.array([f["geometry"]["coordinates"][:2] for f in facts])[cls == "PLAYGROUND"]
    pick = [np.argmin(np.where(far < 40, np.hypot(*(known - q).T), 1e9)) for q in ((-12000, -1000), (-3000, 9000), (3000, 3000), (12500, -1500), (2000, -8000))]
    names = ["west", "north", "middle", "east", "south"]
    sizes = np.array([len(c) for _, c in floors])
    deltas = np.concatenate([np.rint((c - m) / UNIT) for m, c in floors]).astype(int)
    assert np.abs(deltas).max() < 32767
    publish(
        "play", "Playgrounds and courts", r[:, :2], heading=r[:, 2], kind=r[:, 3].astype(int),
        items={"c_a": ("u2", np.rint(r[:, 4]).astype(int)), "c_b": ("u2", np.rint(r[:, 5]).astype(int)), "c_side": ("u1", r[:, 6].astype(int)), "c_dir": ("u2", np.rint(r[:, 2] / (2 * np.pi) * 65536).astype(int) % 65536)},
        extra={"floors.bin": {"f_n": ("u2", sizes), "f_xy": ("i2", deltas.ravel())}},
        sources=[dict(name="Playgrounds and pitches", publisher="OpenStreetMap contributors, through Overture Maps", url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=OVERTURE_RELEASE.split(".")[0]),
                 open_data("Park Facilities", "National Parks Board", FACILITIES, date)],
        measured="the outline of each mapped playground and court, the sport played there, and where other playgrounds and fitness areas in parks are",
        estimated="the play and exercise equipment, the shape of the rubber floor on large playgrounds, colours, how many courts share an outline, hoops, nets and fences, and the size of playgrounds and fitness areas that are recorded as a point",
        checks=[dict(name=f"Playground in the NParks register, {n}", lat=round(lonlat[k][1], 5), lon=round(lonlat[k][0], 5), within=60, url=f"https://data.gov.sg/datasets/{FACILITIES}/view") for n, k in zip(names, pick)])


if __name__ == "__main__":
    main()
