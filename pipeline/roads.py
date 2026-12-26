"""Road centrelines with bridges and tunnels resolved along their length, shared by decks.py and streets.py."""
import functools
import json

import numpy as np
import pyarrow.parquet as pq
import pyproj
import shapely
from shapely.ops import substring

from config import CRS_SG, CRS_WGS84, ORIGIN_E, ORIGIN_N, RAW

TO_SG = pyproj.Transformer.from_crs(CRS_WGS84, CRS_SG, always_xy=True)
# class -> (id used by the renderer, default width in metres when nothing was surveyed)
CLASSES = {"motorway": (0, 17), "trunk": (1, 14), "primary": (2, 12), "secondary": (3, 10.5), "tertiary": (4, 9),
           "residential": (5, 6.5), "unclassified": (5, 6.5), "living_street": (5, 5), "service": (6, 4)}
PATHS = {"footway": 7, "cycleway": 7, "pedestrian": 7, "path": 7, "steps": 7}


def project(geoms):
    def f(xy):
        e, n = TO_SG.transform(xy[:, 0], xy[:, 1])
        return np.column_stack([e - ORIGIN_E, n - ORIGIN_N])
    return shapely.transform(geoms, f)


def geojson(name):
    """[(properties, geometry)] in scene metres, for a data.gov.sg layer."""
    rows = [f for f in json.loads((RAW / f"{name}.geojson").read_text())["features"] if f["geometry"]]
    geoms = shapely.from_geojson([json.dumps(f["geometry"]) for f in rows])
    return [f["properties"] for f in rows], project(shapely.force_2d(geoms))


def ranges(rules):
    """(start, end, value) along a segment, from Overture's linear references."""
    for r in rules or []:
        a, b = r["between"] or (0, 1)
        yield a or 0, 1 if b is None else b, r


MEDIAN, LEAST = 1.6, 6.4   # metres: a narrow median (estimate), and two lanes


