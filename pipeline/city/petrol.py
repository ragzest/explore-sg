"""Petrol stations. Usage: python pipeline/city/petrol.py

The canopy is the outline mapped in OpenStreetMap, the brand its name there, or else the name in Overture's places layer.
Pumps, price sign and shop are laid out here by rule, inside the real outline and on the side of the real road.
"""
import re

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, Point, box

from common import publish
from mapped import HALF_WIDTH, OPEN, OSM, PLACES, drawn, layer, roads, title
from space import Space

BRANDS = ["Shell", "Esso", "Caltex", "SPC", "Sinopec", "Cnergy"]
WORD = re.compile(r"\b(shell|esso|exxonmobil|mobil|caltex|spc|singapore petroleum|sinopec|cnergy)\b", re.I)
SAME = {"exxonmobil": "esso", "mobil": "esso", "singapore petroleum": "spc"}
NOT_A_STATION = re.compile(r"lubricant|marketing|jetty|terminal|bukom|jurong island|helix car|recharge|smart energy|cng ref|berth|dining", re.I)
SHOP = re.compile(r"select|7-eleven|cheers|fairprice|car service|car wash", re.I)
CANOPY = (90, 1700)       # square metres an outline may have to be taken for a canopy
UNIT = .025
CHECKS = 14
BESIDE = 1.8                 # metres from the middle of an island to the middle of a car. src/city/petrol/index.ts has the same number


def brand_of(name):
    m = WORD.search(name)
    if not m or NOT_A_STATION.search(name):
        return None
    w = m[1].lower()
    return [b.lower() for b in BRANDS].index(SAME.get(w, w))


def frame(shape):
    """Centre, unit vectors along and across, length and width of the box around a shape."""
    r = np.array(shape.minimum_rotated_rectangle.exterior.coords)[:4]
    e, f = r[1] - r[0], r[2] - r[1]
    if np.hypot(*e) < np.hypot(*f):
        e, f = f, e
    return r.mean(0), e / np.hypot(*e), f / np.hypot(*f), np.hypot(*e), np.hypot(*f)


def find():
    """[(canopy, brand, where the brand comes from, position in the places layer or None)]"""
    buildings = layer("building", ["names", "class", "height", "num_floors"])
    shapes = [b["shape"] for b in buildings]
    tree = shapely.STRtree(shapes)
    size = lambda g: CANOPY[0] <= g.area <= CANOPY[1]
    named = [(i, brand_of(title(b))) for i, b in enumerate(buildings) if brand_of(title(b)) is not None]
    out, used = [], set()

    def add(i, brand, source):
        if i not in used and drawn(shapes[i].representative_point()):
            used.add(i)
            out.append([shapely.make_valid(shapes[i]).simplify(.15), brand, source, None])

    for i, brand in named:
        if (size(shapes[i]) or buildings[i]["class"] == "roof" and shapes[i].area > 70) and not SHOP.search(title(buildings[i])):
            add(i, brand, "osm")

    def nearest_roof(at, reach):
        near = [i for i in tree.query(at.buffer(reach), predicate="intersects") if i not in used and size(shapes[i]) and buildings[i]["class"] == "roof" and not title(buildings[i])]
        return min(near, key=lambda i: shapes[i].distance(at), default=None)

    has = lambda at, brand, reach: any(b == brand and c.distance(at) < reach for c, b, *_ in out)
    # A name on the shop or on the sign, with the canopy mapped beside it but not named
    for i, brand in named:
        at = shapes[i].centroid
        if not has(at, brand, 60) and (j := nearest_roof(at, 45)) is not None:
            add(j, brand, "osm")
    # Names from the places layer. The points can be tens of metres off, so they only name a mapped roof
    points = [p for p in layer("place", ["names", "sources", "basic_category", "addresses", "websites", "confidence"])
              if p["basic_category"] in ("gas_station", "fueling_station") and p["sources"][0]["license"] in OPEN and p["confidence"] >= .6
              and "nevc" not in str(p["websites"]) and "ATM" not in title(p) and brand_of(title(p)) is not None]
    for p in sorted(points, key=lambda p: -p["confidence"]):
        brand = brand_of(title(p))
        if not has(p["shape"], brand, 130) and (j := nearest_roof(p["shape"], 45)) is not None:
            add(j, brand, "places")
    # Some canopies are mapped as a plain building. One is taken only if the listed point lies on it, and it is as large and as square as a canopy
    for p in points:
        brand, at = brand_of(title(p)), p["shape"]
        if title(p) == BRANDS[brand] and not has(at, brand, 130):
            for i in tree.query(at.buffer(1.5), predicate="intersects"):
                g, b = shapes[i], buildings[i]
                if 400 < g.area < 1000 and g.area > .8 * g.minimum_rotated_rectangle.area and b["class"] is None and not title(b) and (b["num_floors"] or 1) == 1 and (b["height"] or 0) < 9:
                    print("canopy from a plain building:", BRANDS[brand], at.coords[0], round(g.area))
                    add(i, brand, "places")
                    break
    for c in out:
        near = [p["shape"] for p in points if brand_of(title(p)) == c[1] and p["shape"].distance(c[0]) < 60]
        c[3] = min(near, key=c[0].distance, default=None)
        # Shell publishes its own stations, so its word on a site counts for more than a name on the map
        own = [p for p in points if brand_of(title(p)) == 0 and p["sources"][0]["dataset"] in ("Uberall", "AllThePlaces") and p["shape"].distance(c[0]) < 40]
        if own and c[1] != 0 and not has(own[0]["shape"], 0, 80):
            print("brand changed to Shell at", own[0]["shape"].coords[0])
            c[1:] = [0, "places", own[0]["shape"]]
    lost = [title(p) for p in points if not has(p["shape"], brand_of(title(p)), 130)]
    print(f"{len(out)} canopies, {sum(c[2] == 'places' for c in out)} named by the places layer; {len(lost)} points without a mapped canopy: {lost}")
    return out


