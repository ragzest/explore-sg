"""Where traffic drives: the lanes of every road in public/data/nav, and the stop lines at its traffic lights.
Usage, after pipeline/nav.py: python pipeline/city/traffic.py

Lanes are measured between LTA's lane markings and kerbs. Roads without markings get lanes of a usual width.
The items are the stop lines. Beside them, lanes_x_y.bin has one row per edge of the nav tile of the same name.
"""
import json
import multiprocessing

import numpy as np
import shapely
from shapely.strtree import STRtree

from common import data_gov, open_data, publish
from config import OUT, OVERTURE_RELEASE, TILE_M
from container import unpack
from decks import kerbs, stations
from download import GOV
from lots import LOTS, outlines
from roads import geojson
from roadside import signals

CAR, FWD, BACK = 1, 4, 8
DIVIDERS = set("BCFMHDEIGKLO") | {"B1", "B2", "A1", "D1", "C1", "P"}     # lines that run along a lane
MIDDLE = {"F", "D", "E", "H", "D1", "K"}                                # lines that part the two directions
REACH = 16
RANK = {"J": 0, "M": 1, "F": 1, "A4": 2}
USED = {"lta_lane.geojson": "LTA Lane Marking", "lta_kerb.geojson": "LTA Road Kerb Line", "lta_signal.geojson": "LTA Traffic Signal Aspect"}
# Where two roads meet according to OpenStreetMap
JUNCTIONS = [("Orchard Road and Scotts Road", 1.30508, 103.83177),
             ("Woodlands Avenue 2 and Avenue 5", 1.43801, 103.78677),
             ("Bedok North Avenue 1 and New Upper Changi Road", 1.32362, 103.92729),
             ("Tampines Avenue 4 and Avenue 5", 1.35174, 103.94147),
             ("Victoria Street and Bras Basah Road", 1.29598, 103.85196)]


def across(xy, tree, kinds):
    """For each station the (offset, is a middle line) of every line that crosses the road there; left is positive."""
    t = np.gradient(xy, axis=0)
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    n = np.column_stack([-t[:, 1], t[:, 0]])
    rays = shapely.linestrings(np.stack([xy - n * REACH, xy + n * REACH], axis=1))
    out = [[] for _ in xy]
    q, hit = tree.query(rays, predicate="intersects")
    pt, at = shapely.get_coordinates(shapely.intersection(rays[q], tree.geometries[hit]), return_index=True)
    off = ((pt - xy[q[at]]) * n[q[at]]).sum(1)
    for i, o, k in zip(q[at], off, kinds[hit[at]]):
        out[i].append((o, k))
    return out


def lanes(xy, half, oneway):
    """Offsets of the lanes that run with the line and against it, left of the line positive."""
    seen, room = {}, []
    for row in across(xy, lanes.tree, lanes.kinds):
        kerb = [o for o, k in row if k >= 2]
        lo = max([o for o in kerb if o < -1], default=-half - 1)
        hi = min([o for o in kerb if o > 1], default=half + 1)
        marks = sorted({round(o, 1) for o, k in row if lo < o < hi and k < 2} | {lo, hi})
        room.append((lo, hi, any(k == 3 for _, k in row)))
        # Close pairs are one double line, or a line beside a kerb
        edges = [marks[0]]
        for m in marks[1:]:
            if m - edges[-1] > 1.6:
                edges.append(m)
            elif m == marks[-1]:
                edges[-1] = m
        split = min([o for o, k in row if k == 1 and abs(o) < 3.5], key=abs, default=0)
        got = [((a + b) / 2, b - a) for a, b in zip(edges, edges[1:]) if 2.3 <= b - a <= 5.6]
        if not got:
            continue
        ahead = tuple(m for m, _ in got if oneway or m > split)
        back = () if oneway else tuple(m for m, _ in got if m <= split)
        if ahead and (oneway or back):
            seen.setdefault((len(ahead), len(back)), []).append(ahead + back)
    if not seen:
        lined = [(lo, hi) for lo, hi, lots in room if lots]
        if len(lined) > .3 * len(room):
            # Unmarked, with parking along it: what is left between the lots and the far kerb
            lo, hi = np.median(lined, axis=0)
            if oneway:
                n = max(1, round((hi - lo) / 3.6))
                return [hi - (i + .5) * (hi - lo) / n for i in range(n)], [], False
            return [lo + .74 * (hi - lo)], [lo + .26 * (hi - lo)], False
        if oneway:
            n = max(1, round(2 * half / 3.4))
            return [half - (i + 0.5) * 2 * half / n for i in range(n)], [], False
        n = max(1, round(half / 3.4))
        side = [half - (i + 0.5) * half / n for i in range(n)]
        return side, [-s for s in side], False
    (n, _), rows = max(seen.items(), key=lambda kv: len(kv[1]))
    mid = np.median(np.array(rows), axis=0)
    return sorted(mid[:n].tolist(), reverse=True), sorted(mid[n:].tolist()), True


