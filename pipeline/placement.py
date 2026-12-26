"""Does everything that moves keep to where it can go, and does every building stand properly? Checked for the whole island.

python pipeline/placement.py              counts for every check
python pipeline/placement.py buses 40     the forty worst places of one check: metres east, metres north, how bad, link for the app

It reads only the files that the app loads. city/space.py does the same for things that stand still.
pipeline/tests/test_placement.py runs all of this on every change, and docs/CHECKS.md says what each check means.
"""
import json
import sys
from functools import cache
from pathlib import Path

import numpy as np
import shapely
from shapely.strtree import STRtree

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "city")]
from config import OUT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402
from openings import opened, openings  # noqa: E402
from space import polygons  # noqa: E402
from waters import published  # noqa: E402

PUBLIC = OUT.parent
CITY = PUBLIC / "city"
SLACK = .3                     # metres that an outline may be out
LOW = 3.5                      # a building part that starts above this leaves room below
HDB = (1, 2, 3, 4)             # b_style of blocks of flats
CANOPY, SHELTER = 20, 12       # b_style and b_cat of roofs on posts
CAR, BIKE, FWD, BACK, BRIDGE = 1, 2, 4, 8, 16            # e_flags
WATER = 5
CAR_HALF, BUS_HALF = .9, 1.25


# ---------------------------------------------------------------- what is there

def files(folder, name="*_*.bin"):
    """(tile centre, sections) of each tile file in a folder."""
    for p in sorted(folder.glob(name)):
        tile = np.array([int(v) for v in p.stem.split("_")[-2:]])
        yield (tile + .5) * TILE_M, unpack(p.read_bytes())[1]


@cache
def base():
    """The base map as drawn: buildings that no part replaces, and inland water."""
    parts, water = [], []
    for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        at, s = (np.array(t[:2]) + .5) * TILE_M, unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        poly = lambda k: polygons(s[f"{k}_xy"].reshape(-1, 2) / 10, s[f"{k}_n"], s[f"{k}_rings"], at)
        parts.append(dict(geom=poly("b"), base=s["b_base"] / 10, top=s["b_top"] / 10, cat=s["b_cat"], style=s["b_style"], ground=s["b_ground"], id=s["b_id"].astype(np.int64) + i * 10**7))
        water.append(poly("a")[s["a_kind"] == WATER])
    # Water of more than 2,500 square metres is in the overview: Marina Bay, the reservoirs and the wide rivers
    s = unpack((OUT / "overview.bin").read_bytes())[1]
    water.append(polygons(s["a_xy"].reshape(-1, 2).astype(float), s["a_n"], s["a_rings"], np.zeros(2))[s["a_kind"] == WATER])
    b = {k: np.concatenate([p[k] for p in parts]) for k in parts[0]}
    gone = [json.loads(p.read_text()).get("replaces", []) for p in CITY.glob("*/manifest.json")]
    gone += [json.loads((HERE.parent / "src/engine/shapes.json").read_text())["gone"]]
    gone = shapely.points(np.concatenate([np.reshape(g, (-1, 2)) for g in gone]))
    hit = STRtree(b["geom"]).query(gone, predicate="intersects")[1]
    keep = ~np.isin(b["id"], b["id"][hit]) & (shapely.area(b["geom"]) > .5)      # a building in several pieces goes as a whole
    return {k: v[keep] for k, v in b.items()}, shapely.make_valid(np.concatenate(water))


@cache
def walls():
    """Buildings that block the way at street level, with the openings that streets run through."""
    b, _ = base()
    return opened(b["geom"][(b["base"] < LOW) & (b["style"] != CANOPY) & (b["cat"] != SHELTER) & (b["top"] - b["base"] > 1)])


