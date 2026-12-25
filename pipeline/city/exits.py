"""MRT and LRT station exits. Usage: python pipeline/city/exits.py

The smallest useful city part, meant to be copied.
"""
import json
import re

import numpy as np

from common import data_gov, open_data, publish, scene

DATASET = "d_b39d3a0871985372d7e1637193335da5"
# Where OpenStreetMap puts the stations, which LTA's file knows nothing about
STATIONS = [("Bishan", 1.35099, 103.84825),
            ("Raffles Place", 1.28354, 103.85146),
            ("Changi Airport", 1.35756, 103.98848),
            ("Woodlands", 1.43594, 103.78789),
            ("Jurong East", 1.33311, 103.74229)]


def main():
    path, date = data_gov(DATASET, "mrt_exits.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["geometry"]]
    xy = scene(*np.array([f["geometry"]["coordinates"][:2] for f in rows]).T)
    # "Exit A", "Exit 1", "Exit 1A": letters are 1 to 26, numbers follow from 27
    code = [re.sub(r"(?i)^exit\s*", "", f["properties"]["EXIT_CODE"]).strip().upper() for f in rows]
    kind = [ord(c[0]) - 64 if c[:1].isalpha() else min(255, 26 + int(re.match(r"\d*", c)[0] or 0)) for c in code]
    publish(
        "exits", "MRT exits", xy, kind=kind,
        sources=[open_data("LTA MRT Station Exit", "Land Transport Authority", DATASET, date)],
        measured="where each exit is, and its letter or number",
        estimated="the look of the sign and the way it faces",
        checks=[dict(name=n, lat=lat, lon=lon, within=200, url="https://www.openstreetmap.org/#map=17/%s/%s" % (lat, lon)) for n, lat, lon in STATIONS])


if __name__ == "__main__":
    main()
