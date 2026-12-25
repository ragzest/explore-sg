"""Positions from official registers that the city is checked against in tests/test_reference.py. Usage: python pipeline/reference.py

Most of them place nothing in the city, so an agreement means something. docs/CHECKS.md names the ones that do.
Run it again to refresh: it rewrites pipeline/tests/reference.json, which is committed so that the tests need no network.
"""
import collections
import json
import re
import sys
import time
import urllib.error
from pathlib import Path

import numpy as np
import shapely
import shapely.geometry

sys.path.insert(0, str(Path(__file__).resolve().parent / "city"))
from common import data_gov, scene  # noqa: E402

OUT = Path(__file__).resolve().parent / "tests" / "reference.json"
SOURCES = {
    "rail_stations": ("d_6f5107a8cf6c9a32439cffbfa9013423", "Urban Redevelopment Authority"),
    "station_exits": ("d_b39d3a0871985372d7e1637193335da5", "Land Transport Authority"),
    "bus_stops": ("d_3f172c6feb3f4f92a2f47d93eed2908a", "Land Transport Authority"),
    "hawker_centres": ("d_4a086da0a5553be1d89383cd90d07ecd", "National Environment Agency"),
    "community_clubs": ("d_9de02d3fb33d96da1855f4fbef549a0f", "People's Association"),
    "fire_stations": ("d_5d3d2c4f3556edb5d8c995f42e603b24", "Singapore Civil Defence Force"),
    "hotels": ("d_654e22f14e5bb817423f0e0c9ac4f632", "Hotels Licensing Board"),
    "monuments": ("d_b29c230ec6b609e29ed42f71ca9a8767", "National Heritage Board"),
    "national_map": ("d_29f066d67df3eae91df8a42f443863c8", "Singapore Land Authority"),
}
WITH_BUILDING = ("hawker_centres", "community_clubs", "fire_stations", "hotels", "monuments")
GRID = (-25500, -17500, 25500, 12500, 500)      # west, south, east, north, step: the coast check


def rows(name):
    """Every feature of a register as (properties, shape in scene metres), and the date of the register."""
    for wait in (5, 15, 30, 60, 0):
        try:
            path, date = data_gov(SOURCES[name][0], f"ref_{name}.geojson")
            break
        except urllib.error.HTTPError as e:     # data.gov.sg allows only a few requests a minute
            if e.code != 429 or not wait:
                raise
            time.sleep(wait)
    found = [f for f in json.loads(path.read_text())["features"] if f["geometry"]]
    shapes = shapely.force_2d([shapely.geometry.shape(f["geometry"]) for f in found])
    return list(zip([f["properties"] for f in found], shapely.transform(shapes, lambda c: scene(c[:, 0], c[:, 1])))), date


def plain(name):
    """Station names the way the map writes them, without the registers' suffixes."""
    return re.sub(r"\s+", " ", re.sub(r"\b(MRT|LRT|STATION|INTERCHANGE)\b", "", name.upper())).strip()


def main():
    data = {k: rows(k) for k in SOURCES}
    data, dates = {k: v[0] for k, v in data.items()}, {k: v[1] for k, v in data.items()}
    at = lambda g: [round(g.centroid.x, 1), round(g.centroid.y, 1)]

    boxes = [[plain(p["NAME"]), "UNDER" in p["GRND_LEVEL"], *at(g)] for p, g in data["rail_stations"] if p["NAME"]]
    exits = collections.defaultdict(list)
    for p, g in data["station_exits"]:
        exits[plain(p["STATION_NA"])].append(at(g))

    land = shapely.union_all([shapely.make_valid(g) for p, g in data["national_map"]
                              if "Coastal" in p["FOLDERPATH"] and p["NAME"] and "MALAYSIA" not in p["NAME"] and p["NAME"] != "LINKWAY"])
    coast, (w, s, e, n, step) = land.boundary, GRID
    shapely.prepare(land)
    shapely.prepare(coast)
    lines = []
    for y in range(s, n, step):
        p = shapely.points([(x, y) for x in range(w, e, step)])
        inside, near = shapely.contains(land, p), shapely.dwithin(coast, p, 150)
        lines.append("".join("?" if b else "#" if a else "." for a, b in zip(inside, near)))

    stops = sorted((p["BUS_STOP_NUM"], *at(g)) for p, g in data["bus_stops"])
    OUT.write_text(json.dumps(dict(
        note="Written by pipeline/reference.py. Contains information from data.gov.sg under the Singapore Open Data Licence v1.0.",
        sources={k: dict(dataset=f"https://data.gov.sg/datasets/{d}/view", publisher=who, date=dates[k]) for k, (d, who) in SOURCES.items()},
        station_boxes=sorted(boxes), station_exits={k: v for k, v in sorted(exits.items())},
        buildings={k: sorted([p["NAME"].strip(), *at(g)] for p, g in data[k] if p["NAME"]) for k in WITH_BUILDING},
        bus_stops=stops[::4], land_grid=GRID, land=lines), ensure_ascii=False, separators=(",", ":")) + "\n")
    print(OUT.stat().st_size // 1024, "KB", {k: len(v) for k, v in data.items()})


if __name__ == "__main__":
    main()