def stops(path, line, w):
    """Where traffic halts on a path: (metres along the line, point, direction, light). The best line at each light wins."""
    found = {}
    for j in cut.stops.query(path, predicate="intersects"):
        p = shapely.get_coordinates(shapely.intersection(path, cut.stops.geometries[j]))[0]
        near = cut.lights.query(shapely.Point(p), predicate="dwithin", distance=32)
        if not len(near):
            continue
        s = shapely.line_locate_point(path, shapely.Point(p))
        a, b = (shapely.get_coordinates(shapely.line_interpolate_point(path, v))[0] for v in (max(s - 2, 0), min(s + 2, path.length)))
        way = (b - a) * w / max(np.hypot(*(b - a)), 1e-6)
        c = shapely.get_coordinates(cut.stops.geometries[j])
        if abs((c[-1] - c[0]) @ way) > .6 * np.hypot(*(c[-1] - c[0])):
            continue                                                    # runs along the road
        good = near[(cut.face[near] @ way < -0.75) & ((cut.xy[near] - p) @ way > -4)]
        if not len(good):
            continue
        k = good[np.hypot(*(cut.xy[good] - p).T).argmin()]
        # A real stop line first, then the crossing lines, and of those the one reached first
        rank = (cut.rank[j], s * w)
        for old in [o for o in found if abs(o - s) < 25]:
            if found[old][0] <= rank:
                break
            del found[old]
        else:
            found[s] = (rank, p, way, k)
    return [(float(np.clip(shapely.line_locate_point(line, shapely.Point(p)), 0, line.length)), p, way, k) for _, p, way, k in found.values()]


def cut(key):
    tx, ty = map(int, key.split("_"))
    _, s = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
    centre = np.array([tx + 0.5, ty + 0.5]) * TILE_M
    pts = s["e_xy"].reshape(-1, 2) / 10 + centre
    spots, halts = [], []
    out = {k: [] for k in ("n", "off", "stop_e", "stop_at", "stop_way", "stop_group", "stop_phase")}
    at, known, km = 0, 0.0, 0.0
    for i, n in enumerate(s["e_n"]):
        raw = pts[at:at + n]
        at += int(n)
        flags, cls = int(s["e_flags"][i]), int(s["e_cls"][i])
        line = shapely.LineString(raw)
        if not flags & CAR or line.length < 1:
            out["n"] += [0, 0]
            continue
        oneway = not flags & BACK
        xy = stations(line, 8)
        ahead, back, real = lanes(xy, s["e_half"][i] / 10, oneway)
        if cls <= 5:
            km += line.length
            known += line.length * real
        out["n"] += [len(ahead), len(back)]
        out["off"] += [int(np.clip(round(o * 10), -127, 127)) for o in ahead + back]
        # Lines across the lanes of either direction, where a light faces that traffic
        t = np.gradient(xy, axis=0)
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        for w, side in ((1, ahead), (-1, back)):
            if not side:
                continue
            path = shapely.LineString(xy + np.column_stack([-t[:, 1], t[:, 0]]) * np.mean(side))
            halts += [(i, d, w, p, way, k) for d, p, way, k in stops(path, line, w)]
    # Past the first line of a junction nobody stops again, though the far lights face the same way
    for i, d, w, p, way, k in halts:
        behind = [(p - q) for _, _, _, q, to, o in halts if cut.group[o] == cut.group[k] and to @ way > .8]
        if any(4 < b @ way < 70 and abs(b[0] * way[1] - b[1] * way[0]) < 8 for b in behind):
            continue
        for name, v in (("e", i), ("at", round(d * 10)), ("way", int(w > 0)), ("group", cut.group[k]), ("phase", cut.phase[k])):
            out["stop_" + name].append(int(v))
        spots.append((*p, np.arctan2(*way)))
    kinds = dict(n="u1", off="i1", stop_e="u2", stop_at="u2", stop_way="u1", stop_group="u2", stop_phase="u1")
    out["off"] = [o + 128 for o in out["off"]]
    kinds["off"] = "u1"
    return known, km, spots, {k: (kinds[k], v) for k, v in out.items()}


