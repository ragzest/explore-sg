"""Electricity substations, telecom masts and floodlight towers. Usage: python pipeline/city/utilities.py"""
import collections
import json

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import shapely

from common import ORIGIN_E, ORIGIN_N, _project, data_gov, publish, scene
from mapped import HALF_WIDTH, OSM, drawn, layer, roads
from space import Space

LANDUSE = "d_a8c3546b26712e35021f3a681d0353ae"      # Master Plan land use, only to check positions
SUBSTATION, MAST, LIGHTS = 0, 1, 2
AREA = (14, 700)        # square metres. Larger substations are tall buildings, which the base map already draws
UNIT = .025
# Heights of masts and floodlights are seldom mapped
USUAL = {MAST: 35, LIGHTS: 25}


def main():
    lines, tree = roads(tuple(HALF_WIDTH) + ("service",))
    rows = layer("infrastructure", ["class", "source_tags", "height"], lambda t: pc.is_in(t["class"], pa.array(["substation", "communication_tower", "mobile_phone_tower", "lighting"])))
    xy, heading, kind, high, ref, rings, counts, replaces, said = [], [], [], [], [], [], [], [], collections.Counter()

    def toward(p):
        line = lines[tree.nearest(p)]["shape"]
        q = line.interpolate(line.project(p))
        return np.array([q.x - p.x, q.y - p.y]) / (p.distance(q) or 1)

    seen = []
    for r in rows:
        g, c = r["shape"], r["class"]
        p = g.centroid
        if not drawn(p, 1200):
            continue
        if c == "substation":
            if g.geom_type != "Polygon" or not AREA[0] <= g.area <= AREA[1]:
                said["substation without a small outline"] += 1
                continue
            own = [o for o in drawn(g) if o.intersection(g).area > .5 * min(o.area, g.area)]
            if not own:      # In the open or below ground: there is no building to draw
                said["substation without a building"] += 1
                continue
            if any(o.area > 1.6 * g.area for o in own):
                said["substation inside a larger building"] += 1
                continue
            if any(s.intersection(g).area > .3 * g.area for s in seen):
                said["substation twice"] += 1
                continue
            seen.append(g)
            g = shapely.geometry.polygon.orient(g.simplify(.1))
            mid = np.array(g.centroid.coords[0])
            ring = np.array(g.exterior.coords)[:-1]
            # The doors are on the longest wall, or a nearly as long one that looks at the road
            e = np.roll(ring, -1, axis=0) - ring
            n = np.column_stack([e[:, 1], -e[:, 0]]) / np.hypot(*e.T)[:, None]
            f = n[np.argmax(np.hypot(*e.T) * (1.3 + n @ toward(g.centroid)))]
            for o in own:
                q = o.representative_point()
                replaces.append((q.x, q.y))
            ref.append(len(counts)); counts.append(len(ring)); rings.append(np.rint((ring - mid) / UNIT).astype(int).ravel())
            xy.append(mid); heading.append(np.arctan2(*f) % (2 * np.pi)); kind.append(SUBSTATION); high.append(0)
        else:
            k = LIGHTS if c == "lighting" else MAST
            if drawn(p, .5):
                said["mast or light on a building"] += 1
                continue
            xy.append(np.array(p.coords[0])); heading.append(np.arctan2(*toward(p)) % (2 * np.pi)); kind.append(k); high.append(min(120, r["height"] or USUAL[k])); ref.append(0)
    # A substation in a lane goes to the nearest place, up to 5 m away, where its whole outline is clear. Without one it is left out
    space, keep, turn = Space(), np.ones(len(xy), bool), np.arange(16) * np.pi / 8
    way = np.concatenate([np.zeros((1, 2)), *(np.column_stack([np.sin(turn), np.cos(turn)]) * r for r in np.arange(.5, 5.1, .5))])
    lanes = space.road(xy, 0)
    for i in [i for i, k in enumerate(kind) if k == SUBSTATION and lanes[i]]:
        shape = shapely.Polygon(rings[ref[i]].reshape(-1, 2) * UNIT).segmentize(1)
        x0, y0, x1, y1 = shape.bounds
        inner = np.stack(np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)), -1).reshape(-1, 2)
        p = np.concatenate([shapely.get_coordinates(shape), inner[shapely.contains_xy(shape, inner)]])
        at = xy[i] + way
        spots = (at[:, None] + p).reshape(-1, 2)
        ok = ~(space.road(spots) | space.built(spots, .3)).reshape(len(way), -1).any(1)
        if ok.any():
            xy[i] = at[ok.argmax()]
            said["substation moved out of a lane"] += 1
        else:
            keep[i] = False
            said["substation left out, in a lane"] += 1
    xy, heading, kind, high, ref = ([v for v, k in zip(vs, keep) if k] for vs in (xy, heading, kind, high, ref))
    # URA zones the plots of substations and other works as UTILITY. That is a second source for where they stand
    path, _ = data_gov(LANDUSE, "ura_landuse.geojson")
    plots = [shapely.transform(shapely.geometry.shape(f["geometry"]), lambda p: scene(p[:, 0], p[:, 1]))
             for f in json.loads(path.read_text())["features"] if f["geometry"] and "UTILITY" in json.dumps(f["properties"])]
    plots = [p for p in plots if p.area < 3000]
    plot_tree = shapely.STRtree(plots)
    at = [shapely.Point(p) for p, k in zip(xy, kind) if k == SUBSTATION]
    share = np.mean([len(plot_tree.query(p, predicate="dwithin", distance=30)) > 0 for p in at])
    checks = []
    for p in at:
        for i in plot_tree.query(p, predicate="intersects"):
            c = plots[i].representative_point()
            if all(c.distance(q) > 6000 for q in checks):
                checks.append(c)
    out = []
    for p in checks[:10]:
        lon, lat = _project.transform(p.x + ORIGIN_E, p.y + ORIGIN_N, direction="INVERSE")
        out.append(dict(name="URA utility plot", lat=round(lat, 5), lon=round(lon, 5), within=60, url=f"https://data.gov.sg/datasets/{LANDUSE}/view"))
    print(len(plots), "utility plots;", len(out), "checks;", f"{share:.0%} of the substations are within 30 m of one")
    publish("utilities", "Substations and masts", xy, heading=heading, kind=kind, items={"p_h": ("u1", high), "p_ref": ("u2", ref)},
            extra={"sites.bin": {"c_xy": ("i2", np.concatenate(rings)), "c_n": ("u2", counts)}}, sources=[OSM],
            measured="where each substation, mast and floodlight tower stands, and the outline of each substation",
            estimated="heights, doors, and the look of everything. Large substations are drawn as ordinary buildings",
            checks=out, replaces=replaces, stands="any")
    print(collections.Counter(kind), dict(said), "replaced", len(replaces))


if __name__ == "__main__":
    main()
