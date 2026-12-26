"""Everyday things beside paths: benches, stone tables, bins, planters, block boards, direction signs, path barriers, drains, covers and hydrants.

    python pipeline/city/everyday.py

Nobody publishes where these stand. What is recorded is where the blocks, footpaths, car park entrances and roads are, and things
are put only where all else that is drawn leaves room. Run it again after any of that changes. See docs/city/everyday.md.
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import shapely
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import DEST, UNIT, data_gov, open_data, publish, scene  # noqa: E402
from config import OUT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402
from cover import CELL, X0 as COVER_X, Y1 as COVER_Y  # noqa: E402
from decks import Ground  # noqa: E402
from furniture import PARKS  # noqa: E402
from gardens import chance  # noqa: E402
from keepclear import PATHS, spans  # noqa: E402
from linkways import STATIONS  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import BRIDGE, CAR, asphalt, base, files, footpaths, lines, lots, network, red, stops  # noqa: E402
from space import CYCLE, items as placed, polygons  # noqa: E402

BENCH, SEAT, TABLE, BIN, BOARD, HOOP, BOLLARD, HYDRANT, COVER, DRAIN, PLANTER, CABINET, SLAB, SORTED, FINGER, WHEELIE, SUMP, RACK, HUT, PIT = range(20)     # p_kind. src/city/everyday/index.ts has the same list
NAMES = ["benches", "tables with a bench", "round tables", "litter bins", "block boards", "path barriers", "bollards", "hydrants", "covers", "drains", "planters", "cabinets", "granite seats", "recycling stations", "direction signs", "wheeled bins", "drain pits", "bicycle racks", "park shelters", "barbecue pits"]
SIZE = {BENCH: (1.9, .8), SEAT: (1.9, 1.9), TABLE: (2.5, 2.5), BIN: (.6, .6), BOARD: (1.5, .4), HOOP: (1.3, .12), BOLLARD: (.2, .2), HYDRANT: (.5, .4), COVER: (1.3, .8), PLANTER: (1.8, .8), CABINET: (1.7, .6), SLAB: (2.3, .6), SORTED: (2.1, .8), FINGER: (.5, .5), WHEELIE: (1.5, .75), RACK: (5.4, 1.9), HUT: (6., 6.), PIT: (3.4, 2.6)}   # metres across and along the way it faces
APART = {BENCH: 34., SEAT: 75., TABLE: 60., BIN: 32., PLANTER: 7., CABINET: 95., SLAB: 13., SORTED: 130., FINGER: 110., WHEELIE: 3., RACK: 75., HUT: 9., PIT: 4., BOARD: 90., HOOP: 1.3, BOLLARD: 1.2, HYDRANT: 105., COVER: 34.}         # metres between two of a kind
HOMES = (1, 2, 3, 4, 5)                                 # b_style of blocks of flats
MALL = 13
CONDO = (6, 7)                                           # b_style of private blocks of flats
PLAZA = 9                                               # a_kind of paved squares
TOWN = (11, 12, MALL)                                     # b_style of offices and malls
ESTATE = 38.                                            # metres around a block that belong to its estate
WALK = .95                                              # metres from the middle of a footpath that stay free
ROWS = 3                                                # rows of numbers on a board
SHORT = {"Street": "St", "Avenue": "Ave", "Road": "Rd", "Drive": "Dr", "Crescent": "Cres", "Lorong": "Lor", "Jalan": "Jln", "Bukit": "Bt", "Central": "Ctrl", "Close": "Cl", "Place": "Pl",
         "Upper": "Upp", "North": "Nth", "South": "Sth", "Terrace": "Ter", "Link": "Link"}
PLAY = .05                                              # metres per step in the shapes of the part `play`
LRT = ("BP", "SE", "SW", "PE", "PW")
LONGEST = 18                                            # letters of a street's name on a board


def unit(v):
    return v / np.maximum(np.hypot(*v.T), 1e-9)[:, None]


def rectangle(at, turn, wide, deep):
    way, side = np.column_stack([np.sin(turn), np.cos(turn)]), np.column_stack([np.cos(turn), -np.sin(turn)])
    w, d = np.broadcast_to(wide, len(at))[:, None] / 2, np.broadcast_to(deep, len(at))[:, None] / 2
    return shapely.polygons(np.stack([at + side * w * a + way * d * b for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))], 1))


def parking():
    """Surfaces of the HDB car parks, and their recorded entrances."""
    surface, door = [], []
    for f in sorted((DEST / "carparks").glob("a*_*.bin")):
        at, s = (np.array([int(v) for v in f.stem[1:].split("_")]) + .5) * TILE_M, unpack(f.read_bytes())[1]
        surface.append(polygons(s["s_xy"].reshape(-1, 2) * .05, s["s_n"], s["s_rings"], at))
        door.append(s["o_xy"].reshape(-1, 2) * .05 + at)
    return shapely.make_valid(np.concatenate(surface)), np.concatenate(door)


def floors():
    """Rubber floors of playgrounds and the surfaces of courts."""
    s = unpack((DEST / "play" / "floors.bin").read_bytes())[1]
    n, xy, out = s["f_n"].astype(int), s["f_xy"].reshape(-1, 2) * PLAY, []
    first = np.cumsum(n) - n
    for at, t in files(DEST / "play"):
        mid, kind = t["p_xy"].reshape(-1, 2) * UNIT + at, t["p_kind"]
        for i in np.flatnonzero(kind == 0):
            k = int(t["c_a"][i])
            if n[k] > 2:
                out.append(shapely.Polygon(xy[first[k]:first[k] + n[k]] + mid[i]))
        i = np.flatnonzero((kind >= 10) & (kind < 30))
        out += list(rectangle(mid[i], t["c_dir"][i] / 65536 * 2 * np.pi, t["c_a"][i] * PLAY, t["c_b"][i] * PLAY)) if len(i) else []
    return shapely.make_valid(np.array(out, object))


def entrances():
    """Steps, ramps and new paths of the void decks, see doorsteps.py. They were placed around the last run of this script and may stay."""
    out = []
    for mid, s in files(DEST / "doorsteps"):
        at, turn, ramp = s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_turn"] / 65536 * 2 * np.pi, s["p_ramp"] / 20
        way, side = np.column_stack([np.sin(turn), np.cos(turn)]), np.column_stack([np.cos(turn), -np.sin(turn)])
        reach = np.where(s["p_steps"] > 0, 1.4 + (s["p_steps"] - 1.) * .3, 0.) + s["p_path"] / 20
        out.append(rectangle(at + way * reach[:, None] / 2, turn, 1.8, np.maximum(reach, .1)))
        k = ramp != 0
        long = ramp[k] + np.sign(ramp[k]) * 1.1           # with the landing at its foot
        out.append(rectangle(at[k] + way[k] * .7 + side[k] * (np.sign(ramp[k]) * .9 + long / 2)[:, None], turn[k], np.abs(long), 1.4))
    return np.concatenate(out)


def ways():
    """Drawn footpaths, then park connectors, red cycling paths and low decks: nothing upright stands on either. The first may be a whole square, see squares()."""
    out, foot = [], []
    for f in sorted((OUT / "streets").glob("*_*.bin")):
        tile = tuple(int(v) for v in f.stem.split("_"))
        s = unpack(f.read_bytes())[1]
        g = polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], (np.array(tile) + .5) * TILE_M)
        foot.append(g[s["p_kind"] == PATHS[0]])
        out.append(g[s["p_kind"] == PATHS[1]])
        out.append(spans("pcn", tile, lambda s: (np.ones(len(s["p_kind"]), bool), np.maximum(s["p_la"], s["p_lb"]) / 50, np.maximum(s["p_ra"], s["p_rb"]) / 50)))
    return [g[~shapely.is_empty(g)] for g in (np.concatenate(foot), np.concatenate(out))]


def squares(foot):
    """Paved squares of the map with drawn pavements that are much wider than a path, and all areas that are drawn as anything else."""
    out, other = [foot], []
    for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        g = polygons(s["a_xy"].reshape(-1, 2) / 10, s["a_n"], s["a_rings"], (np.array(t[:2]) + .5) * TILE_M)
        out.append(g[s["a_kind"] == PLAZA])
        other.append(g[(s["a_kind"] > 1) & (s["a_kind"] != PLAZA)])
    g = shapely.get_parts(shapely.buffer(shapely.make_valid(np.concatenate(out)), -1.9))
    return shapely.simplify(g[shapely.area(g) > 12], .1), np.concatenate(other)


def areas():
    """All areas that are painted on the ground, and their kinds. The large ones are in the overview, in whole metres."""
    wide = unpack((OUT / "overview.bin").read_bytes())[1]
    parts = [(wide, 1, np.zeros(2))] + [(unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1], 10, (np.array(t[:2]) + .5) * TILE_M) for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"])]
    return (np.concatenate(v) for v in zip(*[(shapely.make_valid(polygons(s["a_xy"].reshape(-1, 2) / unit, s["a_n"], s["a_rings"], at)), s["a_kind"]) for s, unit, at in parts]))


def facilities(kind):
    """Points of one class in NParks' register."""
    path, _ = data_gov(PARKS, "parkfac.geojson")
    got = [f["geometry"]["coordinates"][:2] for f in json.loads(path.read_text())["features"] if f["properties"]["CLASS"] == kind and f["geometry"]]
    return scene(*np.array(got, float).T)