@cache
def void_decks():
    """HDB blocks on columns: outlines, and the walls around the lifts and stairs that stand under each. As boxOf() and coresOf() in src/engine/solids.ts."""
    b, _ = base()
    ring, core = b["geom"][(b["base"] == 0) & (b["top"] > 12) & np.isin(b["style"], HDB) & (b["ground"] == 0)], []
    for g in (max(shapely.get_parts(r), key=shapely.area) for r in ring):
        p = np.asarray(g.exterior.coords)[:-1]
        v = np.roll(p, -1, 0) - p
        turn = np.arctan2(*v[np.argmax(np.hypot(*v.T))][::-1])
        c, s = np.cos(turn), np.sin(turn)
        q = p @ np.array([[c, -s], [s, c]])
        low, high = q.min(0), q.max(0)
        mid, half = (low + high) / 2 @ np.array([[c, s], [-s, c]]), (high - low) / 2
        u, w = np.array([c, s]), np.array([-s, c])
        if half[1] > half[0]:
            half, u, w = half[::-1], w, -u
        n, long, wide = max(1, int(half[0] / 16 + .5)), min(3.4, half[0] * .3), min(2.6, half[1] * .42)
        corner, at = np.array([u * long * i + w * wide * j for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1), (0, 0))]), []
        for q in range(n):
            # To both sides of the middle line where that lies outside, and a little farther along
            for f, h in ((f, h) for f in (0, 5, -5) for h in (0, .35, -.35, .6, -.6)):
                p = mid + (((q + .5) / n - .5) * 2 * half[0] + f) * u + h * half[1] * w
                if shapely.contains_xy(g, *(p + corner).T).all() and all(np.hypot(*(p - o)) > 2 * long + 3 for o in at):
                    at.append(p)
                    core.append(shapely.Polygon(p + corner[:4]))
                    break
    return ring, np.array(core, object)


def opened_decks(solid):
    """These walls, with the void decks open for people on foot."""
    ring, core = void_decks()
    i, j = STRtree(ring).query(shapely.centroid(solid), predicate="dwithin", distance=40)
    same = (np.abs(shapely.area(solid[i]) - shapely.area(ring[j])) < .5) & (shapely.distance(shapely.centroid(solid[i]), shapely.centroid(ring[j])) < .1)
    return np.concatenate([np.delete(solid, i[same]), core])


@cache
def asphalt():
    return np.concatenate([polygons(s["a_xy"].reshape(-1, 2) / 40, s["a_n"], s["a_rings"], at) for at, s in files(OUT / "streets")])


@cache
def carried():
    """Asphalt, and what other parts draw for traffic to drive on: the ramps to bridges, and covered streets."""
    s = unpack((OUT / "decks.bin").read_bytes())[1]
    xy, n = s["d_xy"].reshape(-1, 2) / 10, s["d_n"].astype(int)
    i = np.setdiff1d(np.arange(len(xy)), np.cumsum(n) - 1)          # stations with a next one on the same deck
    i = i[np.repeat(s["d_open"], n)[i] == 0]                        # a bridge itself has nothing to do with the street below
    way = xy[i + 1] - xy[i]
    side = np.column_stack([-way[:, 1], way[:, 0]]) / np.maximum(np.hypot(*way.T), 1e-6)[:, None]
    left, right = s["d_left"] / 10, s["d_right"] / 10
    deck = shapely.polygons(np.stack([xy[i] + side * left[i, None], xy[i + 1] + side * left[i + 1, None], xy[i + 1] - side * right[i + 1, None], xy[i] - side * right[i, None]], 1))
    s = unpack((CITY / "tunnels" / "roads.bin").read_bytes())[1]
    under = shapely.buffer(lines(s["l_xy"].reshape(-1, 2) / 10, s["l_n"].astype(int)), s["l_half"] / 10, cap_style="square")
    # Closes the hairlines between one quad and the next
    more = shapely.get_parts(shapely.union_all(np.concatenate([shapely.buffer(deck, .05, quad_segs=1), under])))
    # No ground counts twice
    i, j = STRtree(asphalt()).query(more, predicate="intersects")
    for k in np.unique(i):
        more[k] = shapely.difference(more[k], shapely.union_all(asphalt()[j[i == k]]))
    return np.concatenate([asphalt(), more])


def drawn(part):
    """Kerbs (k) or lane markings (m) as stored, those on the ground only."""
    out = []
    for at, s in files(OUT / "streets"):
        if len(s[f"{part}_n"]):
            g = lines(s[f"{part}_xy"].reshape(-1, 2) / 40 + at, s[f"{part}_n"].astype(int))
            out.append(g[(s["m_up"] == 0) & (s["m_style"] != 29)] if part == "m" else g)     # 29 is the tactile tiles on the pavement
    return np.concatenate(out)


