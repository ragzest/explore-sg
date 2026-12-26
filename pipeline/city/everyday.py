"""Everyday things in HDB neighbourhoods: benches, stone tables, litter bins, block boards, path barriers, drains, covers and hydrants.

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
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import DEST, UNIT, publish  # noqa: E402
from config import OUT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402
from decks import Ground  # noqa: E402
from gardens import chance  # noqa: E402
from keepclear import PATHS, spans  # noqa: E402
from linkways import STATIONS  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import BRIDGE, CAR, asphalt, base, files, footpaths, lines, lots, network, red, stops  # noqa: E402
from space import CYCLE, items as placed, polygons  # noqa: E402

BENCH, SEAT, TABLE, BIN, BOARD, HOOP, BOLLARD, HYDRANT, COVER, DRAIN, PLANTER, CABINET = range(12)     # p_kind. src/city/everyday/index.ts has the same list
NAMES = ["benches", "tables with a bench", "round tables", "litter bins", "block boards", "path barriers", "bollards", "hydrants", "covers", "drains", "planters", "cabinets"]
SIZE = {BENCH: (1.9, .8), SEAT: (1.9, 1.9), TABLE: (2.5, 2.5), BIN: (.6, .6), BOARD: (1.5, .4), HOOP: (1.3, .12), BOLLARD: (.2, .2), HYDRANT: (.5, .4), COVER: (1.3, .8), PLANTER: (1.8, .8), CABINET: (1.7, .6)}   # metres across and along the way it faces
APART = {BENCH: 34., SEAT: 75., TABLE: 60., BIN: 32., PLANTER: 7., CABINET: 95., BOARD: 90., HOOP: 1.3, BOLLARD: 1.2, HYDRANT: 105., COVER: 34.}         # metres between two of a kind
HOMES = (1, 2, 3, 4, 5)                                 # b_style of blocks of flats
ESTATE = 38.                                            # metres around a block that belong to its estate
WALK = .95                                              # metres from the middle of a footpath that stay free
ROWS = 3                                                # rows of numbers on a board
SHORT = {"Street": "St", "Avenue": "Ave", "Road": "Rd", "Drive": "Dr", "Crescent": "Cres", "Lorong": "Lor", "Jalan": "Jln", "Bukit": "Bt", "Central": "Ctrl", "Close": "Cl", "Place": "Pl",
         "Upper": "Upp", "North": "Nth", "South": "Sth", "Terrace": "Ter", "Link": "Link"}
PLAY = .05                                              # metres per step in the shapes of the part `play`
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


def ways():
    """Drawn footpaths, park connectors and low decks: nothing upright stands on them."""
    out = []
    for f in sorted((OUT / "streets").glob("*_*.bin")):
        tile = tuple(int(v) for v in f.stem.split("_"))
        s = unpack(f.read_bytes())[1]
        out.append(polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], (np.array(tile) + .5) * TILE_M)[np.isin(s["p_kind"], PATHS)])
        out.append(spans("pcn", tile, lambda s: (np.ones(len(s["p_kind"]), bool), np.maximum(s["p_la"], s["p_lb"]) / 50, np.maximum(s["p_ra"], s["p_rb"]) / 50)))
    g = np.concatenate(out)
    return g[~shapely.is_empty(g)]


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
    others = np.concatenate([placed(p)[0] for p in ("utilities", "tanks", "petrol", "chargers", "exits", "taxistands", "hawkers", "interchanges")])
    shops = placed("shopfronts")[0]
    linear = np.concatenate([hoardings(), boundaries()])
    roofs = strips("linkways", 1.45)
    solid = STRtree(b["geom"])
    posts = shapely.buffer(shapely.points(spot), radius, quad_segs=2)
    # What each thing keeps away from, in metres. The last number is for flat things, which people may step on
    keep = [(solid, .5, .3), (STRtree(tar), .45, .25), (STRtree(np.concatenate([ride, drive, lots()])), .4, .2), (STRtree(walk), WALK, .85), (STRtree(ways()), .12, .02), (STRtree(water), .5, .3),
            (STRtree(posts), .35, .05), (STRtree(linear), .5, .2), (STRtree(np.concatenate([strips("plots", .2), strips("walkways", 1.6)])), .4, .2), (STRtree(roofs), .1, .05),
            (STRtree(stops()), .6, .3), (STRtree(floors()), .5, .2), (STRtree(red()), .3, .1), (STRtree(shapely.points(others)), 3.5, 3.5), (STRtree(shapely.points(shops)), 3., 1.8)]
    ground = Ground()
    said, busy, kept = {}, [], []

    def free(shape, thin=False):
        ok = np.ones(len(shape), bool)
        for tree, gap, less in keep:
            left = np.flatnonzero(ok)
            ok[left[np.unique(tree.query(shape[left], predicate="dwithin", distance=less if thin else gap)[0])]] = False
        return ok

    def add(kind, at, turn, rank, near=None, ref=None):
        """Keeps what stands free, the lowest rank first, and not closer to its own kind than usual. `near` are more points to keep away from."""
        turn = np.asarray(turn) % (2 * np.pi)
        shape = rectangle(at, turn, *SIZE[kind])
        ok = free(shape, kind == COVER)
        if busy:
            ok[np.unique(STRtree(np.concatenate(busy)).query(shape, predicate="dwithin", distance=.25)[0])] = False
        if kind in (SEAT, TABLE, BENCH, BOARD, PLANTER, CABINET):         # they are level, so the ground has to be too
            c = shapely.get_coordinates(shape).reshape(-1, 5, 2)
            ok &= np.ptp(np.column_stack([ground.at(c[:, k]) for k in range(4)]), 1) < .16
        i = np.flatnonzero(ok)
        i = i[np.argsort(rank[i], kind="stable")]
        if near is not None and len(near):
            i = i[cKDTree(near).query(at[i])[0] > APART[kind]]
        out, tree = np.zeros(len(at), bool), cKDTree(at[i])
        gone = np.zeros(len(i), bool)
        for k in range(len(i)):
            if not gone[k]:
                out[i[k]] = True
                gone[tree.query_ball_point(at[i[k]], APART[kind])] = True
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
    ends = np.concatenate([bench + np.column_stack([np.cos(face), -np.sin(face)]) * s for s in (-1.45, 1.45)])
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

    # ---- the narrow drain with a grating that runs along one side of many paths
    left = chance(shapely.get_coordinates(shapely.line_interpolate_point(own, .5, normalized=True)), 8)
    g = np.flatnonzero((left < .46) & (shapely.length(own) > 9))
    side = shapely.offset_curve(own[g], np.where(left[g] < .23, 1.18, -1.18), join_style="mitre")
    side = [q for q in shapely.get_parts(shapely.simplify(side, .06)) if q.geom_type == "LineString" and q.length > 5]
    c, k = shapely.get_coordinates(shapely.segmentize(np.array(side, object), 5.), return_index=True)
    e = np.flatnonzero(k[1:] == k[:-1])
    a, z = c[e], c[e + 1]
    size = np.hypot(*(z - a).T)
    ok = size > .4
    a, z, size = a[ok], z[ok], size[ok]
    shape = shapely.buffer(shapely.linestrings(np.stack([a, z], 1)), .2, cap_style="flat")
    ok = free(shape, True)
    ok[np.unique(STRtree(np.concatenate(busy)).query(shape, predicate="dwithin", distance=.1)[0])] = False
    i, j = STRtree(shape).query(shape[ok], predicate="overlaps")       # paths that cross would lay one drain over another
    i = np.flatnonzero(ok)[i]
    deep = shapely.area(shapely.intersection(shape[i], shape[j])) > .12
    ok[i[deep & (i > j)]] = False
    kept.append(((a + z)[ok] / 2, np.zeros(ok.sum()), np.full(ok.sum(), DRAIN), np.rint((z - a)[ok] / 2 / UNIT).astype(int)))
    said["drains"] = int(ok.sum())
    said["km of drain"] = round(size[ok].sum() / 1000, 1)

    at, turn, kind, more = (np.concatenate(v) for v in zip(*kept))
    print(said)
    letters = [[t, *r] for t, r in texts]
    text = "\n".join("|".join(r) for r in letters).encode("ascii", "replace")
    publish("everyday", "Benches, bins, block boards", at, heading=turn, kind=kind, items={"p_a": ("i2", more[:, 0]), "p_b": ("i2", more[:, 1])}, extra={"boards.bin": {"text": ("u1", np.frombuffer(text, np.uint8))}},
            sources=[OSM, HDB], measured="the HDB blocks, their numbers and streets, the footpaths and roads, and the entrances of the car parks",
            estimated="where every bench, table, litter bin, planter, block board, barrier, hydrant, cabinet, drain and cover stands, and how it looks. They follow photos of HDB estates and stand only where there is room",
            checks=CHECKS)


HDB = dict(name="HDB Existing Building and HDB Property Information", publisher="Housing and Development Board", url="https://data.gov.sg/datasets/d_16b157c52ed637edd6ba1232e026258d/view",
           licence="Singapore Open Data Licence v1.0", date="2026-12-25")
CHECKS = [dict(name=f"{n} MRT station", lat=la, lon=lo, within=300, url=f"https://en.wikipedia.org/wiki/{n.replace(' ', '_')}_MRT_station") for n, la, lo in STATIONS]

if __name__ == "__main__":
    main()
