"""MRT and LRT station entrances and exits. Usage, after lines.py and stations.py: python pipeline/city/exits.py

Method, sources and gaps: docs/city/exits.md.
"""
import collections
import json
import re

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.strtree import STRtree

from common import DEST, data_gov, open_data, publish, scene
from config import OUT, OVERTURE_RELEASE, RAW, TILE_M
from container import unpack
from mapped import drawn
from space import Space
from roads import pieces, project

DATASET = "d_b39d3a0871985372d7e1637193335da5"
# Where OpenStreetMap puts the stations, which LTA's file knows nothing about
STATIONS = [("Bishan", 1.35099, 103.84825),
            ("Raffles Place", 1.28354, 103.85146),
            ("Changi Airport", 1.35756, 103.98848),
            ("Woodlands", 1.43594, 103.78789),
            ("Jurong East", 1.33311, 103.74229)]
LARGEST = 1500          # square metres. A larger outline is a building with a station in it
BOX = 8000              # and one this large at Dhoby Ghaut is the station below the ground
SHELTERS = [(4.4, 9.5), (4, 7)]     # width and depth, where no outline is mapped

STEPS = [np.array([np.sin(a), np.cos(a)]) * r for r in (0, 2, 4, 6) for a in (np.linspace(0, 2 * np.pi, 12, endpoint=False) if r else [0])]


def code_kind(code):
    """Letters are 1 to 26, numbers follow from 27."""
    return ord(code[0]) - 64 if code[:1].isalpha() else min(255, 26 + int(re.match(r"\d*", code)[0] or 0))


def outward(ring, p, road=None):
    """The edge of an outline nearest to p, among those wide enough for a door: middle of the door, unit vector out, half its width.
    `road` tells which points are on asphalt. A side that opens onto it is only used when all others do as well."""
    a, b = ring, np.roll(ring, -1, axis=0)
    t, long = b - a, np.hypot(*(b - a).T)
    s = np.clip(((p - a) * t).sum(1) / np.maximum(long, 1e-6) ** 2, 0, 1)
    d = np.hypot(*(a + t * s[:, None] - p).T) + np.where(long < 2.6, 1e3, 0)
    def door(i):
        half = min(long[i] / 2, 2.6)
        at = a[i] + t[i] / long[i] * np.clip(s[i] * long[i], half, long[i] - half)
        return at, np.array([t[i][1], -t[i][0]]) / long[i], half      # rings run anticlockwise, so out is to the right
    doors = [door(i) for i in d.argsort() if d[i] < 1e3]
    return next((v for v in doors if road is not None and not road([v[0], v[0] + v[1]]).any()), doors[0] if doors else door(d.argmin()))


def ring_of(shape):
    """The outer line of a shape, anticlockwise and without tiny steps."""
    shape = max(shapely.get_parts(shape), key=lambda g: g.area)
    return np.array(shapely.geometry.polygon.orient(shapely.Polygon(shape.exterior).simplify(.5)).exterior.coords)[:-1, :2]