def twins(ps):
    """Where a carriageway runs beside the one in the other direction, mapped as two lines: (points every 10 m along
    each line, the piece each belongs to, distance to the twin on its right or infinity, that point on the twin)."""
    own = np.array([i for i, p in enumerate(ps) if p["oneway"] and p["cls"] <= 5 and not p["link"] and not p["tunnel"] and p["name"]])
    lines, name, level = np.array([ps[i]["geom"] for i in own], object), np.array([ps[i]["name"] for i in own]), np.array([ps[i]["level"] for i in own])
    n = np.maximum(shapely.length(lines) // 10, 1).astype(int)
    at = np.repeat(np.arange(len(own)), n)
    along = (np.arange(len(at)) - np.repeat(np.cumsum(n) - n, n) + .5) / n[at] * shapely.length(lines)[at]
    where = lambda i, d: shapely.get_coordinates(shapely.line_interpolate_point(lines[i], d))

    def way(i, d):
        v = where(i, d + 1) - where(i, np.maximum(d - 1, 0))
        return v / np.maximum(np.hypot(*v.T), 1e-6)[:, None]
    xy, go = where(at, along), way(at, along)
    q, hit = shapely.STRtree(lines).query(shapely.points(xy), predicate="dwithin", distance=17 + MEDIAN)
    ok = (name[hit] == name[at[q]]) & (level[hit] == level[at[q]]) & (hit != at[q])
    q, hit = q[ok], hit[ok]
    there = shapely.line_locate_point(lines[hit], shapely.points(xy[q]))
    foot = where(hit, there)
    gap = foot - xy[q]
    far = np.hypot(*gap.T)
    # Traffic keeps left, so the twin is on the right, and it runs the other way
    ok = ((way(hit, there) * go[q]).sum(1) < -.95) & ((gap * np.column_stack([go[q][:, 1], -go[q][:, 0]])).sum(1) > .95 * far)
    q, foot, far = q[ok], foot[ok], far[ok]
    order = np.lexsort((far, q))
    q, first = np.unique(q[order], return_index=True)
    d, beside = np.full(len(xy), np.inf), xy.copy()
    d[q], beside[q] = far[order][first], foot[order][first]
    return xy, own[at], d, beside


def apart(ps):
    """The width of each piece where no kerb was surveyed. That is the default of its class, but a carriageway and its
    twin must leave room for the median between them. The distance between the lines is mapped, the width of the
    median is an estimate."""
    w = np.array([p["width"] for p in ps], float)
    _, at, d, _ = twins(ps)
    for i, d in zip(np.unique(at), np.split(d, np.flatnonzero(np.diff(at)) + 1)):
        m = np.percentile(np.where(np.isfinite(d), d, 99), 25)     # the lines draw together towards some junctions
        if m < w[i] + MEDIAN:
            w[i] = min(w[i], max(m - MEDIAN, LEAST))
    return w


def medians(kerbs):
    """The ground between a carriageway and its twin where no kerb was surveyed, open wherever another road crosses."""
    ps = pieces()
    xy, at, d, beside = twins(ps)
    wide = np.array([p["usual"] for p in ps])
    room = d - wide[at]
    mid, ok = (xy + beside) / 2, np.isfinite(d) & (room > .5)
    go = ok[:-1] & ok[1:] & (at[:-1] == at[1:]) & (np.hypot(*np.diff(mid, axis=0).T) < 20)
    a, b = np.split(np.arange(len(at)), np.flatnonzero(~go) + 1), []
    for k in a:
        if len(k) > 1:
            b.append(shapely.buffer(shapely.LineString(mid[k]), min(np.median(room[k]), 6) / 2, cap_style="flat", join_style="mitre"))
    strip = shapely.get_parts(shapely.union_all(np.array(b, object)))
    # Roads that cross it, with room to turn
    road = [p for p in ps if p["cls"] <= 6 and not p["bridge"] and not p["tunnel"] and p["level"] == 0]
    tree = shapely.STRtree(np.array([p["geom"] for p in road], object))
    i, j = tree.query(strip, predicate="intersects")
    mouth = np.array([p["usual"] / 2 + 4 for p in road])
    out = [shapely.difference(g, shapely.union_all(shapely.buffer(tree.geometries[j[i == k]], mouth[j[i == k]], cap_style="flat"))) for k, g in enumerate(strip)]
    out = shapely.get_parts(np.array(out, object))
    # What is left between the two sides of a crossing road is still the junction
    out = out[shapely.length(out) > 60]
    # Where the survey knows kerbs, it also knows the median
    i, j = kerbs.query(shapely.buffer(out, 1.5), predicate="intersects")
    seen = np.bincount(i, shapely.length(shapely.intersection(kerbs.geometries[j], shapely.buffer(out, 1.5)[i])), len(out))
    out = out[seen < .15 * shapely.length(out)]
    return shapely.buffer(shapely.buffer(out, -.2, join_style="mitre"), .2, quad_segs=3)


@functools.cache
def pieces():
    """Every road and path, cut where it enters or leaves a bridge or tunnel."""
    t = pq.read_table(RAW / "segment.parquet", columns=[
        "id", "subtype", "class", "subclass", "names", "road_flags", "level_rules", "access_restrictions", "geometry"])
    geoms = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    out = []
    for r, g in zip(t.drop(["geometry"]).to_pylist(), geoms):
        cls = CLASSES.get(r["class"]) or ((PATHS[r["class"]], 2) if r["class"] in PATHS else None)
        if r["subtype"] != "road" or not cls or g.length < 0.5:
            continue
        flags = [(a, b, set(f["values"])) for a, b, f in ranges(r["road_flags"])]
        levels = [(a, b, f["value"]) for a, b, f in ranges(r["level_rules"])]
        oneway = any(a["access_type"] == "denied" and (a["when"] or {}).get("heading") == "backward"
                     and not (a["when"] or {}).get("mode") for a in r["access_restrictions"] or [])
        cuts = sorted({0, 1, *(v for a, b, _ in flags + levels for v in (a, b))})
        for a, b in zip(cuts[:-1], cuts[1:]):
            if (b - a) * g.length < 0.05:
                continue
            m = (a + b) / 2
            on = set().union(*[v for s, e, v in flags if s <= m <= e] or [set()])
            if on & {"is_under_construction", "is_abandoned"}:
                continue
            level = next((v for s, e, v in levels if s <= m <= e), 0)
            # A street tagged as a tunnel but mapped at street level runs under a building or a bridge, or the tag is
            # wrong, as at Hillview Connect. Either way its surface is part of the street
            under = "is_tunnel" in on and (level != 0 or cls[0] > 5)
            through = cls[0] <= 5 and level == 0 and bool(on & {"is_tunnel", "is_covered"}) and "is_bridge" not in on
            part = g if (a, b) == (0, 1) else substring(g, a, b, normalized=True)
            out.append(dict(id=r["id"], cls=cls[0], width=cls[1], kind=r["class"], sub=r["subclass"], geom=part, oneway=oneway,
                            name=(r["names"] or {}).get("primary"), level=level, bridge="is_bridge" in on,
                            tunnel=under, through=through, covered="is_covered" in on, link="is_link" in on))
    for p, w in zip(out, apart(out)):
        p["usual"] = float(w) * (0.6 if p["link"] else 1)
    return out