def main():
    rows, g = geojson("lta_lane")
    code = np.array([r["TYP_CD"] for r in rows])
    g, row = shapely.get_parts(g, return_index=True)
    code = code[row]
    along = np.isin(code, list(DIVIDERS))
    edge = np.concatenate(kerbs())
    # Traffic keeps out of the parking lots along the road, as if they were kerbs
    lots = shapely.get_exterior_ring(outlines()[0])
    lanes.tree = STRtree(np.concatenate([g[along], edge, lots]))
    lanes.kinds = np.r_[np.isin(code[along], list(MIDDLE)).astype(int), np.full(len(edge), 2), np.full(len(lots), 3)]
    # LTA draws stop lines as J, but at many junctions as another solid line, or only the dots of the crossing
    cross = np.isin(code, list(RANK)) & (shapely.length(g) < 30) & (shapely.length(g) > 2)
    cut.stops, cut.rank = STRtree(g[cross]), np.array([RANK[c] for c in code[cross]])
    xy, kind, face, group, phase = signals()
    ground = np.isin(kind, [0, 2])
    cut.xy, cut.face, cut.group, cut.phase = xy[ground], face[ground], group[ground], phase[ground]
    cut.lights = STRtree(shapely.points(cut.xy))
    keys = json.loads((OUT / "nav" / "index.json").read_text())["tiles"]
    with multiprocessing.get_context("fork").Pool(4) as pool:
        known, km, spots, files = zip(*pool.map(cut, keys, chunksize=4))
    print(f"lanes measured on {sum(known) / sum(km):.0%} of {sum(km) / 1000:.0f} km")
    at = np.array([s for part in spots for s in part])
    sources = [open_data(name, "Land Transport Authority", GOV[f], data_gov(GOV[f], f)[1]) for f, name in USED.items()]
    sources.append(open_data("URA Parking Lot", "Urban Redevelopment Authority", LOTS, data_gov(LOTS, "ura_lots.geojson")[1]))
    publish(
        "traffic", "Moving traffic", at[:, :2], heading=at[:, 2] % (2 * np.pi), extra={f"lanes_{k}.bin": f for k, f in zip(keys, files)},
        sources=sources + [dict(name="Overture Maps transportation", publisher="OpenStreetMap contributors, Overture Maps Foundation", url="https://docs.overturemaps.org/attribution/", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])],
        measured="the lanes, the directions, the speed limits that are signed, and where the stop lines and traffic lights are",
        estimated="every vehicle, its colours and where it goes, the mix of vehicles, how busy a road is, when the lights change, and lanes on small roads without markings",
        checks=[dict(name=n, lat=lat, lon=lon, within=60, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in JUNCTIONS])


if __name__ == "__main__":
    main()