def main():
    path, date = data_gov(DATASET, "mrt_exits.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["geometry"]]
    xy = scene(*np.array([f["geometry"]["coordinates"][:2] for f in rows]).T)
    code = [re.sub(r"(?i)^exit\s*", "", f["properties"]["EXIT_CODE"]).strip().upper() for f in rows]
    places = [s for s in json.loads((OUT / "stations.json").read_text()) if s["open"]]
    plain = lambda s: re.sub(r"[^A-Z0-9]", "", s.upper())
    by = {plain(s["name"]): i for i, s in enumerate(places)} | {c: i for i, s in enumerate(places) for c in s["codes"]}
    spot = np.array([(s["x"], s["y"]) for s in places])

    def station(f, p):
        name = f["properties"]["STATION_NA"].upper().rsplit(" ", 2)[0]
        for key in (plain(name), *re.findall(r"\b[A-Z]{2}\d+\b", name)):
            if key in by:
                return by[key]
        return int(np.hypot(*(spot - p).T).argmin())
    which = [station(f, p) for f, p in zip(rows, xy)]

    # Stations on viaducts have halls of their own, in the part `stations`
    r = unpack((DEST / "stations" / "stations.bin").read_bytes())[1]
    axis, cut = r["a_xy"].reshape(-1, 2) / 10, np.r_[0, np.cumsum(r["a_n"].astype(int))]
    above = STRtree([shapely.LineString(axis[a:b]) for a, b in zip(cut[:-1], cut[1:])])
    gone = json.loads((DEST / "stations" / "manifest.json").read_text()).get("replaces", [])

    t = pq.read_table(RAW / "building.parquet", columns=["class", "geometry"])
    shapes = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    cls = np.array([str(c) for c in t["class"].to_pylist()])
    tree = STRtree(shapes)
    cleared = set(tree.query(shapely.points(np.reshape(gone, (-1, 2))), predicate="within")[1].tolist()) if gone else set()
    drive = [p for p in pieces() if p["cls"] <= 5 and not p["tunnel"]]
    paved = np.array([p["geom"].buffer(p["width"] / 2 + .5) for p in drive], object)
    roads, middle = STRtree(paved), STRtree([p["geom"] for p in drive])

    space = Space()

    def asphalt(g):
        """Whether a shape overlaps the asphalt that the app draws."""
        t = np.floor(np.array(g.centroid.coords[0]) / TILE_M).astype(int)
        return any(o.intersection(g).area > .3 for o in space._streets(tuple(t.tolist())))

    free = lambda g: not any(k not in cleared for k in tree.query(g, predicate="intersects").tolist())
    rings, owner, taken, replaces, signs, tally = [], {}, [], [], [], collections.Counter()
    for i, p in enumerate(xy):
        point = shapely.Point(p)
        inside = [k for k in tree.query(point, predicate="within").tolist() if k not in cleared]
        for k in [k for k in inside if cls[k] == "train_station" and shapes[k].area > BOX]:
            replaces.append(k)
            cleared.add(k)
        inside = [k for k in inside if k not in cleared]
        elevated = len(above.query(point, predicate="dwithin", distance=130)) > 0
        own = [k for k in inside if (cls[k] == "train_station" and shapes[k].area < LARGEST) or (cls[k] in ("None", "roof", "transportation") and shapes[k].area < 400)]
        if not inside and not elevated:
            own = [k for k in tree.query(point, predicate="dwithin", distance=6).tolist() if k not in cleared and cls[k] in ("train_station", "None", "roof") and 12 < shapes[k].area < 400]
        if own and not elevated:
            k = min(own, key=lambda k: shapes[k].area)
            if k not in owner:
                owner[k] = len(rings)
                rings.append(ring_of(shapes[k]))
                replaces.append(k)
            at, out, half = outward(rings[owner[k]], p, space.road)
            signs.append((at, out, owner[k], half))
            tally["on a mapped outline"] += 1
            continue
        if inside:
            # In a mall or an office: the sign goes to the nearest side that opens to the air
            edge = shapely.LineString(shapes[inside[0]].exterior if shapes[inside[0]].geom_type == "Polygon" else max(shapes[inside[0]].geoms, key=lambda g: g.area).exterior)
            s = np.arange(0, edge.length, 2.)
            q, e = (shapely.get_coordinates(shapely.line_interpolate_point(edge, s + d)) for d in (0, .3))
            n = np.column_stack([(e - q)[:, 1], -(e - q)[:, 0]]) / np.maximum(np.hypot(*(e - q).T), 1e-6)[:, None]
            n *= np.where(shapely.contains_xy(shapes[inside[0]], *(q + n * .5).T), -1, 1)[:, None]
            off, spots = np.hypot(*(q - p).T), q + n * 1.4
            j = next((j for j in off.argsort() if off[j] < 60 and free(shapely.Point(spots[j])) and not len(roads.query(shapely.Point(spots[j]), predicate="within"))), None)
            signs.append((p, np.array([0., 1.]), -1, 0) if j is None else (q[j] + n[j] * 1.2, n[j], -1, 0))
            tally["sign left inside a building" if j is None else "sign at the side of a building"] += 1
            continue
        road = drive[int(middle.query_nearest(point)[0])]["geom"]
        s = road.project(point)
        a, b = (np.array(road.interpolate(v).coords[0]) for v in (max(0, s - 2), s + 2))
        along = (b - a) / max(np.hypot(*(b - a)), 1e-6)
        near = np.array(road.interpolate(s).coords[0]) - p
        near = near / max(np.hypot(*near), 1e-6)
        done = False
        if not elevated:
            # Shelters stand beside the road and open along it, or towards it. A step aside of up to 6 m may make room
            for wide, deep, step in ((w, d, g) for w, d in SHELTERS for g in STEPS):
                at = p + step
                for out in (along, -along, near, -near):
                    side = np.array([-out[1], out[0]])
                    ring = np.array([at + side * wide / 2, at - out * deep + side * wide / 2, at - out * deep - side * wide / 2, at - side * wide / 2])
                    g = shapely.Polygon(ring)
                    if free(g.buffer(.4)) and not len(roads.query(g, predicate="intersects")) and not asphalt(g) and not any(g.distance(o) < 1 for o in taken):
                        taken.append(g)
                        rings.append(np.array(shapely.geometry.polygon.orient(g).exterior.coords)[:-1])
                        door, out, half = outward(rings[-1], at + out * .1)
                        signs.append((door, out, len(rings) - 1, half))
                        done = True
                        break
                if done:
                    break
        if done:
            tally["shelter of a standard size"] += 1
        else:
            signs.append((p, near, -1, 0))
            tally["sign at a station on a viaduct" if elevated else "sign, no room for a shelter"] += 1

    replaced = [q.coords[0] for q in (shapes[k].representative_point() for k in dict.fromkeys(replaces)) if drawn(q)]     # a few outlines were left out of the base map
    # Signs on their own that still stand inside a building, as the app draws it, or where vehicles drive go to the nearest free place
    others = [json.loads(p.read_text()).get("replaces", []) for p in DEST.glob("*/manifest.json") if p.parent.name != "exits"]
    space.gone = shapely.points(np.vstack([np.reshape(replaced, (-1, 2)), *(np.reshape(v, (-1, 2)) for v in others)]))
    moved = []
    turn = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    ways = np.column_stack([np.sin(turn), np.cos(turn)])
    lanes = STRtree(np.array([p["geom"].buffer(p["width"] / 2) for p in drive if not p["bridge"]], object))
    driven = lambda q: np.isin(np.arange(len(q)), lanes.query(shapely.points(q), predicate="intersects")[0])
    start = np.array([s[0] for s in signs])
    indoors, on_road = space.built(start, .2), driven(start) | space.road(start)
    for i in np.flatnonzero(indoors | on_road):
        if signs[i][2] >= 0:
            continue
        for far in np.arange(.5, 60, .5):
            q = signs[i][0] + ways * far
            ok = np.flatnonzero(~space.built(q, .6) & ~space.road(q, .3) & ~driven(q))
            if len(ok):
                signs[i] = (q[ok[0]], ways[ok[0]], -1, 0)
                tally["of these, moved out of a building" if indoors[i] else "of these, moved off a road"] += 1
                moved.append(far)
                break
    at, out = np.array([s[0] for s in signs]), np.array([s[1] for s in signs])
    ref = np.array([s[2] for s in signs])
    first = {}
    for i, k in enumerate(ref):
        first.setdefault(k, i)
    codes = sorted(set(code))
    text = json.dumps(dict(stations=[[s["name"], [c for c in s["codes"] if c[:2] not in ("CR", "CP", "JS", "JE", "JW")]] for s in places], codes=codes), separators=(",", ":"), ensure_ascii=False)
    publish(
        "exits", "MRT entrances and exits", at, heading=np.arctan2(out[:, 0], out[:, 1]) % (2 * np.pi), kind=[code_kind(c) for c in code],
        # The first exit of an entrance building draws it. 65535: a sign on its own
        items={"p_ring": ("u2", [k if k >= 0 and first[k] == i else 65535 for i, k in enumerate(ref)]), "p_station": ("u1", which),
               "p_code": ("u1", [codes.index(c) for c in code]), "p_own": ("u1", (ref >= 0).astype(int))},
        extra={"entrances.bin": {
            "e_n": ("u1", [len(g) for g in rings]), "e_xy": ("i4", np.rint(np.concatenate(rings) * 100).ravel()),
            "o_ring": ("u2", ref[ref >= 0]), "o_xy": ("i4", np.rint(at[ref >= 0] * 100).ravel()), "o_out": ("i2", np.rint(out[ref >= 0] * 1e4).ravel()),
            "o_half": ("u1", np.rint(np.array([s[3] for s in signs])[ref >= 0] * 10)), "text": ("u1", np.frombuffer(text.encode(), "u1"))}},
        replaces=replaced,
        sources=[open_data("LTA MRT Station Exit", "Land Transport Authority", DATASET, date),
                 dict(name=f"Overture Maps {OVERTURE_RELEASE}: outlines of station entrances from OpenStreetMap", publisher="Overture Maps Foundation and OpenStreetMap contributors",
                      url="https://docs.overturemaps.org/guides/", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10], credit="© OpenStreetMap contributors")],
        measured="where each exit is, its letter or number, its station, and the outline of most entrance buildings",
        estimated="the look of entrances and signs, the side they open to, and the size of shelters without a mapped outline",
        checks=[dict(name=n, lat=lat, lon=lon, within=200, url="https://www.openstreetmap.org/#map=17/%s/%s" % (lat, lon)) for n, lat, lon in STATIONS])
    print(dict(tally), "moved", max(moved), "m at most,", len(rings), "entrances,", max(len(g) for g in rings), "corners at most")


if __name__ == "__main__":
    main()