@cache
def red():
    """Cycling paths with LTA's red coating."""
    from streets import RED
    return np.concatenate([polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], at)[s["p_kind"] == RED] for at, s in files(OUT / "streets")])


@cache
def firm():
    """What covers water at street level: roads, pavements, verges, piers, and the footbridges and low decks of the walkways part."""
    made = [polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], at)[~np.isin(s["p_kind"], (0, 5))] for at, s in files(OUT / "streets")]
    s = unpack((CITY / "piers" / "decks.bin").read_bytes())[1]
    made.append(polygons(s["d_xy"].reshape(-1, 2) / 10, s["d_n"], s["d_rings"], np.zeros(2)))
    for at, s in files(CITY / "walkways"):
        mid, half = s["p_xy"].reshape(-1, 2) / 40 + at, np.column_stack([s["p_dx"], s["p_dy"]]) / 40
        made.append(shapely.buffer(shapely.linestrings(np.stack([mid - half, mid + half], 1)), s["p_w"] / 20 + .5, quad_segs=2))
    return np.concatenate([asphalt(), *made])


@cache
def flooded():
    """Pieces of red cycling path that lie on open water, where no path for riders runs: LTA draws its paths straight on over a river,
    and the bridge that carries this one is drawn beside it. Where riders do follow the strip, it goes along the bank or over a drain."""
    path, water = red(), base()[1]
    i, j = STRtree(water).query(path, predicate="intersects")
    wet = [shapely.intersection(path[k], shapely.union_all(water[j[i == k]])) for k in np.unique(i)]
    wet = shapely.get_parts(shapely.union_all(np.array(wet, object)))
    wet = wet[shapely.area(wet) > .5]
    line, flags, cls, level, _ = network()
    near = line[(cls == 7) & (flags & BIKE > 0) & (flags & BRIDGE == 0) & (level == 0)]
    return np.delete(wet, STRtree(near).query(wet, predicate="dwithin", distance=1)[0])


def lines(xy, counts):
    return shapely.linestrings(xy, indices=np.repeat(np.arange(len(counts)), counts))


@cache
def network():
    """Every road and path that vehicles or riders use, with its flags, class, level and half width."""
    got = []
    for at, s in files(OUT / "nav"):
        n = s["e_n"].astype(int)
        got.append((lines(s["e_xy"].reshape(-1, 2) / 10 + at, n), s["e_flags"].astype(int), s["e_cls"].astype(int), s["e_level"].astype(int) - 5, s["e_half"] / 10))
    return [np.concatenate(v) for v in zip(*got)]


