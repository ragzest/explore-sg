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
    return out
