"""Which MRT and LRT stations take passengers, and where they stand, by LTA's list of exits.

OpenStreetMap has the names and codes, also of stations still being built, but not reliably whether one is open.
"""
import collections
import json
import re
import sys
from pathlib import Path

import numpy as np
import shapely

sys.path.insert(0, str(Path(__file__).resolve().parent / "city"))
from common import data_gov, scene  # noqa: E402

EXITS = "d_b39d3a0871985372d7e1637193335da5"
# Has exits in LTA's list, but trains pass without stopping
PASSED = {"TE21"}
# Opened on 26 December 2026. LTA lists them by code only, or not yet:
# https://www.lta.gov.sg/content/ltagov/en/newsroom/2026/11/news-releases/tel5-dtl3e-passenger-service-26-dec-2026.html
OPENED = {"TE30", "TE31", "DT36", "DT37"}
# The Sentosa Express is not LTA's. Middle of the mapped platforms
SENTOSA = [("Resorts World", "S2", -1375, -11543), ("Imbiah", "S3", -1543, -11723), ("Beach", "S4", -1731, -12013)]
# Interchanges that OpenStreetMap lists under one of their codes only
ALSO = {"BP1": "NS4"}
# Lines with no trains yet: Cross Island and Jurong Region. Their codes come last
BUILDING = {"CR", "CP", "JS", "JE", "JW"}
plain = lambda s: re.sub(r"[^A-Z0-9]", "", s.upper())


def exits():
    """LTA's exits by station, under the plain name and under each code that the name holds."""
    path, _ = data_gov(EXITS, "mrt_exits.geojson")
    out = collections.defaultdict(list)
    for f in json.loads(path.read_text())["features"]:
        if f["geometry"]:
            name = re.sub(r"\s+(MRT|LRT)?\s*STATION$", "", f["properties"]["STATION_NA"].strip().upper())
            for key in {plain(name), *re.findall(r"\b[A-Z]{2}\d+\b", name)}:
                out[key].append(scene(*f["geometry"]["coordinates"][:2])[0])
    return {k: np.array(v) for k, v in out.items()}


def official(mapped):
    """[(name, codes, x, y)] as mapped, a station perhaps more than once, to one record for each station."""
    at, group, out = exits(), collections.defaultdict(list), []
    for name, codes, x, y in mapped:
        group[name].append((codes, np.array([x, y], float)))
    for name, c, x, y in SENTOSA:
        group.setdefault(name, [([c], np.array([x, y], float))])
    for name, all_ in sorted(group.items()):
        codes = list(dict.fromkeys(c for cs, _ in all_ for c in cs))
        codes += [ALSO[c] for c in codes if c in ALSO and ALSO[c] not in codes]
        codes.sort(key=lambda c: c[:2] in BUILDING)
        doors = next((at[k] for k in (plain(name), *codes) if k in at), None)
        spots = [p for _, p in all_]
        if doors is not None:
            hull = shapely.MultiPoint(doors).convex_hull
            p = min(spots, key=lambda q: hull.distance(shapely.Point(q)))
            if hull.distance(shapely.Point(p)) > 100:     # mapped at a part still being built, or at the wrong end
                p = doors.mean(axis=0)
        else:
            p = spots[0]
        open_ = (doors is not None or bool(OPENED & set(codes)) or any(re.fullmatch(r"S\d", c) for c in codes)) and not PASSED & set(codes)
        out.append(dict(name=name, codes=codes, x=round(float(p[0])), y=round(float(p[1])), open=bool(open_)))
    return out