@cache
def lanes():
    """The middle of each lane that traffic drives in at street level."""
    out = []
    for f in sorted((CITY / "traffic").glob("lanes_*.bin")):
        key = f.stem[6:]
        s, lane = unpack((OUT / "nav" / f"{key}.bin").read_bytes())[1], unpack(f.read_bytes())[1]
        n = s["e_n"].astype(int)
        road = lines(s["e_xy"].reshape(-1, 2) / 10 + (np.array([int(v) for v in key.split("_")]) + .5) * TILE_M, n)
        many, k = lane["n"].astype(int).reshape(-1, 2).sum(1), lane["k"].astype(int)
        if len(many) != len(n):                 # traffic.py has to run again after nav.py. stale() counts these
            continue
        # Points every 6 m along each road, and the way to its left there
        long = shapely.length(road)
        points = np.maximum(k, long // 6 + 2).astype(int)
        first, edge = np.cumsum(points) - points, np.repeat(np.arange(len(n)), points)
        step = np.arange(len(edge)) - first[edge]
        part = step / (points[edge] - 1)
        xy = shapely.get_coordinates(shapely.line_interpolate_point(road[edge], part, normalized=True))
        way = xy[first[edge] + np.minimum(step + 1, points[edge] - 1)] - xy[first[edge] + np.maximum(step - 1, 0)]
        left = np.column_stack([-way[:, 1], way[:, 0]]) / np.maximum(np.hypot(*way.T), 1e-6)[:, None]
        # Every lane has its distance from the middle of the road at k even steps
        row = np.repeat(np.cumsum(many * k) - many * k, many) + (np.arange(many.sum()) - np.repeat(np.cumsum(many) - many, many)) * np.repeat(k, many)
        of = np.repeat(np.arange(len(n)), many)
        use = ~below(road, s["e_flags"])[of] & ((s["e_flags"][of] & BRIDGE) == 0) & (s["e_level"][of] == 5) & (s["e_cls"][of] <= 6) & (long[of] > 1)
        row, of = row[use], of[use]
        own = np.repeat(np.arange(len(of)), points[of])
        at = first[of][own] + np.arange(len(own)) - np.repeat(np.cumsum(points[of]) - points[of], points[of])
        t = part[at] * (k[of][own] - 1)
        i = np.minimum(t.astype(int), np.maximum(k[of][own] - 2, 0))
        far, near = lane["off"][row[own] + np.minimum(i + 1, k[of][own] - 1)] / 10 - 12.8, lane["off"][row[own] + i] / 10 - 12.8
        out.append(shapely.linestrings(xy[at] + left[at] * (near + (far - near) * (t - i))[:, None], indices=own))
    return np.concatenate(out)


@cache
def buses(halls=False):
    """The line that a bus drives at street level, in pieces of about 4 m. As `laneLine` in src/travel/busroute.ts does. Not in the tunnels and halls of the tunnels part, unless asked."""
    s = unpack((PUBLIC / "bus" / "bus.bin").read_bytes())[1]
    lanes = unpack((PUBLIC / "bus" / "lanes.bin").read_bytes())[1]
    ends, last = np.cumsum(s["leg_n"].astype(int)), np.cumsum(lanes["o_n"].astype(int))
    step, side = s["leg_step"].reshape(-1, 2).astype(int), (lanes["o_off"].astype(float) - 128) / 10
    mean = lambda v: np.r_[v[:1], (v[:-2] + v[1:-1] + v[2:]) / 3, v[-1:]]
    got = []
    for k, (n, at) in enumerate(zip(s["leg_n"].astype(int), ends)):
        # Steps are stored one fewer than points, so each earlier leg shifts them by one
        xy = (s["leg_start"][k * 2:k * 2 + 2] + np.r_[np.zeros((1, 2), int), step[at - n - k:at - k - 1]].cumsum(0)) / 4
        along = np.r_[0, np.hypot(*np.diff(xy, axis=0).T).cumsum()]
        if along[-1] < 12:
            continue
        t = np.linspace(0, along[-1], int(np.ceil(along[-1] / 4)) + 1)
        p = np.column_stack([mean(np.interp(t, along, xy[:, i])) for i in (0, 1)])
        off = side[last[k] - lanes["o_n"][k]:last[k]]
        off = mean(mean(np.interp(t, np.arange(len(off)) * 8, off)))
        way = np.gradient(p, axis=0)
        way /= np.maximum(np.hypot(*way.T), 1e-9)[:, None]
        p += np.column_stack([-way[:, 1], way[:, 0]]) * off[:, None]
        low = s["leg_level"][at - n:at][np.minimum(np.searchsorted(along, t), n - 1)] == 0
        got.append(np.column_stack([p[:-1], p[1:]])[low[1:] & low[:-1]])
    # Legs share most of their roads: one piece for each 4 m and heading
    got = np.concatenate(got)
    turn = np.round(np.arctan2(got[:, 2] - got[:, 0], got[:, 3] - got[:, 1]) / np.pi * 4) % 8
    _, one = np.unique(np.column_stack([np.floor((got[:, :2] + got[:, 2:]) / 8), turn]), axis=0, return_index=True)
    line = shapely.linestrings(got[one].reshape(-1, 2, 2))
    if halls:
        return line
    s = unpack((CITY / "tunnels" / "roads.bin").read_bytes())[1]
    below = shapely.buffer(lines(s["l_xy"].reshape(-1, 2) / 10, s["l_n"].astype(int)), s["l_half"] / 10 + 2, quad_segs=2)
    i, j = STRtree(below).query(line, predicate="intersects")
    for k in np.unique(i):
        line[k] = shapely.difference(line[k], shapely.union_all(below[j[i == k]]))
    return line


@cache
def footpaths():
    """The paths people walk on, and their kinds: 0 is a pavement or path, 1 to 5 cross or share a road, 9 is a footbridge or its stairs."""
    got = []
    for at, s in files(CITY / "people", "walk_*_*.bin"):
        n = s["e_n"].astype(int)
        first = np.cumsum(n) - n
        step = np.zeros((n.sum(), 2), int)
        move = (s["e_step"].astype(int) + s["e_more"].astype(int) * 256).reshape(2, -1).T      # zigzag numbers
        step[np.setdiff1d(np.arange(len(step)), first)] = np.where(move & 1, -(move + 1) // 2, move // 2)
        step[first] = s["e_at"].reshape(2, -1).T              # from the end of the path before
        kind = s["e_kind"].copy()
        kind[s["u_edge"]] = 9
        got.append((lines(np.cumsum(step, 0) / 10 + at, n), kind))
    return [np.concatenate(v) for v in zip(*got)]


@cache
def lots():
    """Outlines of the vehicles' room in each kerbside lot that is used."""
    got = [np.column_stack([s["p_xy"].reshape(-1, 2) / 40 + at, s["p_way"] / 65536 * 2 * np.pi, s["p_wide"] / 20, s["p_long"] / 10])[s["p_shut"] == 0] for at, s in files(CITY / "parked")]
    x, y, way, wide, long = np.concatenate(got).T
    u, v = np.column_stack([np.sin(way), np.cos(way)]), np.column_stack([np.cos(way), -np.sin(way)])
    corner = [np.column_stack([x, y]) + u * (a * long / 2)[:, None] + v * (b * wide / 2)[:, None] for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    return shapely.polygons(np.stack(corner, 1))


# ---------------------------------------------------------------- checks. Each gives geometries and how bad each one is

@cache
def stops():
    """Paving and roof of each bus shelter, as src/travel/stops.ts places them."""
    place = json.loads((PUBLIC / "bus/shelters.json").read_text())
    rows = [(r[5:8], place[r[0]]) for r in json.loads((PUBLIC / "bus/bus.json").read_text())["stops"] if place[r[0]][0] > 0]
    x, y, way = np.array([r for r, _ in rows], float).T
    ahead, left = np.column_stack([np.sin(way), np.cos(way)]), np.column_stack([-np.cos(way), np.sin(way)])
    mid = np.column_stack([x, y]) + ahead * np.array([[p[1]] for _, p in rows]) + left * np.array([[p[2]] for _, p in rows])
    long, deep = np.array([[0, 4.4, 7.8, 11.4][p[0]] + 1.5 for _, p in rows]) / 2, np.array([1.9 if len(p) > 3 and p[3] else 2.8 for _, p in rows]) / 2
    return shapely.polygons(np.stack([mid + ahead * (a * long)[:, None] + left * (b * deep)[:, None] for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))], 1))


def metres_in(line, polys, half=0.):
    """Metres of each line that run through the polygons, or nearer to them than `half`. A negative one forgives the edge."""
    i, j = STRtree(polys).query(line, predicate="dwithin", distance=max(half, 0))
    which, back = np.unique(j, return_inverse=True)
    grown = shapely.buffer(polys[which], half, quad_segs=2)
    return np.bincount(i, shapely.length(shapely.intersection(line[i], grown[back])), len(line))


def metres_off(line, polys):
    """Metres of each line that no polygon covers."""
    i, j = STRtree(polys).query(line, predicate="intersects")
    return np.maximum(shapely.length(line) - np.bincount(i, shapely.length(shapely.intersection(line[i], polys[j])), len(line)), 0)


def metres_wet(line):
    """Metres of each line on open water, over 3 m from the bank, with nothing drawn that carries it. Drains that are mapped as a line are narrower."""
    out = metres_in(line, base()[1], -3)
    wet = np.flatnonzero(out > 3)
    i, j = STRtree(base()[1]).query(line[wet], predicate="intersects")
    under, tree = {k: base()[1][j[i == k]] for k in np.unique(i)}, STRtree(firm())
    for k, water in under.items():
        part = shapely.intersection(line[wet[k]], shapely.buffer(shapely.union_all(water), -3))
        dry = tree.query(part, predicate="intersects")
        out[wet[k]] = shapely.length(shapely.difference(part, shapely.union_all(firm()[dry])) if len(dry) else part)
    return out


def overlap(poly, other=None):
    """Square metres that each polygon shares with the worst of the others."""
    i, j = STRtree(poly if other is None else other).query(poly, predicate="intersects")
    if other is None:
        i, j = i[i < j], j[i < j]
    out = np.zeros(len(poly))
    np.maximum.at(out, i, shapely.area(shapely.intersection(poly[i], (poly if other is None else other)[j])))
    return out


def stale():
    """Tiles whose lanes were made for another version of the road network, so that they belong to the wrong roads."""
    rows = lambda f, k: len(unpack(f.read_bytes())[1][k])
    got = [(f.stem[6:], rows(f, "n") // 2 - rows(OUT / "nav" / f"{f.stem[6:]}.bin", "e_n")) for f in sorted((CITY / "traffic").glob("lanes_*.bin"))]
    return shapely.points((np.array([[int(v) for v in k.split("_")] for k, _ in got]) + .5) * TILE_M), np.abs([d for _, d in got])


def afloat():
    """Metres of each route and lane where half the width of the boat does not fit in clear water, or that run through a building."""
    w, grid = json.loads((OUT / "waters.json").read_text()), published()
    area = {r["id"]: r["area"] for r in w["routes"]}
    todo = [(r, np.reshape(r["line"], (-1, 2)) / 2) for r in w["routes"]] + [(r, np.reshape(r["line"], (-1, 2)) / 10) for r in w["lanes"]]
    line = np.array([shapely.segmentize(shapely.LineString(xy), 2) for _, xy in todo], object)
    half = [1.9 if r["boat"] == "bumboat" else 2.8 for r, _ in todo]
    # Clearance between the nodes of the grid, as the boats read it. The nearest node alone can be on the bank
    bad = [2.0 * (grid[area[r["id"]]].at(shapely.get_coordinates(g)) < b).sum() for (r, _), g, b in zip(todo, line, half)]
    return line, np.array(bad) + metres_in(line, walls())


def floating():
    """Building parts that start in the air with nothing under them. Square metres."""
    b, _ = base()
    up = np.flatnonzero((b["base"] > .5) & (b["style"] != CANOPY) & (b["cat"] != SHELTER))
    i, j = STRtree(b["geom"]).query(b["geom"][up], predicate="intersects")
    ok = (b["base"][j] < b["base"][up[i]] - .2) & (b["top"][j] > b["base"][up[i]] - .6)
    held = np.zeros(len(up))
    np.maximum.at(held, i[ok], shapely.area(shapely.intersection(b["geom"][up[i[ok]]], b["geom"][j[ok]])))
    size = shapely.area(b["geom"][up])
    return b["geom"][up], np.where(held < .02 * size, size, 0)


def doubled():
    """Two different buildings that share ground without one lying inside the other: often an old outline and its successor. Square metres."""
    b, _ = base()
    size = shapely.area(b["geom"])
    i, j = STRtree(b["geom"]).query(b["geom"], predicate="intersects")
    pick = (i < j) & (b["id"][i] != b["id"][j]) & (np.minimum(b["top"][i], b["top"][j]) - np.maximum(b["base"][i], b["base"][j]) > 2)
    i, j = i[pick], j[pick]
    both, small = shapely.intersection(b["geom"][i], b["geom"][j]), np.minimum(size[i], size[j])
    area = shapely.area(both)
    return both, np.where((area > .1 * small) & (area < .95 * small), area, 0)


def blocking():
    """Buildings that stand in the middle four fifths of a public road at street level. Square metres."""
    line, flags, cls, level, half = network()
    use = ((flags & CAR) > 0) & ((flags & BRIDGE) == 0) & (cls <= 5) & (level == 0) & ~buried()
    b, _ = base()
    wall = opened(b["geom"][b["base"] < 4])
    way = shapely.buffer(line[use], half[use] * .8, cap_style="flat")
    i, j = STRtree(way).query(wall, predicate="intersects")
    out = np.zeros(len(wall))
    np.maximum.at(out, i, shapely.area(shapely.intersection(wall[i], way[j])))
    return wall, out


@cache
def tubes():
    """The tunnels as drawn."""
    s = unpack((CITY / "tunnels" / "roads.bin").read_bytes())[1]
    return STRtree(shapely.buffer(lines(s["l_xy"].reshape(-1, 2) / 10, s["l_n"].astype(int))[s["l_cover"] > 0], 1.5, quad_segs=2))


def below(line, flags):
    """Which of these roads run in a tunnel, or on the ramp to one, for most of their length."""
    at = shapely.line_interpolate_point(np.repeat(line, 5), np.tile([.1, .3, .5, .7, .9], len(line)), normalized=True)
    under = np.zeros(len(at), bool)
    under[tubes().query(at, predicate="intersects")[0]] = True
    return (under.reshape(-1, 5).sum(1) > 2) & ((flags & CAR) > 0) & ((flags & BRIDGE) == 0)


@cache
def buried():
    line, flags, *_ = network()
    return below(line, flags)


def roads(car):
    line, flags, *_ = network()
    return line[(((flags & CAR) > 0) == car) & ~buried()]


def ridden():
    """Paths without cars that are open to riders. footing.py closes those that nobody can get through."""
    line, flags, *_ = network()
    return line[((flags & 3) == 2) & ~buried()]


def streets():
    """Public roads at street level."""
    line, flags, cls, level, _ = network()
    return line[((flags & CAR) > 0) & ((flags & BRIDGE) == 0) & (cls <= 5) & (level == 0) & ~buried()]


@cache
def riding():
    """The line that a bicycle keeps to on public roads at street level, 1 m inside the edge: a point about every 5 m. As `NetworkCourse` in src/travel/network.ts does."""
    out = []
    for at, s in files(OUT / "nav"):
        n = s["e_n"].astype(int)
        xy, room = s["e_xy"].reshape(-1, 2) / 10 + at, s["e_room"] / 10
        edge = np.repeat(np.arange(len(n)), n)
        i = np.flatnonzero(edge[1:] == edge[:-1])
        flags, way = s["e_flags"].astype(int)[edge[i]], xy[i + 1] - xy[i]
        long = np.hypot(*way.T)
        use = ((flags & BIKE) > 0) & ((flags & BRIDGE) == 0) & (s["e_level"][edge[i]] == 5) & (s["e_cls"][edge[i]] <= 5) & (long > .5)
        i, flags, way, long = i[use], flags[use], way[use], long[use]
        left = np.column_stack([-way[:, 1], way[:, 0]]) / long[:, None]
        many = np.ceil(long / 5).astype(int)
        own = np.repeat(np.arange(len(i)), many)
        step = np.arange(len(own)) - np.repeat(np.cumsum(many) - many, many)
        for bit, side in ((FWD, 1), (BACK, -1)):
            on = (flags[own] & bit) > 0
            k, t = own[on], (step[on] + .5) / many[own[on]]
            half = room[i[k]] + (room[i[k] + 1] - room[i[k]]) * t
            out.append(xy[i[k]] + way[k] * t[:, None] + left[k] * (side * np.maximum(half - 1, 0))[:, None])
    return shapely.points(np.concatenate(out))


def uncovered(point, polys):
    out = np.ones(len(point), bool)
    out[STRtree(polys).query(point, predicate="intersects")[0]] = False
    return point[out], np.ones(out.sum())


def ground_paths():
    line, flags, *_ = network()
    return line[((flags & BRIDGE) == 0) & ~buried()]


def trips():
    from footing import trips
    return trips()


def adrift():
    from footing import adrift        # it builds on this file
    return adrift()


# name: (what it finds, how bad an item has to be to count, function)
CHECKS = {
    "roads-walls": ("roads for cars that run through a building, over .5 m", .5, lambda: (roads(True), metres_in(roads(True), walls(), -SLACK))),
    "roads-asphalt": ("public roads that leave the asphalt, over 3 m", 3, lambda: (streets(), metres_off(streets(), carried()))),
    "roads-blocked": ("buildings that stand in a public road, over 3 m²", 3, blocking),
    "paths-walls": ("paths for riders that run through a building, over .5 m", .5, lambda: (ridden(), metres_in(ridden(), walls(), -SLACK))),
    "paths-water": ("roads and paths over open water without a bridge or deck, over 10 m", 10, lambda: (ground_paths(), metres_wet(ground_paths()))),
    "riders-water": ("roads and paths where a rider or driver could get over water, off a deck, or into the stairs or piers of a footbridge, over 3 m", 3, adrift),
    "trips-deck": ("stretches of the preset trips over water or beside the deck of a bridge, over 3 m", 3, trips),
    "riders-road": ("points, one every 5 m, where a bicycle at the edge of the road is off the asphalt", 0, lambda: uncovered(riding(), np.concatenate([asphalt(), openings()]))),
    "traffic-stale": ("tiles where traffic.py has not run since the road network changed", 0, stale),
    "traffic-walls": ("lanes where a car would scrape a building, over .5 m", .5, lambda: (lanes(), metres_in(lanes(), walls(), CAR_HALF - SLACK))),
    "traffic-road": ("lanes that leave the asphalt, over 3 m", 3, lambda: (lanes(), metres_off(lanes(), carried()))),
    "paint-road": ("lane markings that lie off the road, over 1 m", 1, lambda: (drawn("m"), metres_off(drawn("m"), shapely.buffer(asphalt(), .7, quad_segs=2)))),
    "kerbs-walls": ("kerbs that run through a building, over 1 m", 1, lambda: (drawn("k"), metres_in(drawn("k"), walls(), -.3))),
    "buses-walls": ("bus routes where a bus would scrape a building, over .5 m", .5, lambda: (buses(), metres_in(buses(), walls(), BUS_HALF - SLACK))),
    "buses-road": ("bus routes that leave the asphalt, over 3 m", 3, lambda: (buses(), metres_off(buses(), carried()))),
    "stops": ("bus shelters that stand on a road or in a building, over .1 m²", .1, lambda: (stops(), np.maximum(overlap(stops(), asphalt()), overlap(stops(), walls())))),
    "stops-red": ("bus shelters that stand on a red cycling path, over 1 m²", 1, lambda: (stops(), overlap(stops(), red()))),
    "red-water": ("red cycling paths on open water, over .5 m²", .5, lambda: (flooded(), shapely.area(flooded()))),
    "people-walls": ("footpaths that run through a building, over .5 m", .5, lambda: (footpaths()[0], metres_in(footpaths()[0], opened_decks(walls()), -SLACK))),
    "people-water": ("footpaths over open water without a deck, over 3 m", 3, lambda: (footpaths()[0], metres_wet(footpaths()[0]))),
    "people-road": ("pavements that run along the asphalt, over 3 m", 3, lambda: (footpaths()[0], metres_in(footpaths()[0], asphalt(), -SLACK) * (footpaths()[1] == 0))),
    "boats": ("boat routes and lanes without room for the hull", 0, afloat),
    "lots-walls": ("parking lots in use that reach into a building, over 1 m²", 1, lambda: (lots(), overlap(lots(), walls()))),
    "lots-lots": ("parking lots in use that overlap another one, over 1 m²", 1, lambda: (lots(), overlap(lots()))),
    "lots-lanes": ("parking lots in use that a driven lane runs through, over .5 m", .5, lambda: (lots(), in_lane(lots()))),
    "floating": ("building parts in the air with nothing under them", .5, floating),
    "doubled": ("pairs of buildings that share ground, over 30 m²", 30, doubled),
}


def in_lane(poly):
    i, j = STRtree(lanes()).query(poly, predicate="intersects")
    out = np.zeros(len(poly))
    np.maximum.at(out, i, shapely.length(shapely.intersection(shapely.buffer(poly[i], -SLACK), lanes()[j])))
    return out


def run(name):
    """Places of everything a check finds, worst first: metres east, metres north, how bad."""
    _, least, find = CHECKS[name]
    geom, bad = find()
    pick = np.flatnonzero(bad > least)
    pick = pick[np.argsort(-bad[pick], kind="stable")]
    g = geom[pick]
    line = shapely.get_dimensions(g) == 1
    at = np.where(line, shapely.line_interpolate_point(np.where(line, g, None), .5, normalized=True), shapely.point_on_surface(g))
    return np.column_stack([shapely.get_coordinates(at), bad[pick]]) if len(pick) else np.empty((0, 3))


if __name__ == "__main__":
    if len(sys.argv) > 1:
        for x, y, bad in run(sys.argv[1])[:int((sys.argv + ["20"])[2])]:
            print(f"{x:9.1f} {y:9.1f} {bad:8.1f}   #{x:.0f},{y:.0f},150")
    else:
        for name, (text, *_) in CHECKS.items():
            print(f"{name:14} {len(run(name)):6}  {text}", flush=True)
