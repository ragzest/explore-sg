"""EV charging points that stand in the open. Usage: python pipeline/city/chargers.py"""
import collections
import json

import numpy as np
import pyarrow.compute as pc
import shapely
from shapely.geometry import Point

from carparks import LOT_L, LOT_W
from common import DEST, ORIGIN_E, ORIGIN_N, TILE_M, _project, data_gov, open_data, publish, scene
from mapped import HALF_WIDTH, OPEN, OSM, PLACES, drawn, layer, roads, settle
from container import unpack
from space import Space, items as stand

LOTS = "d_7e8ecc485c30c0f22eb323f02b9075f1"
SNAP = 30.0     # metres a places point may lie from the car park line it is moved to
BEHIND = .5     # metres from the head of a lot back to the middle of a charger
SAME = 25.0     # two records closer than this are one site



def rows():
    """The painted lots of the car parks as polygons, and the places behind the line between two neighbours, with the heading into the lots."""
    lots, spots = [], []
    for f in sorted((DEST / "carparks").glob("a*.bin")):
        t = np.array([int(v) for v in f.stem[1:].split("_")])
        _, s = unpack(f.read_bytes())
        at = s["w_xy"].reshape(-1, 2) * .05 + (t + .5) * TILE_M
        for p, h, n in zip(at, s["w_dir"] / 65536 * 2 * np.pi, s["w_n"]):
            into, along = np.array([np.sin(h), np.cos(h)]), np.array([np.cos(h), -np.sin(h)])
            lots.append(shapely.Polygon([p, p + along * LOT_W * n, p + along * LOT_W * n + into * LOT_L, p + into * LOT_L]))
            spots += [(*(p + along * LOT_W * k - into * BEHIND), h) for k in range(1, int(n))]
    return np.array(lots), np.array(spots)


def foot(p, h):
    """The plinth of a charger."""
    into, along = np.array([np.sin(h), np.cos(h)]), np.array([np.cos(h), -np.sin(h)])
    return shapely.Polygon([p + along * a * 1.35 + into * b * .4 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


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
    # At the head of two painted lots, facing them. A charger must not stand where a car is parked
    lots, spots = rows()
    lots_tree, spot_tree, tree_tree = shapely.STRtree(lots), shapely.STRtree(shapely.points(spots[:, :2])), shapely.STRtree(shapely.points(np.concatenate([stand(k)[0] for k in ("trees", "roadside", "furniture")])))
    turn = np.array([h for _, h, _ in found])
    for i in np.flatnonzero(good):
        for j in sorted(spot_tree.query(Point(xy[i]), predicate="dwithin", distance=40 if guess[i] else 8), key=lambda j: np.hypot(*(spots[j, :2] - xy[i]))):
            f = foot(spots[j, :2], spots[j, 2])
            c = shapely.get_coordinates(f)
            if not len(lots_tree.query(f, predicate="intersects")) and not space.road(c, .1).any() and not space.built(c, .1).any() and not len(tree_tree.query(f, predicate="dwithin", distance=.5)):
                xy[i], turn[i] = spots[j, :2], spots[j, 2]
                said["at the head of a lot"] += 1
                break
        else:
            if len(lots_tree.query(foot(xy[i], turn[i]), predicate="intersects")):
                good[i] = False
                said["only on a painted lot"] += 1
    found = [(Point(at), h, s) for at, ok, h, (*_, s) in zip(xy, good, turn, found) if ok]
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
            estimated="the look and number of chargers. Those known only from a business listing are moved to the nearest surveyed car park line, up to 30 m. In a car park they stand at the head of the nearest painted lots that have room. Chargers inside buildings are not shown",
            checks=out)
    print(mapped, "mapped,", len(found) - mapped, "listed; left out:", dict(said), "checks", len(out))


if __name__ == "__main__":
    main()