def paved(at):
    """Is blank land drawn as paving there? The ground shader reads the same picture, see cover.py."""
    a = np.asarray(Image.open(DEST / "cover" / "cover.webp").convert("RGB")).astype(int).sum(2) < 70
    return a[((COVER_Y - at[:, 1]) // CELL).astype(int).clip(0, len(a) - 1), ((at[:, 0] - COVER_X) // CELL).astype(int).clip(0, a.shape[1] - 1)]


def strips(part, wide):
    """Roofs, decks and walls that are stored as straight pieces, from above."""
    out = []
    for at, s in files(DEST / part):
        mid, half = s["p_xy"].reshape(-1, 2) * UNIT + at, np.column_stack([s["p_dx"], s["p_dy"]]) * UNIT
        out.append(shapely.buffer(shapely.linestrings(np.stack([mid - half, mid + half], 1)), wide, cap_style="flat"))
    g = np.concatenate(out)
    return g[~shapely.is_empty(g)]


def along(line, step, skip=1.5):
    """Points every `step` metres on each line, with the direction there and which line it is."""
    size = shapely.length(line)
    n = np.maximum(0, ((size - 2 * skip) // step).astype(int) + (size > 2 * skip))
    e = np.repeat(np.arange(len(line)), n)
    k = np.arange(len(e)) - np.repeat(np.cumsum(n) - n, n)
    t = skip + k * step
    p = shapely.get_coordinates(shapely.line_interpolate_point(line[e], t))
    q = shapely.get_coordinates(shapely.line_interpolate_point(line[e], np.minimum(t + .5, size[e])))
    o = shapely.get_coordinates(shapely.line_interpolate_point(line[e], t - .5))
    return p, unit(q - o), e


def signpost(at, target, names):
    """The arms of a direction sign: the nearest station, then malls around, each in a direction of its own."""
    out, taken = [], []
    for far, near, most, xy, label in ((700, 25, 1, *target), (450, 45, 3, *names)):
        d = np.hypot(*(xy - at).T)
        for i in np.argsort(d):
            if d[i] > far or len(out) >= most:
                break
            way = np.degrees(np.arctan2(*(xy[i] - at))) % 360
            if d[i] > near and all(abs((way - t + 180) % 360 - 180) > 25 for t in taken):
                taken.append(way)
                out.append(f"{label[i]}@{way:.0f}")
    return out


def numbers(blocks):
    """Rows for a board, from the blocks of one street: 708 to 723, 716A."""
    plain, rest = sorted({int(b) for b in blocks if b.isdigit()}), sorted({b for b in blocks if not b.isdigit()}, key=lambda b: (int(re.match(r"\d+", b)[0]), b))
    rows = []
    for n in plain:
        if rows and n - rows[-1][1] <= 2:
            rows[-1][1] = n
        else:
            rows.append([n, n])
    out = [str(a) if a == b else f"{a} to {b}" if b - a > 1 else f"{a} & {b}" for a, b in rows]
    if rest:
        letters = [rest[0], rest[-1]]
        same = len({re.match(r"\d+", b)[0] for b in rest}) == 1
        out += [f"{letters[0]} to {letters[1]}"] if same and len(rest) > 2 else rest
    return out


def main():
    b, water = base()
    b = {k: v[b["base"] < 3.5] for k, v in b.items()}
    homes = b["geom"][np.isin(b["style"], HOMES) & (b["top"] - b["base"] > 9)]
    line, flags, cls, level, half = network()
    flat = level == 0
    ride = shapely.buffer(line[flat & (flags & 1 == 0)], .8, cap_style="flat")
    drive = shapely.buffer(line[flat & (flags & CAR > 0)], np.maximum(half[flat & (flags & CAR > 0)], 1.5), cap_style="flat")
    public = line[flat & (flags & CAR > 0) & (cls <= 5)]
    walk, sort = footpaths()
    spot, radius, _ = discs()
    surface, doors = parking()
    tar = np.concatenate([asphalt(), surface])
    others = np.concatenate([placed(p)[0] for p in ("utilities", "tanks", "petrol", "chargers", "exits", "taxistands", "hawkers", "interchanges", "pavilions")])
    shops = placed("shopfronts")[0]
    linear = np.concatenate([hoardings(), boundaries()])
    roofs = strips("linkways", 1.45)
    solid = STRtree(b["geom"])
    foot, narrow = ways()
    posts = shapely.buffer(shapely.points(spot), radius, quad_segs=2)
    # What each thing keeps away from, in metres. The last number is for flat things, which people may step on
    keep = [(solid, .5, .3), (STRtree(tar), .45, .25), (STRtree(np.concatenate([ride, drive, lots()])), .4, .2), (STRtree(walk), WALK, .85), (STRtree(narrow), .12, .02), (STRtree(water), .5, .3),
            (STRtree(posts), .35, .05), (STRtree(linear), .5, .2), (STRtree(np.concatenate([strips("plots", .2), strips("walkways", 1.6)])), .4, .2), (STRtree(roofs), .1, .05),
            (STRtree(stops()), 3.5, .3), (STRtree(floors()), .5, .2), (STRtree(red()), .3, .1), (STRtree(entrances()), .3, .1), (STRtree(shapely.points(others)), 3.5, 3.5), (STRtree(shapely.points(shops)), 3., 1.8)]
    path = (STRtree(foot), .12, .02)
    ground = Ground()
    said, busy, kept = {}, [], []

    def free(shape, thin=False, square=False):
        ok = np.ones(len(shape), bool)
        for tree, gap, less in keep if square else [*keep, path]:
            left = np.flatnonzero(ok)
            ok[left[np.unique(tree.query(shape[left], predicate="dwithin", distance=less if thin else gap)[0])]] = False
        return ok

    def add(kind, at, turn, rank, near=None, ref=None, square=False, apart=None):
        """Keeps what stands free, the lowest rank first, and not closer to its own kind than usual. `near` are more points to keep away from.
        On a `square` things may stand on the paving, but still off the lines that people walk."""
        turn, apart = np.asarray(turn) % (2 * np.pi), apart or APART[kind]
        shape = rectangle(at, turn, *SIZE[kind])
        ok = free(shape, kind == COVER, square)
        if busy:
            ok[np.unique(STRtree(np.concatenate(busy)).query(shape, predicate="dwithin", distance=.25)[0])] = False
        if kind in (SEAT, TABLE, BENCH, BOARD, PLANTER, CABINET, SLAB, SORTED, RACK):         # they are level, so the ground has to be too
            c = shapely.get_coordinates(shape).reshape(-1, 5, 2)
            ok &= np.ptp(np.column_stack([ground.at(c[:, k]) for k in range(4)]), 1) < .16
        if kind in (HUT, PIT):                               # their posts and floor reach down to the ground
            c = shapely.get_coordinates(shape).reshape(-1, 5, 2)
            ok &= np.ptp(np.column_stack([ground.at(c[:, k]) for k in range(4)]), 1) < .5
        i = np.flatnonzero(ok)
        i = i[np.argsort(rank[i], kind="stable")]
        if near is not None and len(near):
            i = i[cKDTree(near).query(at[i])[0] > apart]
        out, tree = np.zeros(len(at), bool), cKDTree(at[i])
        gone = np.zeros(len(i), bool)
        for k in range(len(i)):
            if not gone[k]:
                out[i[k]] = True
                gone[tree.query_ball_point(at[i[k]], apart)] = True
        k = np.flatnonzero(out)
        busy.append(shape[k])
        kept.append((at[k], turn[k], np.full(len(k), kind), np.zeros((len(k), 2), int) if ref is None else ref[k]))
        said[NAMES[kind]] = said.get(NAMES[kind], 0) + len(k)
        return k

    had, kinds = placed("furniture")                     # what is on record already
    estate = STRtree(homes)
    own = walk[sort == 0]
    own = own[np.unique(estate.query(own, predicate="dwithin", distance=ESTATE)[0])]
    print(len(homes), "blocks,", round(shapely.length(own).sum() / 1000), "km of footpath between them")

    # ---- the boards at the entrances of car parks, with the street and the numbers of the blocks behind them
    blocks = [(m[1], m[2], x, y) for r in json.loads((OUT / "search.json").read_text()) if r[0] == "b" and (m := re.match(r"Blk (\d+\w?) (.+)", r[1])) for x, y in [r[2:4]]]
    where, by_road = np.array([r[2:] for r in blocks], float), STRtree(public)
    tree = cKDTree(where)
    a = np.arange(16) * np.pi / 8
    ring = np.concatenate([np.column_stack([np.sin(a), np.cos(a)]) * r for r in (4, 5.5, 7, 9, 11)])
    at = (doors[:, None] + ring).reshape(-1, 2)
    n, d = by_road.query_nearest(shapely.points(at), return_distance=True, all_matches=False, max_distance=30)
    at, to, d = at[n[0]], n[1], d
    face = shapely.get_coordinates(shapely.line_interpolate_point(public[to], shapely.line_locate_point(public[to], shapely.points(at)))) - at
    texts, ref = [], np.zeros((len(at), 2), int)
    said_by = {}
    for k, p in enumerate(at):
        key = (int(p[0] // 12), int(p[1] // 12))
        if key not in said_by:
            i = [j for j in tree.query_ball_point(p, 170)]
            # Not the blocks on the other side of the road
            cut = by_road.query(shapely.linestrings(np.stack([np.broadcast_to(p, (len(i), 2)), where[i]], 1)), predicate="crosses")[0] if i else []
            i = [j for m, j in enumerate(i) if m not in set(cut)]
            i.sort(key=lambda j: np.hypot(*(where[j] - p)))
            street = blocks[i[0]][1] if i else ""
            rows = numbers([blocks[j][0] for j in i if blocks[j][1] == street])
            title = " ".join(SHORT.get(w, w) for w in street.split())
            said_by[key] = (title, rows[:ROWS]) if rows and len(title) <= LONGEST else None
        if said_by[key]:
            texts.append(said_by[key])
            ref[k, 0] = len(texts)
    has = ref[:, 0] > 0
    keep_board = add(BOARD, at[has], np.arctan2(*face[has].T), d[has] + 6 * chance(at[has], 1), ref=ref[has])
    used = ref[has][keep_board, 0]
    texts = [texts[k - 1] for k in used]
    kept[-1][3][:, 0] = np.arange(len(texts))
    print("such as", texts[:: max(1, len(texts) // 12)])

    # ---- barriers and bollards where a footpath meets a lane: beside the path, never on it
    lane = STRtree(tar)
    ends, inward = [], []
    for back in (False, True):
        g = shapely.reverse(own) if back else own
        g = g[shapely.length(g) > 7]
        p = shapely.points(shapely.get_coordinates(shapely.line_interpolate_point(g, 0)))
        hit = np.unique(lane.query(p, predicate="dwithin", distance=2.)[0])
        for t in (2.6, 3.4, 4.2):
            c, e = (shapely.get_coordinates(shapely.line_interpolate_point(g[hit], v)) for v in (t, t + .6))
            ends.append(np.column_stack([c, np.full(len(c), t)]))
            inward.append(unit(e - c))
    ends, inward = np.concatenate(ends), np.concatenate(inward)
    side = np.column_stack([inward[:, 1], -inward[:, 0]])
    yellow = chance(np.floor(ends[:, :2] / 6), 2) < .3
    for kind, use, off in ((HOOP, ~yellow, 1.75), (BOLLARD, yellow, 1.3)):
        at = np.concatenate([ends[use, :2] + side[use] * off * s for s in (-1, 1)])
        add(kind, at, np.tile(np.arctan2(*-inward[use].T), 2), np.tile(ends[use, 2], 2))

    # ---- places to sit, facing the path. Cycling paths are wider, and have their own seats
    cycle = line[flat & (flags & (CAR | BRIDGE | CYCLE) == CYCLE)]
    cycle = cycle[np.unique(estate.query(cycle, predicate="dwithin", distance=ESTATE * 1.6)[0])]
    p, way, e = along(np.concatenate([own, cycle]), 5.)
    edge = np.where(e < len(own), .85, 1.35)            # metres from the middle to the edge of the path
    off = np.column_stack([way[:, 1], -way[:, 0]])
    p, off, edge = np.concatenate([p, p]), np.concatenate([off, -off]), np.concatenate([edge, edge])
    luck = chance(p + off, 3)
    away = np.full(len(p), 99.)
    n, d = estate.query_nearest(shapely.points(p), return_distance=True, all_matches=False, max_distance=62)
    away[n[0]] = d
    turn = np.arctan2(*-off.T)
    seats = had[kinds == 0]

    def beside(kind, use, gap, spin=0., near=None):
        """Places `gap` metres off the edge of a path, or a little farther where that is taken."""
        g = np.flatnonzero(use & (away < 62))
        at = np.concatenate([p[g] + off[g] * (edge[g] + gap + more)[:, None] for more in (0, .7, 1.5)])
        add(kind, at, np.tile(turn[g] + spin, 3), np.concatenate([luck[g] + r for r in (0, .3, .6)]), near=near)

    beside(TABLE, (away > 3) & (away < 24) & (luck < .5), 1.75)
    beside(SEAT, (away > 4) & (luck > .4), 1.45, np.pi)
    seats = np.concatenate([seats, kept[-1][0], kept[-2][0]])
    beside(BENCH, luck < .8, .8, near=seats)

    # ---- planters stand in rows: only some stretches have them, on paved ground between a path and shops or blocks
    shop = np.concatenate([shops, np.zeros((1, 2))])
    fits = ((away < 9) & (chance(np.floor(p / 40), 9) < .3)) | ((cKDTree(shop).query(p)[0] < 16) & (chance(np.floor(p / 40), 9) < .6))
    beside(PLANTER, fits, .7)
    # ---- bins: next to a bench first, then along the paths
    bench, face = kept[-2][0], kept[-2][1]
    ends = np.concatenate([bench + np.column_stack([np.cos(face), -np.sin(face)]) * s for s in (-1.6, 1.6)])
    g = np.flatnonzero((luck < .35) & (away < ESTATE))
    add(BIN, np.concatenate([ends, p[g] + off[g] * (edge[g] + .55)[:, None]]), np.concatenate([face, face, turn[g]]), np.concatenate([chance(ends, 4), 1 + luck[g]]), near=had[kinds == 1])

    # ---- flat covers of drains and cables, and hydrants near lamp posts of roads where people walk
    g = np.flatnonzero((chance(p, 5) < .3) & (away < ESTATE))
    add(COVER, p[g] + off[g] * (edge[g] + .75)[:, None], turn[g], chance(p[g], 6))
    lamps, what = placed("roadside")
    lamps = lamps[what == 0]
    near = STRtree(walk[sort == 0]).query(shapely.points(lamps), predicate="dwithin", distance=5)[0]
    lamps = lamps[np.unique(near)]
    at = (lamps[:, None] + np.column_stack([np.sin(a), np.cos(a)]) * 2.6).reshape(-1, 2)
    road = STRtree(asphalt())
    n, d = road.query_nearest(shapely.points(at), return_distance=True, all_matches=False, max_distance=1.7)
    at, d, g = at[n[0]], d, road.geometries[n[1]]
    to = shapely.get_coordinates(shapely.shortest_line(shapely.points(at), g)).reshape(-1, 2, 2)
    ok = d > .75
    add(HYDRANT, at[ok], np.arctan2(*(to[ok, 1] - to[ok, 0]).T), np.floor(chance(at[ok], 7) * 9) + d[ok], near=had[kinds == 4])

    # Grey cabinets of the power and telephone companies stand at the same kerbs, with their doors to the pavement
    add(CABINET, at[ok], np.arctan2(*(at[ok] - to[ok, 1]).T), np.floor(chance(at[ok], 11) * 9) + d[ok])

    # ---- squares and pavements in front of malls and offices and around MRT exits: granite seats, planters, sorted recycling, direction signs
    gates = placed("exits")[0]
    busy_front = b["geom"][np.isin(b["style"], TOWN) & (b["top"] - b["base"] > 6)]
    town = walk[sort == 0]
    town = town[np.unique(np.concatenate([STRtree(busy_front).query(town, predicate="dwithin", distance=20)[0], STRtree(shapely.points(gates)).query(town, predicate="dwithin", distance=45)[0]]))]
    tp, tway, _ = along(town, 4.)
    toff = np.column_stack([tway[:, 1], -tway[:, 0]])
    tp, toff = np.concatenate([tp, tp]), np.concatenate([toff, -toff])
    tluck, tturn = chance(tp + toff, 12), np.arctan2(*-toff.T)
    old = {k: np.concatenate([a for a, _, kind, _ in kept if len(kind) and kind[0] == k] or [np.empty((0, 2))]) for k in (BENCH, BIN, PLANTER)}

    def front(use, gaps):
        """Places, headings and ranks beside those paths."""
        g = np.flatnonzero(use)
        return np.concatenate([tp[g] + toff[g] * v for v in gaps]), np.tile(tturn[g], len(gaps)), np.concatenate([tluck[g] + .25 * i for i in range(len(gaps))])

    stations = [s for s in json.loads((OUT / "stations.json").read_text()) if s.get("open")]
    target = (np.array([[s["x"], s["y"]] for s in stations], float), [f"{s['name']} MRT".upper() if not s["codes"][0][:2] in LRT else f"{s['name']} LRT".upper() for s in stations])
    sights = [r for r in json.loads((OUT / "search.json").read_text()) if r[0] in "l" and len(r[1]) <= 20 and re.fullmatch(r"[A-Za-z][A-Za-z &-]*", r[1])]
    inside = np.unique(STRtree(b["geom"][b["style"] == MALL]).query(shapely.points([r[2:4] for r in sights]), predicate="dwithin", distance=3)[0])
    sights = [sights[i] for i in inside]                # malls only: the list has small firms as well
    names = (np.array([r[2:4] for r in sights], float), [r[1].upper() for r in sights])
    at, turn, rank = front(tluck < .3, (1.5, 2.4))
    close = cKDTree(gates).query(at)[0]
    use = np.flatnonzero((close > 6) & (close < 160))
    use = np.delete(use, np.unique(solid.query(shapely.points(at[use]), predicate="dwithin", distance=1.9)[0]))      # room for the arms
    arms = [signpost(at[i], target, names) for i in use]
    good = np.array([len(v) > 0 for v in arms], bool)
    use, arms = use[good], [v for v in arms if v]
    k = add(FINGER, at[use], turn[use], rank[use] + close[use] / 100, ref=np.zeros((len(use), 2), int))
    kept[-1][3][:, 0] = len(texts) + np.arange(len(k))
    texts += [(arms[i][0], arms[i][1:]) for i in k]
    print("such as", [arms[i] for i in k[:: max(1, len(k) // 10)]])
    at, turn, rank = front(tluck < .4, (1.6, 2.6))
    add(SORTED, at, turn, rank)
    at, turn, rank = front(chance(np.floor(tp / 55), 13) < .5, (1.6, 2.8, 4.5))
    add(SLAB, at, turn, rank, near=old[BENCH])
    at, turn, rank = front(chance(np.floor(tp / 45), 14) < .36, (1.7, 3., 4.8))
    add(PLANTER, at, turn, rank, near=old[PLANTER])
    at, turn, rank = front(tluck < .6, (1.4, 2.4))
    add(BIN, at, turn, rank, near=np.concatenate([old[BIN], had[kinds == 1]]))

    # ---- squares and wide pavements: things stand along the edges and look inwards. Large ones have a second row farther in.
    # Most squares in front of malls and offices are not mapped as such: there they stand in rows along the walls, on ground that is drawn as paving
    g, other = squares(foot)
    inner = shapely.get_parts(shapely.buffer(g, -7))
    edge = shapely.get_rings(np.concatenate([g, inner[shapely.area(inner) > 60]]))
    edge = edge[shapely.length(edge) > 8]
    at, way, _ = along(edge, 4.)
    side = np.column_stack([-way[:, 1], way[:, 0]])
    inside = np.zeros(len(at), bool)
    inside[STRtree(g).query(shapely.points(at + side * .3), predicate="within")[0]] = True
    side[~inside] *= -1
    town = np.unique(np.concatenate([estate.query(shapely.points(at), predicate="dwithin", distance=ESTATE)[0], STRtree(busy_front).query(shapely.points(at), predicate="dwithin", distance=45)[0]]))
    at, side = at[town], side[town]
    rows = np.concatenate([shapely.get_exterior_ring(shapely.get_parts(shapely.simplify(shapely.buffer(busy_front, v, join_style="mitre", mitre_limit=2), .3))) for v in (4.5, 11.)])
    p, _, _ = along(rows, 4.)
    fit = paved(p)
    fit[np.unique(STRtree(other).query(shapely.points(p), predicate="within")[0])] = False
    fit[np.unique(STRtree(walk).query(shapely.points(p), predicate="dwithin", distance=2.2)[0])] = False
    p = p[fit]
    n = STRtree(busy_front).query_nearest(shapely.points(p), all_matches=False)[1]
    out = p - shapely.get_coordinates(shapely.shortest_line(shapely.points(p), busy_front[n])).reshape(-1, 2, 2)[:, 1]
    at, side = np.concatenate([at, p]), np.concatenate([side, out])
    away = np.minimum(cKDTree(gates).query(at)[0] - 3, cKDTree(placed("mallfronts")[0]).query(at)[0]) > 4      # people pour out there
    at, side = at[away], side[away]
    luck, turn, block = chance(at, 17), np.arctan2(*side.T), chance(np.floor(at / 34), 18)
    old = {k: np.concatenate([a for a, _, kind, _ in kept if len(kind) and kind[0] == k]) for k in (SORTED, SLAB, PLANTER, BIN)}
    for kind, use in ((SORTED, luck < .1), (SLAB, (block < .55) & (luck < .7)), (PLANTER, (block > .5) & (luck < .7)), (BIN, luck < .5)):
        add(kind, at[use], turn[use], luck[use], near=old[kind], square=True)
        print(NAMES[kind], len(kept[-1][0]), "on squares")

    # ---- in front of shops under HDB blocks: a bicycle rack, planters, benches and bins in a row off the shops, and flat covers
    fronts = b["geom"][np.unique(STRtree(b["geom"]).query(shapely.points(shops), predicate="dwithin", distance=1.)[1])]
    before = lambda v: shapely.get_exterior_ring(shapely.get_parts(shapely.simplify(shapely.buffer(fronts, v, join_style="mitre", mitre_limit=2), .05)))
    near_shop = cKDTree(shops)
    p, _, _ = along(before(7.2), 2.5)
    fit = paved(p) & (near_shop.query(p)[0] < 9)
    fit[np.unique(STRtree(other).query(shapely.points(p), predicate="within")[0])] = False
    p = p[fit]
    n = STRtree(fronts).query_nearest(shapely.points(p), all_matches=False)[1]
    out = unit(p - shapely.get_coordinates(shapely.shortest_line(shapely.points(p), fronts[n])).reshape(-1, 2, 2)[:, 1])
    luck, turn, block = chance(p, 21), np.arctan2(*out.T), chance(np.floor(p / 30), 22)
    old = {k: np.concatenate([a for a, _, kind, _ in kept if len(kind) and kind[0] == k]) for k in (BENCH, PLANTER, BIN, COVER)}
    old[RACK] = had[kinds == 9]
    for kind, use in ((RACK, luck < .5), (BIN, luck < .4), (BENCH, luck < .6), (PLANTER, block < .4), (COVER, luck < .5)):
        add(kind, p[use] + out[use] * (2. if kind == COVER else 0.), turn[use], luck[use], near=old[kind], square=True)
        print(NAMES[kind], len(kept[-1][0]), "in front of shops")

    # ---- parks: the shelters and barbecue pits of NParks' register, moved to the nearest free spot, then benches and bins along the paths
    zone, sort_ = areas()
    ring = np.concatenate([np.zeros((1, 2))] + [np.column_stack([np.sin(a), np.cos(a)]) * v for v in (2, 4, 6, 8, 10, 13)])
    trail = np.concatenate([walk[sort == 0], line[flat & (flags & (CAR | BRIDGE | CYCLE) == CYCLE)]])
    trails = STRtree(trail)
    for kind, name, far in ((HUT, "SHELTER", 13), (PIT, "BBQ PIT", 8)):
        spot_ = facilities(name)
        at = (spot_[:, None] + ring).reshape(-1, 2)
        rank = np.tile(np.hypot(*ring.T), len(spot_))
        use = rank <= far
        at, rank, own_ = at[use], rank[use], np.repeat(np.arange(len(spot_)), len(ring))[use]
        near = shapely.get_coordinates(shapely.shortest_line(shapely.points(at), trail[trails.query_nearest(shapely.points(at), all_matches=False)[1]])).reshape(-1, 2, 2)[:, 1]
        turn = np.arctan2(*(near - at).T)
        shape = rectangle(at, turn % (2 * np.pi), *SIZE[kind])
        ok = np.flatnonzero(free(shape))
        ok = ok[np.argsort(rank[ok], kind="stable")]
        ok = ok[np.unique(own_[ok], return_index=True)[1]]              # one spot for each record
        add(kind, at[ok], turn[ok], rank[ok])
        print(name, len(spot_), "on record,", len(kept[-1][0]), "drawn")
    green, wood, closed = (STRtree(zone[np.isin(sort_, k)]) for k in ((2,), (3, 4, 11), (5, 7, 8, 12, 14, 15, 16)))
    p, way, e = along(trail, 6.)
    inside = lambda t: np.isin(np.arange(len(p)), t.query(shapely.points(p), predicate="within")[0])
    park, wild = inside(green) & ~inside(closed), inside(wood) & ~inside(closed)
    wild &= ~park & (estate.query_nearest(shapely.points(p), return_distance=True, all_matches=False)[1] > ESTATE)
    tar_ = np.isin(np.arange(len(p)), STRtree(asphalt()).query(shapely.points(p), predicate="dwithin", distance=5.)[0])    # not on the verge of a road
    park, wild = park & ~tar_, wild & ~tar_
    edge = np.where(e < (sort == 0).sum(), .85, 1.5)
    off = np.column_stack([way[:, 1], -way[:, 0]])
    p, off, edge, park, wild = np.concatenate([p, p]), np.concatenate([off, -off]), np.tile(edge, 2), np.tile(park, 2), np.tile(wild, 2)
    turn, luck = np.arctan2(*-off.T), chance(p + off, 23)
    for use, apart in ((park, 55.), (wild, 170.)):
        g = np.flatnonzero(use)
        seats = np.concatenate([had[kinds == 0]] + [a for a, _, kind, _ in kept if len(kind) and kind[0] in (BENCH, SEAT)])
        at = np.concatenate([p[g] + off[g] * (edge[g] + v)[:, None] for v in (.8, 1.4, 2.2)])
        at_, turn_, rank = at, np.tile(turn[g], 3), np.concatenate([luck[g] + v for v in (0, .3, .6)])
        clear = cKDTree(seats).query(at_)[0] > apart
        add(BENCH, at_[clear], turn_[clear], rank[clear], ref=np.ones((clear.sum(), 2), int), apart=apart)      # the 1 stands for timber
        bench, face = kept[-1][0], kept[-1][1]
        ends = np.concatenate([bench + np.column_stack([np.cos(face), -np.sin(face)]) * v for v in (-1.6, 1.6)])
        bins = np.concatenate([had[kinds == 1]] + [a for a, _, kind, _ in kept if len(kind) and kind[0] == BIN])
        clear = cKDTree(bins).query(ends)[0] > 2 * apart
        add(BIN, ends[clear], np.tile(face, 2)[clear], chance(ends[clear], 24), apart=2 * apart)
        print(len(bench), "benches and", len(kept[-1][0]), "bins in", "parks" if apart < 100 else "woods and on lawns")

    # ---- inside condominiums: benches, planters and bins beside the paths between the blocks, away from the public road
    condo, streets_ = STRtree(b["geom"][np.isin(b["style"], CONDO) & (b["top"] - b["base"] > 9)]), STRtree(public)
    near = np.isin(np.arange(len(p)), condo.query(shapely.points(p), predicate="dwithin", distance=22)[0])
    near &= ~np.isin(np.arange(len(p)), streets_.query(shapely.points(p), predicate="dwithin", distance=14)[0]) & ~park & (estate.query_nearest(shapely.points(p), return_distance=True, all_matches=False)[1] > 30)
    g = np.flatnonzero(near)
    block = chance(np.floor(p[g] / 28), 25)
    at, turn_, rank = np.concatenate([p[g] + off[g] * (edge[g] + v)[:, None] for v in (.7, 1.4)]), np.tile(turn[g], 2), np.concatenate([luck[g], luck[g] + .3])
    for kind, use, apart in ((BENCH, rank < 2, 40.), (PLANTER, np.tile(block < .5, 2), 5.), (BIN, rank < 2, 70.)):
        old = np.concatenate([a for a, _, kind_, _ in kept if len(kind_) and kind_[0] == kind])
        clear = use & (cKDTree(old).query(at)[0] > apart)
        add(kind, at[clear], turn_[clear], rank[clear], ref=np.ones((clear.sum(), 2), int), apart=apart)
        print(NAMES[kind], len(kept[-1][0]), "in condominiums")

    # ---- landed houses have a blue and a green bin on wheels, outside the wall and away from the gate
    at, turn = [], []
    for mid, s in files(DEST / "gardens"):
        on = np.flatnonzero(s["p_kind"] & 1 > 0)
        h = (s["p_dir"][on] + s["p_turn"][on] / 100) / 256 * 2 * np.pi
        way, u = np.column_stack([np.sin(h), np.cos(h)]), np.column_stack([-np.cos(h), np.sin(h)])
        middle, wide, deep = s["p_xy"].reshape(-1, 2)[on] * UNIT + mid, s["p_wide"][on, None] / 20, s["p_deep"][on, None] / 20
        side = np.where(chance(middle, 1) < .5, 1, -1)[:, None]                # bayOf() in src/city/gardens/yard.ts puts the gate on the other side
        at.append(middle + u * side * np.maximum(0, wide - 1.) + way * (deep + .55))
        turn.append(h)
    at, turn = np.concatenate(at), np.concatenate(turn)
    use = chance(at, 15) < .55
    add(WHEELIE, at[use], turn[use], chance(at[use], 16))

    # ---- the narrow drain with a grating that runs along one side of many paths
    left = chance(shapely.get_coordinates(shapely.line_interpolate_point(own, .5, normalized=True)), 8)
    g = np.flatnonzero((left < .46) & (shapely.length(own) > 9))
    # Every line runs with the path on its right, so the drawing knows which edge of the concrete reaches to the paving
    side = shapely.offset_curve(np.where(left[g] < .23, own[g], shapely.reverse(own[g])), 1.18, join_style="mitre")
    # One more along the edge of the paving that shopfronts.py lays 3 m wide in front of the shops
    edge = before(3.35)
    edge = np.where(shapely.is_ccw(edge), shapely.reverse(edge), edge)
    side, edge = ([q for q in shapely.get_parts(shapely.simplify(g, .06)) if q.geom_type in ("LineString", "LinearRing") and q.length > 5] for g in (side, edge))
    first = len(side)
    side += [shapely.LineString(q.coords) for q in edge]
    c, k = shapely.get_coordinates(shapely.segmentize(np.array(side, object), 5.), return_index=True)
    e = np.flatnonzero(k[1:] == k[:-1])
    a, z = c[e], c[e + 1]
    size = np.hypot(*(z - a).T)
    ok = (size > .4) & ((k[e] < first) | (near_shop.query((a + z) / 2)[0] < 4.5))
    a, z, size = a[ok], z[ok], size[ok]
    shape = shapely.buffer(shapely.linestrings(np.stack([a, z], 1)), .2, cap_style="flat")
    ok = free(shape, True)
    ok[np.unique(STRtree(np.concatenate(busy)).query(shape, predicate="dwithin", distance=.1)[0])] = False
    i, j = STRtree(shape).query(shape[ok], predicate="overlaps")       # paths that cross would lay one drain over another
    i = np.flatnonzero(ok)[i]
    deep = shapely.area(shapely.intersection(shape[i], shape[j])) > .12
    ok[i[deep & (i > j)]] = False
    a, z, size = a[ok], z[ok], size[ok]
    # Runs of less than 8 metres are left out. The others begin and end at a covered pit
    _, name = np.unique(np.rint(np.concatenate([a, z]) * 50).astype(int), axis=0, return_inverse=True)
    name = name.ravel().reshape(2, -1)
    run = connected_components(coo_matrix((np.ones(len(a)), name), shape=(name.max() + 1,) * 2), directed=False)[1][name[0]]
    long = np.bincount(run, size)[run] >= 8
    a, z, size, name = a[long], z[long], size[long], name[:, long]
    ends = np.bincount(name.ravel(), minlength=name.max() + 1)[name] == 1
    way = unit(z - a)
    pit = np.concatenate([(a + way * .3)[ends[0]], (z - way * .3)[ends[1]]])
    kept.append((pit, np.arctan2(*np.concatenate([way[ends[0]], way[ends[1]]]).T) % (2 * np.pi), np.full(len(pit), SUMP), np.zeros((len(pit), 2), int)))
    said["drain pits"] = len(pit)
    kept.append(((a + z) / 2, np.zeros(len(a)), np.full(len(a), DRAIN), np.rint((z - a) / 2 / UNIT).astype(int)))
    said["drains"] = len(a)
    said["km of drain"] = round(size.sum() / 1000, 1)

    at, turn, kind, more = (np.concatenate(v) for v in zip(*kept))
    print(said)
    letters = [[t, *r] for t, r in texts]
    text = "\n".join("|".join(r) for r in letters).encode("ascii", "replace")
    publish("everyday", "Benches, bins, block boards", at, heading=turn, kind=kind, items={"p_a": ("i2", more[:, 0]), "p_b": ("i2", more[:, 1])}, extra={"boards.bin": {"text": ("u1", np.frombuffer(text, np.uint8))}},
            sources=[OSM, HDB, open_data("Park Facilities", "National Parks Board", PARKS, "2026-12-24")], measured="the HDB blocks, their numbers and streets, the footpaths and roads, the entrances of the car parks, and where NParks has shelters and barbecue pits",
            estimated="where every bench, table, bin, planter, direction sign, block board, barrier, hydrant, cabinet, drain and cover stands, and how it looks. They follow photos and stand only where there is room",
            checks=CHECKS)


HDB = dict(name="HDB Existing Building and HDB Property Information", publisher="Housing and Development Board", url="https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view",
           licence="Singapore Open Data Licence v1.0", date="2026-12-25")
CHECKS = [dict(name=f"{n} MRT station", lat=la, lon=lo, within=300, url=f"https://en.wikipedia.org/wiki/{n.replace(' ', '_')}_MRT_station") for n, la, lo in STATIONS]

if __name__ == "__main__":
    main()
