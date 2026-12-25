"""Electronic Road Pricing gantries. Usage, after pipeline/nav.py: python pipeline/city/erp.py"""
import json
import re

import numpy as np
import shapely

from common import data_gov, open_data, publish, scene
from nearroads import BACK, BRIDGE, Roads

DATASET = "d_753090823cc9920ac41efaa6530c5893"
# Junctions beside a gantry, placed by OpenStreetMap
PLACES = [("Orchard Road and Scotts Road", 1.30504, 103.83184), ("Tanjong Pagar Road and Keppel Road", 1.27275, 103.84311),
          ("Lorong 6 and Lorong 8 Toa Payoh", 1.34047, 103.85323), ("Nicoll Highway and Republic Avenue", 1.29977, 103.86213),
          ("Upper Boon Keng Road and Boon Keng Road", 1.31367, 103.87064)]


def main():
    path, date = data_gov(DATASET, "lta_gantry.geojson")
    roads, rows = Roads(), []
    for f in json.loads(path.read_text())["features"]:
        number = re.search(r"GNTRY_NUM</th> <td>(.*?)</td>", f["properties"]["Description"])[1].strip()
        a, b = scene(*np.array(f["geometry"]["coordinates"])[[0, -1], :2].T)
        mid, wide = (a + b) / 2, np.hypot(*(b - a))
        # OS numbers are overhead signs. Some gantries are listed twice
        if number.startswith("OS") or wide < 6 or any(np.hypot(*(mid - r[0])) < 3 for r in rows):
            continue
        i = [k for k in roads.tree.query(shapely.LineString([a, b]), predicate="intersects") if not roads.flags[k] & BRIDGE]
        across = (b - a) / wide
        way = np.array([-across[1], across[0]])
        if i:
            k = min(i, key=lambda k: (roads.cls[k], roads.flags[k] & BACK > 0))
            way = way if way @ roads.along(k, mid) > 0 else -way
        rows.append((mid, np.arctan2(*-way), wide))
    publish(
        "erp", "ERP gantries", np.array([r[0] for r in rows]), heading=np.array([r[1] for r in rows]) % (2 * np.pi),
        items={"p_wide": ("u2", [round(r[2] * 10) for r in rows])},
        sources=[open_data("LTA Gantry", "Land Transport Authority", DATASET, date)],
        measured="where each gantry stands, and how wide it is",
        estimated="its height and look, and the way it faces. LTA is taking them all down by June 2027, and some may be gone already",
        checks=[dict(name=n, lat=lat, lon=lon, within=80, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in PLACES])


if __name__ == "__main__":
    main()
