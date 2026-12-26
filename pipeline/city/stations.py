"""MRT and LRT stations on viaducts: platforms, roofs, ticket halls and link bridges. Usage, after rail.py: python pipeline/city/stations.py

Stations below ground show only their entrances, which are the part `exits`. Method, sources and gaps: docs/city/stations.md.
"""
import collections
import json

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.strtree import STRtree

from common import DEST, data_gov, open_data, publish, scene
from config import OVERTURE_RELEASE, RAW
from container import unpack
from exits import DATASET as EXITS
from rail import CHECKS, SERVICES, Net, codes, middles, platforms, tangents, tracks
from roads import pieces, project

STEP = 8
HALF = {"subway": 69, "monorail": 18}       # half the length of a platform
EDGE = 1.62                                 # from the middle of the track to the platform edge
DEEP = {"subway": 4.2, "monorail": 3.2}     # platform beside the track, when it is not between two
# Roofs, by what is on record about each station. See docs/city/stations.md
PITCHED, DOMES, VAULT, MALAY, CHINESE, FRAME, EXPO, WAVES, FLAT, TILED, GABLE, CONCRETE = range(12)
ROOFS = {**{f"EW{i}": DOMES for i in (1, 2, 3, 4, 5, 6, 8, 9, 10)}, "EW7": MALAY, "EW25": CHINESE, "EW26": CHINESE, "JE5": FRAME, "NS1": FRAME,
         "CG1": EXPO, "NS12": WAVES, "NS15": FLAT, "NS16": FLAT, **{f"EW{i}": CONCRETE for i in (18, 19, 20, 21, 23)}, **{c: TILED for c in ("NS2", "NS3", "NS4", "NS13", "NS14", "EW27", "BP1")}, "NS9": VAULT, "NS7": GABLE, "NS8": GABLE, "NS10": GABLE, "NS11": GABLE,
         **{f"EW{i}": VAULT for i in range(28, 34)}}
HIGH = 5.0                                  # underside of a hall that hangs above a road


def read(name):
    return unpack((DEST / "rail" / name).read_bytes())[1]


def calls(at):
    """Every place where a service stops above ground: station, kind of track, and the track around it."""
    r, i, j, out = read("routes.bin"), 0, 0, collections.defaultdict(list)
    xy, lift, order = r["s_xy"].reshape(-1, 2) / 10, r["s_lift"] / 100, [w for s in SERVICES for w in ((s[3], s[3][::-1]) if s[0] != "S" else (s[3],))]
    for n, m, names in zip(r["s_n"].astype(int), r["s_stops"].astype(int), order):
        names = [c for c in names if c in at]
        for c, k in zip(names, r["s_stop"][j:j + m].astype(int)):
            if lift[i + k] > 2.5:
                kind = "subway" if c[:2] in ("NS", "EW", "CG") else "monorail"
                a, b = max(i, i + k - 14), min(i + n, i + k + 15)
                p, d = xy[a:b], lift[a:b]
                p, d = (p, d) if k + i - a <= b - i - k else (p[::-1], d[::-1])
                out[at[c][0], kind].append((c, xy[i + k], p, d))
        i, j = i + n, j + m
    return out


