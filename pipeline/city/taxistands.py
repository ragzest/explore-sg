"""Taxi stops and stands. Usage, after pipeline/nav.py and pipeline/streets.py: python pipeline/city/taxistands.py"""
import json

import numpy as np

from common import data_gov, open_data, publish, scene
from nearroads import Roads
from space import Space

DATASET = "d_fa1896e73ded89dd513788d501d45033"
# Where the Overture places layer has them, which does not come from LTA
PLACES = [("Taxi stand A22, Orchard Road", 1.30038, 103.83934), ("Taxi stand B18, Bugis", 1.30011, 103.85564), ("Taxi stand F19, Lavender", 1.3032, 103.86142),
          ("Taxi stand I07, Bedok", 1.32439, 103.93159), ("Clementi MRT taxi stand", 1.31432, 103.76524), ("Taxi stand G04, Serangoon", 1.35329, 103.87097)]


def main():
    path, date = data_gov(DATASET, "lta_taxi.geojson")
    xy = scene(*np.array([f["geometry"]["coordinates"][:2] for f in json.loads(path.read_text())["features"]]).T)
    roads = Roads()
    way = [roads.beside(p) for p in xy]
    # LTA's points are the stop, often on the road or under the building behind it. The sign stands at the nearest free place
    free, ok = Space().clear(xy, 25, paths=True)
    print("moved", int((np.hypot(*(free - xy).T) > 0).sum()), "by at most", round(np.hypot(*(free - xy).T).max(), 1), "m, no room for", int((~ok).sum()))
    xy, way = free[ok], [w for w, k in zip(way, ok) if k]
    publish(
        "taxistands", "Taxi stands", xy, heading=np.array([0 if w is None else np.arctan2(*-w) for w in way]) % (2 * np.pi),
        sources=[open_data("LTA Taxi Stop", "Land Transport Authority", DATASET, date)],
        measured="where each taxi stand and taxi stop is. Where that is on the asphalt, on a cycling path or in a building, the sign stands up to 25 m aside",
        estimated="the look of the sign and the way it faces",
        checks=[dict(name=n, lat=lat, lon=lon, within=60, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in PLACES])


if __name__ == "__main__":
    main()
