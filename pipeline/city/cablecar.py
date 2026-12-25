"""Singapore Cable Car: both lines, their towers and stations. Usage: python pipeline/city/cablecar.py, after terrain.py"""
import json

import numpy as np
import pyarrow.parquet as pq
import shapely

from common import RAW, data_gov, open_data, publish, scene
from decks import Ground

ATTRACTIONS, EXITS = "d_0f2f47515425404e6c9d2a040dd87354", "d_b39d3a0871985372d7e1637193335da5"
# Published height of the cable above sea level at each support, north to south, then cabins and speed in m/s.
# See docs/city/cablecar.md. The Sentosa Line has no published heights, so it clears the ground by a set amount.
LINES = [("w28755868", [93, 80, 69, 88, 47], 67, 5), ("w364599223", None, 51, 4)]
STATIONS = {"w28755868": ["Faber Peak", "Harbourfront", "Sentosa"], "w364599223": ["Siloso Point", "Imbiah Lookout", "Merlion"]}
ON_ROOF = {"Harbourfront": 59}   # this station is in HarbourFront Tower Two, whose mapped height is 59 m
OVER_GROUND = dict(station=9, tower=16)
STATION, TOWER = 0, 1


def main():
    t = pq.read_table(RAW / "infrastructure.parquet", columns=["class", "names", "sources", "geometry"])
    rows, shapes = t.drop(["geometry"]).to_pylist(), shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    at = lambda g: scene(*shapely.get_coordinates(g).T)
    ways = {r["sources"][0]["record_id"].split("@")[0]: at(g) for r, g in zip(rows, shapes) if r["class"] == "gondola"}
    named = {r["names"]["primary"]: at(g)[0] for r, g in zip(rows, shapes)
             if r["class"] == "aerialway_station" and r["names"] and g.geom_type == "Point"}
    ground, xyz, kinds, counts, base = Ground(), [], [], [], []
    for way, heights, _, _ in LINES:
        p = ways[way]
        p = p[np.argsort(-p[:, 1])] if heights else p[::-1]
        stops = np.array([named[n] for n in STATIONS[way]])
        kind = np.where(np.hypot(*(p[:, None] - stops).transpose(2, 0, 1)).min(1) < 25, STATION, TOWER)
        assert (kind == STATION).sum() == len(stops), way
        g = ground.at(p)
        z = np.array(heights, float) if heights else g + np.where(kind == STATION, OVER_GROUND["station"], OVER_GROUND["tower"])
        assert (z > g + 4).all(), (way, z, g)
        xyz.append(np.column_stack([p, z]))
        kinds.append(kind)
        counts.append(len(p))
        for name, roof in ON_ROOF.items():
            if name in STATIONS[way]:
                g[np.hypot(*(p - named[name]).T).argmin()] += roof
        base.append(g)
    xyz, kinds, base = np.concatenate(xyz), np.concatenate(kinds), np.concatenate(base)

    # The mapped outline of the station on Mount Faber has no height, and its estimate would bury the cable
    b = pq.read_table(RAW / "building.parquet", columns=["names", "geometry"])
    near, outlines = [], shapely.from_wkb(b["geometry"].to_numpy(zero_copy_only=False))
    lonlat = shapely.STRtree(outlines)
    peak = next(g for i in lonlat.query(shapely.box(103.815, 1.268, 103.823, 1.275)) for g in [outlines[i]] if (b["names"][int(i)].as_py() or {}).get("primary") == "Faber Peak")
    near.append(at(peak.representative_point())[0])
    # Small outlines around the feet of towers are the towers themselves
    for i in lonlat.query(shapely.box(103.812, 1.253, 103.823, 1.275)):
        g = shapely.Polygon(at(outlines[i].exterior)) if outlines[i].geom_type == "Polygon" else None
        if g and g.area < 300 and any(g.distance(shapely.Point(p)) < 9 for p in xyz[kinds == TOWER, :2]):
            near.append(shapely.get_coordinates(g.representative_point())[0])
    ring = at(shapely.get_exterior_ring(shapely.orient_polygons(max(shapely.get_parts(peak), key=shapely.area))))[:-1]

    places, seen = data_gov(ATTRACTIONS, "tourist_attractions.geojson")
    exits, opened = data_gov(EXITS, "mrt_exits.geojson")
    spot = {f["properties"]["PAGETITLE"]: f["geometry"]["coordinates"][:2] for f in json.loads(places.read_text())["features"]}
    find = lambda word: next(v for k, v in spot.items() if word in k)
    harbour = next(f["geometry"]["coordinates"][:2] for f in json.loads(exits.read_text())["features"]
                   if f["geometry"] and "HARBOURFRONT" in f["properties"]["STATION_NA"].upper() and f["properties"]["EXIT_CODE"] == "Exit B")
    check = lambda name, c, within, d: dict(name=name, lon=round(c[0], 6), lat=round(c[1], 6), within=within, url=f"https://data.gov.sg/datasets/{d}/view")
    publish(
        "cablecar", "Cable cars", xyz[:, :2], kind=kinds,
        extra={"lines.bin": dict(l_n=("u1", counts), l_cabins=("u1", [c for *_, c, _ in LINES]), l_speed=("f4", [s for *_, s in LINES]),
                                 l_xyz=("f4", xyz.ravel()), l_ground=("f4", base), l_kind=("u1", kinds), peak=("f4", ring.ravel()))},
        sources=[dict(name="Aerialways in Overture Maps, from OpenStreetMap", publisher="OpenStreetMap contributors", url="https://www.openstreetmap.org/copyright",
                      licence="ODbL 1.0", date="2026-12-16"),
                 open_data("Tourist Attractions, for checking", "Singapore Tourism Board", ATTRACTIONS, seen),
                 open_data("LTA MRT Station Exit, for checking", "Land Transport Authority", EXITS, opened)],
        measured="the route, towers and stations of both lines, the number of cabins, and the cable's height on the Mount Faber Line",
        estimated="the sag of the cable, heights on the Sentosa Line, and the look of the cabins, towers and stations",
        checks=[check("Mount Faber, by the Singapore Tourism Board", find("Mount Faber"), 100, ATTRACTIONS),
                check("HarbourFront MRT, Exit B", harbour, 300, EXITS),
                check("S.E.A. Aquarium, near the Sentosa station", find("Aquarium"), 300, ATTRACTIONS)],
        replaces=near, stands="any")


if __name__ == "__main__":
    main()