def along(path, lift, p, half):
    """Points every few metres from one platform end to the other, straight on where the track ends at the station."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]
    mid = s[np.hypot(*(path - p).T).argmin()]
    q = mid + np.linspace(-half, half, int(round(2 * half / STEP)) + 1)
    out = np.column_stack([np.interp(q, s, path[:, 0]), np.interp(q, s, path[:, 1])])
    for end, far in ((0, q < 0), (-1, q > s[-1])):
        if far.any():
            t = path[1] - path[0] if end == 0 else path[-1] - path[-2]
            out[far] = path[end] + t / np.hypot(*t) * (q[far] - (0 if end == 0 else s[-1]))[:, None]
    return out, np.interp(q, s, lift)


def across(axis, tree, lines, reach=34):
    """Offsets, left positive, at which each line crosses the section through each point of the axis."""
    t = tangents(axis)
    n = np.column_stack([-t[:, 1], t[:, 0]])
    rays = shapely.linestrings(np.stack([axis - n * reach, axis + n * reach], axis=1))
    out = [[] for _ in axis]
    for i, k in zip(*tree.query(rays, predicate="intersects")):
        for q in shapely.get_coordinates(shapely.intersection(rays[i], lines[k])):
            out[i].append(((q - axis[i]) @ n[i], k))
    return out, n


def follow(start, sections):
    """One track from section to section, beginning in the middle and never jumping to another."""
    m, out = len(sections) // 2, np.zeros(len(sections))
    out[m] = start
    for step in (range(m + 1, len(sections)), range(m - 1, -1, -1)):
        last = start
        for i in step:
            near = [o for o, _ in sections[i] if abs(o - last) < 2.2]
            last = min(near, key=lambda o: abs(o - last)) if near else last
            out[i] = last
    return out


def main():
    net = Net(tracks())
    plats = platforms()
    at = middles(net, codes(), plats)
    k = read("track.bin")
    kxy, cut = k["k_xy"].reshape(-1, 2) / 10, np.r_[0, np.cumsum(k["k_n"].astype(int))]
    lines = shapely.linestrings
    rails = np.array([lines(kxy[a:b]) for a, b in zip(cut[:-1], cut[1:])], object)
    height = lambda o, q: float(k["k_lift"][cut[q]:cut[q + 1]][np.hypot(*(kxy[cut[q]:cut[q + 1]] - o).T).argmin()]) / 100
    rtree, ptree = STRtree(rails), STRtree(plats)
    low = [p for p in pieces() if p["cls"] <= 5 and not p["tunnel"] and not p["bridge"] and p["level"] <= 0]
    roads = STRtree([p["geom"].buffer(p["width"] / 2) for p in low])

    t = pq.read_table(RAW / "building.parquet", columns=["class", "geometry"])
    shapes = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    is_station = np.array([c == "train_station" for c in t["class"].to_pylist()])
    built, btree = shapes[is_station], STRtree(shapes[is_station])
    other, otree = shapes[~is_station], STRtree(shapes[~is_station])
    path, date = data_gov(EXITS, "mrt_exits.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["geometry"]]
    doors = scene(*np.array([f["geometry"]["coordinates"][:2] for f in rows]).T)
    owner = [f["properties"]["STATION_NA"].rsplit(" ", 2)[0] for f in rows]

    s, text, items, replaces = collections.defaultdict(list), [], [], []
    for (name, kind), group in calls(at).items():
        half, everyone = HALF[kind], [g[1] for g in group]
        while group:
            # Tracks side by side make one station. The other half of an interchange makes another
            c, p, path_, lift_ = group[0]
            axis, lift = along(path_, lift_, p, half)
            sec, n = across(axis, rtree, rails)
            m = len(axis) // 2
            # Only what runs level with this track: others pass above or below
            sections = [[(o, q) for o, q in v if abs(height(axis[i] + n[i] * o, q) - lift[i]) < 2.5] for i, v in enumerate(sec)]
            line = lines(axis)
            mine = [g for g in group if line.distance(shapely.Point(g[1])) < 40 and abs(tangents(g[2])[len(g[2]) // 2] @ tangents(axis)[m]) > .93]
            group = [g for g in group if not any(g is q for q in mine)]
            def offset(q):
                i = np.hypot(*(axis - q).T).argmin()
                return float((q - axis[i]) @ n[i])
            stop = sorted({round(offset(g[1]), 1) for g in mine})
            # Tracks of the other half of an interchange, which may lie at another height
            theirs = [offset(q) for q in everyone if not any(q is g[1] for g in mine)]
            stop = [o for i, o in enumerate(stop) if i == 0 or o - stop[i - 1] > 1.5]
            others = sorted(o for o, _ in sections[m] if all(abs(o - v) > 2.2 for v in [*stop, *theirs]))
            every = sorted([*stop, *others])
            run = {o: follow(o, sections) for o in every}
            mapped = [offset(np.array(plats[i].centroid.coords[0])) for i in ptree.query(line, predicate="dwithin", distance=30)
                      if abs((np.array(plats[i].centroid.coords[0]) - axis[m]) @ tangents(axis)[m]) < half * .6]
            deep, found = DEEP[kind], []
            for a, b in zip(every, every[1:]):
                if b - a > 5.4 and b - a < 26 and (any(a < v < b for v in mapped) or (a in stop and b in stop)):
                    if b - a > 15.5 and kind == "monorail":     # too wide for one: a platform beside each track
                        found += [(run[a] + EDGE, run[a] + EDGE + deep, 1), (run[b] - EDGE - deep, run[b] - EDGE, 2)]
                    else:
                        found.append((run[a] + EDGE, run[b] - EDGE, (a in stop or a in others) * 1 + 2))
            served = lambda o: any((abs(lo[m] - o) < 2 and f & 1) or (abs(hi[m] - o) < 2 and f & 2) for lo, hi, f in found)
            for o in stop:
                if not served(o):
                    # The outer side, unless another track is there
                    left = min((v - o for v in every if v > o), default=99)
                    right = min((o - v for v in every if v < o), default=99)
                    found.append((run[o] + EDGE, run[o] + EDGE + deep, 1) if left > right else (run[o] - EDGE - deep, run[o] - EDGE, 2))
            beside = 2.95 if kind == "subway" else 2.35      # the edge of the viaduct, where a track is outermost
            lo = np.min([f[0] for f in found] + [run[o] - beside for o in stop], axis=0)
            hi = np.max([f[1] for f in found] + [run[o] + beside for o in stop], axis=0)
            ring = np.vstack([axis + n * hi[:, None], (axis + n * lo[:, None])[::-1]])
            body = shapely.make_valid(shapely.Polygon(ring)).buffer(1)

            # The ticket hall: under the platforms on the ground, or hung above the road where one runs below
            span = np.abs(np.arange(len(axis)) - m) <= (3 if kind == "subway" else 1)
            floor = shapely.Polygon(np.vstack([(axis + n * hi[:, None])[span], (axis + n * lo[:, None])[span][::-1]]))
            tall = float(lift[m])
            hall = 0 if tall < 6.5 else 2 if len(roads.query(floor, predicate="intersects")) else 1
            if hall == 2 and tall < HIGH + 4.2:
                hall = 0

            # Mapped outlines that this model stands in for, and the wings of the building beside the platforms
            ref, wings = len(text), []
            for i in btree.query(body, predicate="intersects"):
                b = built[i]
                share = b.intersection(body).area
                if share > .3 * b.area or share > .5 * body.area:
                    replaces.append(np.array(b.representative_point().coords[0]))
                    rest = b.simplify(.8).difference(body.buffer(1.5)).buffer(-2.5).buffer(2.5)
                    wings += [q for q in shapely.get_parts(rest) if q.area > 300 and q.geom_type == "Polygon"]
            # Some stations are mapped as plain buildings
            for i in otree.query(body, predicate="intersects"):
                if other[i].area > 150 and other[i].intersection(body).area > .6 * other[i].area:
                    replaces.append(np.array(other[i].representative_point().coords[0]))
            for q in wings:
                xy = np.array(shapely.geometry.polygon.orient(shapely.Polygon(q.exterior)).exterior.coords)[:-1]
                s["w_xy"].append(np.rint(xy * 10).ravel())
                s["w_n"].append([len(xy)])
                s["w_ref"].append([ref])

            # Bridges from a hanging hall to LTA's exits across the road
            key = name.upper()
            if hall == 2:
                for q in doors[[i for i, o in enumerate(owner) if o == key]]:
                    d = q - axis[m]
                    u, v = d @ tangents(axis)[m], d @ n[m]
                    u = float(np.clip(u, -STEP * .7, STEP * .7))
                    side = hi[m] if v > 0 else lo[m]
                    a = axis[m] + tangents(axis)[m] * u + n[m] * side
                    way = lines([a, q])
                    if 5 < way.length < 75 and (v > side) == (v > 0) and not len(otree.query(way, predicate="intersects")):
                        s["b_xy"].append(np.rint(np.r_[a, q] * 10))
                        s["b_ref"].append([ref])

            tags = sorted({g[0] for g in mine} | ({"NS1", "EW24"} if name == "Jurong East" else set()))
            roof = next((ROOFS[g] for g in tags if g in ROOFS), PITCHED if kind == "subway" else VAULT)
            text.append([name, [g for g in tags if g[0] != "S" or g[1].isalpha()]])    # Sentosa's stations carry no codes
            ends = tangents(axis)[m]
            items.append((*axis[m], np.arctan2(*ends) % (2 * np.pi), roof, ref))
            s["a_n"].append([len(axis)])
            s["a_xy"].append(np.rint(axis * 10).ravel())
            s["a_lift"].append(np.rint(lift * 100))
            s["a_lo"].append(np.rint(lo * 10))
            s["a_hi"].append(np.rint(hi * 10))
            s["a_hall"].append([hall])
            s["a_light"].append([int(kind == "monorail")])
            s["a_plats"].append([len(found)])
            for lo_, hi_, f in found:
                s["f_lo"].append(np.rint(lo_ * 100))
                s["f_hi"].append(np.rint(hi_ * 100))
                s["f_side"].append([f])
            print(f"{name:16} {','.join(tags):12} lift {tall:4.1f}  width {hi[m] - lo[m]:4.1f}  platforms {[round(float(h[m] - l[m]), 1) for l, h, _ in found]}  hall {hall}  wings {[round(w.area) for w in wings]}")
    items = np.array(items)
    raw = np.frombuffer(json.dumps(text, separators=(",", ":")).encode(), "u1")
    cat = lambda key: np.concatenate(s[key]) if s[key] else np.zeros(0)
    types = dict(a_n="u1", a_xy="i4", a_lift="i2", a_lo="i2", a_hi="i2", a_hall="u1", a_light="u1", a_plats="u1", f_lo="i2", f_hi="i2", f_side="u1",
                 w_xy="i4", w_n="u2", w_ref="u1", b_xy="i4", b_ref="u1")
    publish(
        "stations", "Stations on viaducts", items[:, :2], heading=items[:, 2], kind=items[:, 3].astype(int), items={"p_ref": ("u1", items[:, 4])},
        extra={"stations.bin": {**{key: (d, cat(key)) for key, d in types.items()}, "names": ("u1", raw)}},
        replaces=np.unique(np.round(replaces, 1), axis=0), stands="any",
        sources=[dict(name=f"Overture Maps {OVERTURE_RELEASE}: platforms, tracks and station outlines from OpenStreetMap",
                      publisher="Overture Maps Foundation and OpenStreetMap contributors", url="https://docs.overturemaps.org/guides/", licence="ODbL 1.0",
                      date=OVERTURE_RELEASE[:10], credit="© OpenStreetMap contributors"),
                 open_data("LTA MRT Station Exit", "Land Transport Authority", EXITS, date)],
        measured="where the platforms and tracks are, station names and codes, and which exits a link bridge reaches",
        estimated="heights, the shape and colour of roofs, ticket halls and bridges. A few roofs follow published descriptions",
        checks=CHECKS)


if __name__ == "__main__":
    main()
