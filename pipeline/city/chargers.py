"""EV charging points that stand in the open. Usage: python pipeline/city/chargers.py"""
import collections
import json

import numpy as np
import pyarrow.compute as pc
import shapely
from shapely.geometry import Point

from common import ORIGIN_E, ORIGIN_N, _project, data_gov, open_data, publish, scene
from mapped import HALF_WIDTH, OPEN, OSM, PLACES, drawn, layer, roads, settle
from space import Space

LOTS = "d_7e8ecc485c30c0f22eb323f02b9075f1"
SNAP = 30.0     # metres a places point may lie from the car park line it is moved to
SAME = 25.0     # two records closer than this are one site


def main():
    path, date = data_gov(LOTS, "hdb_carparks.geojson")
    lots = [shapely.transform(shapely.geometry.shape(f["geometry"]), lambda p: scene(p[:, 0], p[:, 1]))
            for f in json.loads(path.read_text())["features"] if f["geometry"]]
    lot_tree = shapely.STRtree(lots)
    lines, tree = roads()
    said = collections.Counter()

    def on_road(p):
        return any(lines[i]["shape"].distance(p) < HALF_WIDTH[lines[i]["class"]] for i in tree.query(p.buffer(20)))

    found = []       # (point, heading, 0 for OpenStreetMap or 1 for places)

    def add(p, toward, source):
        if drawn(p, .5):
            said["inside a building"] += 1
        elif on_road(p):
            said["on a road"] += 1
        elif any(q.distance(p) < SAME for q, *_ in found):
            said["same site twice"] += 1
        else:
            v = np.array(toward.coords[0]) - np.array(p.coords[0])
            found.append((p, np.arctan2(*v) % (2 * np.pi), source))

    for r in layer("infrastructure", ["class", "source_tags"], lambda t: pc.equal(t["class"], "charging_station")):
        p = r["shape"].centroid
        if drawn(p, 150):
            tags = dict(r["source_tags"] or [])
            if tags.get("covered") == "yes" or tags.get("indoor") == "yes" or tags.get("level", "0") not in ("0", "1"):
                said["indoors by its tags"] += 1
                continue
            add(p, shapely.shortest_line(p, lines[tree.nearest(p)]["shape"]).interpolate(1, normalized=True), 0)
    mapped = len(found)
    second = []
    for r in layer("place", ["names", "sources", "basic_category", "websites", "confidence"]):
        if r["basic_category"] != "ev_charging_station" and "nevc" not in str(r["websites"]) or r["sources"][0]["license"] not in OPEN or not drawn(r["shape"], 150):
            continue
        p = r["shape"]
        second.append(p)
        if drawn(p):
            said["inside a building"] += 1
            continue
        line = lots[lot_tree.nearest(p)]
        if line.distance(p) > SNAP:
            said["no surveyed car park near"] += 1
            continue
        q = line.interpolate(line.project(p))
        # Just behind the line, on the side of the recorded point
        v = np.array(p.coords[0]) - np.array(q.coords[0])
        v = v / (np.hypot(*v) or 1)
        add(Point(np.array(q.coords[0]) + v * .6), q, 1)
    # A listed one stands at a guessed spot of its car park already, so it may move further than a mapped one
    space, was = Space(), np.array([p.coords[0] for p, *_ in found])
    guess = np.array([s == 1 for *_, s in found])
    xy, good = was.copy(), np.ones(len(was), bool)
    for some, reach in ((guess, 15), (~guess, 5)):
        xy[some], good[some] = settle(was[some], space, reach, road=1.2, wall=.6)
    print("moved off a road", int((good & (np.hypot(*(xy - was).T) > 0)).sum()), "dropped", int((~good).sum()))
    found = [(Point(at), h, s) for at, ok, (_, h, s) in zip(xy, good, found) if ok]
    mapped = sum(s == 0 for *_, s in found)
    # Checked against the other source, or the recorded point itself would prove nothing
    checks = []
    for p, _, source in found:
        if source == 0:
            q = min(second, key=p.distance)
            if q.distance(p) < 300 and all(np.hypot(c[0] - p.x, c[1] - p.y) > 2500 for c in checks):
                checks.append((p.x, p.y, q))
    out = []
    for *_, q in checks[:8]:
        lon, lat = _project.transform(q.x + ORIGIN_E, q.y + ORIGIN_N, direction="INVERSE")
        out.append(dict(name="Charging point", lat=round(lat, 5), lon=round(lon, 5), within=300, url=f"https://explore.overturemaps.org/#17/{lat:.5f}/{lon:.5f}"))
    publish("chargers", "EV charging points", [p.coords[0] for p, *_ in found], heading=[h for _, h, _ in found], kind=[s for *_, s in found],
            sources=[OSM, PLACES, open_data("HDB Car Parks Outlines", "Housing & Development Board", LOTS, date)],
            measured="which open-air car parks and sites have charging points",
            estimated="the look and number of chargers. Those known only from a business listing are moved to the nearest surveyed car park line, up to 30 m. Chargers inside buildings are not shown",
            checks=out)
    print(mapped, "mapped,", len(found) - mapped, "listed; left out:", dict(said), "checks", len(out))


if __name__ == "__main__":
    main()