def main():
    found = find()
    lines, tree = roads()
    sites, xy, heading, kind, replaces = [], [], [], [], []
    cols = {k: [] for k in ("c_xy", "c_n", "u_xy", "u_n", "f_xy", "f_n", "g_xy", "g_dir", "h_xy", "h_dir", "u_car")}
    signed, space = [], Space()
    for canopy, brand, _, _ in found:
        if canopy.geom_type != "Polygon":
            canopy = max(canopy.geoms, key=lambda g: g.area)
        mid, along, across, length, width = frame(canopy)
        near = tree.query(canopy.buffer(70))
        road = min((lines[i] for i in near if not any("is_tunnel" in f["values"] for f in lines[i]["road_flags"] or [])),
                   key=lambda r: r["shape"].distance(canopy) - HALF_WIDTH[r["class"]], default=None)
        carriageway = shapely.union_all([lines[i]["shape"].buffer(HALF_WIDTH[lines[i]["class"]]) for i in near])
        # Which way the station faces: the side of the box that looks at the road
        if road is None:
            face = across
        else:
            q = np.array(road["shape"].interpolate(road["shape"].project(Point(mid))).coords[0]) - mid
            face = max((across, -across, along, -along), key=lambda v: v @ q)
        side = np.array([face[1], -face[0]])                     # to the right when looking at the road... along the road
        deep, wide = (width, length) if abs(face @ across) > .5 else (length, width)
        inside = canopy.buffer(-1.6)
        others = [o for o in drawn(canopy, 12) if o.intersection(canopy).area < .6 * o.union(canopy).area]   # all but the canopy itself
        busy = shapely.union_all([o.buffer(2.6) for o in others]) if others else Point(1e6, 1e6)
        shop = None
        if canopy.area > 700 and not any(o.distance(canopy) < 3 for o in others):
            for back in (deep / 2 - 3.6, deep / 2 - 5):
                at = mid - face * back
                r = box(-6.5, -3, 6.5, 3)
                r = affinity.translate(affinity.rotate(r, np.degrees(np.arctan2(side[1], side[0])), origin=(0, 0)), *at)
                if canopy.buffer(.5).contains(r) and not space.road(shapely.get_coordinates(r.segmentize(3)), .3).any():
                    shop = at
                    busy = shapely.union(busy, r.buffer(3.4))
                    break
        # Islands run along the road, in rows 7.6 m apart: two cars and room to open a door
        rows, per = max(1, int((deep - 3) // 7.6)), max(1, int((wide - 3) // 8.4))
        pumps = []
        for a in range(rows):
            for b in range(per):
                at = mid + face * (a - (rows - 1) / 2) * 7.6 + side * (b - (per - 1) / 2) * 8.4
                island = LineString([at - side * 2.1, at + side * 2.1])
                if inside.contains(island) and not busy.intersects(island):
                    pumps.append(at)
        # Lanes run through many stations, and no pump may stand in one
        if pumps:
            ends = np.array([[at - side * 2.1, at, at + side * 2.1] for at in pumps])
            pumps = [at for at, bad in zip(pumps, space.road(ends.reshape(-1, 2), .6).reshape(-1, 3).any(1)) if not bad]
        if not pumps and not space.road([mid - side * 2.1, mid, mid + side * 2.1], .6).any() and inside.contains(Point(mid)):
            pumps.append(mid)
        # One bit for each side of an island where a car may fill up: under the canopy, off the lanes and clear of all else
        cars = []
        for at in pumps:
            stand = [at + face * o * BESIDE for o in (1, -1)]
            fit = [LineString([p - side * 2.4, p + side * 2.4]).buffer(1, cap_style="flat") for p in stand]
            cars.append(sum(1 << k for k, r in enumerate(fit) if canopy.contains(r) and not busy.buffer(-2.4).intersects(r) and not space.road(shapely.get_coordinates(r.segmentize(1)), .2).any()))
        court = canopy.buffer(5, join_style="mitre").difference(carriageway)
        court = court.difference(shapely.union_all([o.buffer(.05) for o in others]))
        # In pieces of 10 m, so that the concrete can follow the ground
        x0, y0, x1, y1 = court.bounds if not court.is_empty else (0, 0, 0, 0)
        cells = [court.intersection(box(x, y, x + 10, y + 10)) for x in np.arange(x0, x1, 10) for y in np.arange(y0, y1, 10)]
        tri = [np.array(t.exterior.coords)[:3] for c in cells if c.area > .05 for t in shapely.constrained_delaunay_triangles(c).geoms if t.area > .01]
        # One price sign per station, on the verge at one end of the forecourt
        sign = None
        if road is not None and not any(b == brand and np.hypot(*(s - mid)) < 75 for s, b in signed):
            for reach in (wide / 2 + 3, -wide / 2 - 3, wide / 2 + 7, -wide / 2 - 7, wide / 4, -wide / 4):
                p = Point(mid + side * reach)
                q = road["shape"].interpolate(road["shape"].project(p))
                v = np.array(p.coords[0]) - np.array(q.coords[0])
                at = np.array(q.coords[0]) + v / (np.hypot(*v) or 1) * (HALF_WIDTH[road["class"]] + 3.2)
                if not drawn(Point(at).buffer(1.2)) and not carriageway.buffer(1).contains(Point(at)) and np.hypot(*(at - mid)) < 80 and not space.road(at, .9)[0]:
                    sign = at
                    break
            signed.append((mid, brand))
        rel = lambda p: np.rint((np.asarray(p, float).reshape(-1, 2) - mid) / UNIT).astype(int).ravel()
        ring = np.array(shapely.geometry.polygon.orient(canopy).exterior.coords)[:-1]
        cols["c_xy"].append(rel(ring)); cols["c_n"].append(len(ring))
        cols["u_xy"].append(rel(pumps) if pumps else []); cols["u_n"].append(len(pumps)); cols["u_car"].append(cars)
        cols["f_xy"].append(rel(np.concatenate(tri)) if tri else []); cols["f_n"].append(len(tri))
        cols["g_xy"].append(rel(sign) if sign is not None else [0, 0]); cols["g_dir"].append(sign is not None)
        cols["h_xy"].append(rel(shop) if shop is not None else [0, 0]); cols["h_dir"].append(shop is not None)
        xy.append(mid); heading.append(np.arctan2(face[0], face[1]) % (2 * np.pi)); kind.append(brand)
        replaces.append(canopy.representative_point().coords[0])
    kinds = {"c_n": "u2", "u_n": "u1", "u_car": "u1", "f_n": "u2", "g_dir": "u1", "h_dir": "u1"}
    extra = {"sites.bin": {k: (kinds.get(k, "i2"), np.concatenate(v).astype(int) if k.endswith(("_xy", "_car")) else np.array(v, int)) for k, v in cols.items()}}
    # Positions to check against: the places layer, only where the canopy and its name both came from OpenStreetMap
    checks, taken = [], []
    from common import _project
    from config import ORIGIN_E, ORIGIN_N
    for (canopy, brand, source, p), at in sorted(zip(found, xy), key=lambda t: t[1][0]):
        if source == "osm" and p is not None and all(np.hypot(p.x - t.x, p.y - t.y) > 5500 for t in taken) and len(checks) < CHECKS:
            lon, lat = _project.transform(p.x + ORIGIN_E, p.y + ORIGIN_N, direction="INVERSE")
            taken.append(p)
            checks.append(dict(name=BRANDS[brand], lat=round(lat, 5), lon=round(lon, 5), within=100, url=f"https://explore.overturemaps.org/#17/{lat:.5f}/{lon:.5f}"))
    publish("petrol", "Petrol stations", xy, heading=heading, kind=kind, items={"p_ref": ("u2", np.arange(len(xy)))}, extra=extra,
            sources=[OSM, PLACES],
            measured="where each station is, the outline of its canopy, and its brand",
            estimated="heights, pumps, price sign, shop, forecourt and the cars that fill up. A few stations have no mapped canopy and are missing",
            checks=checks, replaces=replaces)
    print({b: kind.count(i) for i, b in enumerate(BRANDS)}, "pumps", sum(cols["u_n"]), "signs", sum(cols["g_dir"]), "shops", sum(cols["h_dir"]))


if __name__ == "__main__":
    main()
