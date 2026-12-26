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
# Widths read off photographs, for main roads that nobody surveyed and that the usual width would make too wide or too narrow:
# name, the box in scene metres that the middle of a piece lies in, and metres between the kerbs without bus bays.
# decks.py, streets.py and nav.py use them. A new row in an existing nav file only needs e_half, see docs/STREETS.md
SEEN = [("Buangkok Drive", (5068, 3090, 5330, 3190), 9.6)]     # three lanes a side, so that a median fits between them
# Bus bays seen on photographs, on the left of a one-way road that nobody surveyed: name, a point on the road at the stop, metres from
# the middle of the road to the kerb of the bay, and metres of full depth. Tapers come on top. streets.py adds them to the asphalt
BAYS = [("Buangkok Drive", (5170.2, 3160.7), 7.8, 40),
        ("Buangkok Drive", (5171.8, 3147.3), 6.0, 40)]          # as deep as the mapped footpath behind it allows
TAPER = 14
# Yellow boxes there, on the lane beside the kerb: name, a point on the road, and metres from there to its start and end
BOXES = [("Buangkok Drive", (5171.8, 3147.3), 30, 58)]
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


def width_seen(name, line, usual):
    """The width of a piece of road as photographs show it, or else the usual one."""
    if any(n == name for n, _, _ in SEEN):
        c = shapely.line_interpolate_point(line, .5, normalized=True)
        for n, (x0, y0, x1, y1), wide in SEEN:
            if n == name and x0 < c.x < x1 and y0 < c.y < y1:
                return wide
    return usual


def ranges(rules):
    """(start, end, value) along a segment, from Overture's linear references."""
    for r in rules or []:
        a, b = r["between"] or (0, 1)
        yield a or 0, 1 if b is None else b, r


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
            name = (r["names"] or {}).get("primary")
            out.append(dict(id=r["id"], cls=cls[0], width=width_seen(name, part, cls[1]), kind=r["class"], sub=r["subclass"], geom=part, oneway=oneway,
                            name=name, level=level, bridge="is_bridge" in on,
                            tunnel=under, through=through, covered="is_covered" in on, link="is_link" in on))
    return out


def beside(line, s, off):
    """Points at the distances `s` along a line, and `off` metres to its left."""
    at = lambda d: shapely.get_coordinates(shapely.line_interpolate_point(line, np.clip(d, 0, line.length)))
    way = at(s + .5) - at(s - .5)
    return at(s) + np.column_stack([-way[:, 1], way[:, 0]]) / np.hypot(*way.T)[:, None] * np.reshape(off, (-1, 1))


def road_at(name, at):
    """The piece of a road at street level that passes nearest to a point, and how far along it that is."""
    p = min((p for p in pieces() if p["name"] == name and not p["bridge"]), key=lambda p: p["geom"].distance(shapely.Point(at)))
    return p["geom"], p["width"] / 2, p["geom"].project(shapely.Point(at))


@functools.cache
def bays():
    """The ground of each bus bay in BAYS, from the middle of the road to the kerb."""
    out = []
    for name, at, reach, long in BAYS:
        line, half, d = road_at(name, at)
        s = np.clip(np.arange(d - long / 2 - TAPER, d + long / 2 + TAPER + .1, 2), 0, line.length)
        deep = np.interp(np.abs(s - d), [long / 2, long / 2 + TAPER], [reach, half])
        out.append(shapely.Polygon(np.concatenate([beside(line, s, 0), beside(line, s, deep)[::-1]])).buffer(0))
    return out


def seen_paint():
    """[(line, style)] of the markings that belong to BAYS and BOXES: a broken white line along the open side of a bay, and yellow boxes."""
    out = []
    for name, at, _, long in BAYS:
        line, half, d = road_at(name, at)
        out.append((beside(line, np.arange(d - long / 2 - TAPER, d + long / 2 + TAPER + .1, 4), half - .1), 25))
    for name, at, a, b in BOXES:
        line, half, d = road_at(name, at)
        lo, hi, a, b = half - 3.1, half - .3, d + a, d + b
        out += [(beside(line, np.array(q[0]), q[1]), 16) for q in ((((a, b), (lo, lo))), (((a, b), (hi, hi))), (((a, a), (lo, hi))), (((b, b), (lo, hi))))]
        lean = 2 * (hi - lo)                                # the lines inside cross at a flat angle
        for s in np.arange(a - lean + 2, b, 2):
            u, v = max(0, (a - s) / lean), min(1, (b - s) / lean)
            for x, y in ((lo, hi), (hi, lo)):
                out.append((beside(line, s + lean * np.array([u, v]), x + (y - x) * np.array([u, v])), 16))
    return [(shapely.LineString(xy), style) for xy, style in out]
