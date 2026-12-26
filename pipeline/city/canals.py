"""Concrete canals, sunk below the street. Usage, after waters.py, terrain.py and shore.py: python pipeline/city/canals.py

Only the outlines and a depth at every corner are stored. The browser cuts the opening. See docs/city/canals.md.
"""
import json

import numpy as np
import shapely

from common import data_gov, publish, scene
from shore import HABITAT, concrete, drawn
from space import Space

from build import load, name_of
from config import OVERTURE_RELEASE
from waters import published

DEPTH = 2.6                   # metres from the street to the water. An estimate: real canals differ
DRAIN = 1.3                   # the same for drains
FADE = 70                     # metres over which a canal climbs to meet a river or a lake
STEP = 12
# Programs that trace buildings from the air take pipe bridges, slabs and gates over a canal for houses
TRACED = {"Google Open Buildings", "Microsoft ML Buildings"}
HOUSE = 350                   # square metres. What is larger may be a real building beside a badly mapped canal
OVER = .4                     # share of a traced outline that must lie in the canal
# Middles of the same canals on the National Map of the Singapore Land Authority
SLA = "https://data.gov.sg/datasets/d_29f066d67df3eae91df8a42f443863c8/view"
CHECKS = [("Pelton Canal", 1.32930, 103.88505), ("Canal beside Clementi Road", 1.32686, 103.78371), ("Canal in Toa Payoh", 1.34222, 103.85366)]


def sailed():
    """Where boats may go inland. The water stays at street level there, because the boats float on it."""
    cells = []
    for name, g in published().items():
        if name != "sea":
            r, c = np.nonzero(g.m[::4, ::4] > 0)
            x, y = g.x0 + c * 4 * g.cell, g.y1 - r * 4 * g.cell
            cells.append(shapely.points(x, y))
    return shapely.STRtree(np.concatenate(cells))


def wild():
    """Mangrove, surveyed by the National Parks Board."""
    path, _ = data_gov(HABITAT, "coastal_habitat.geojson")
    out = [shapely.geometry.shape(f["geometry"]) for f in json.loads(path.read_text())["features"] if f["geometry"] and f["properties"]["HABITAT_TYPE"] == "Mangrove"]
    return shapely.make_valid(shapely.transform(shapely.force_2d(np.array(out)), lambda c: scene(c[:, 0], c[:, 1])))


def mistakes(own):
    """Points inside the traced outlines that stand in a canal. Whatever a person mapped, or gave a use or a name, stays."""
    t, g = load("building", ["class", "names", "sources", "geometry"])
    shapely.prepare(own)
    out = []
    for r, q in zip(t.to_pylist(), g):
        if q.area < HOUSE and not r["class"] and not name_of(r["names"]) and {s["dataset"] for s in r["sources"]} <= TRACED and own.intersects(q) \
                and own.intersection(q).area > OVER * q.area:
            out.append(q.representative_point().coords[0])
    # Only those that the app has. An earlier run took them away too, so do not leave out what is replaced
    space = Space(without=False)
    return np.array([p for p in out if space.built(np.array([p]))[0]])


def main():
    water = drawn()[5]
    wide, small = concrete(water)
    own = shapely.union(wide, small)
    shapely.prepare(small)
    boats, creeks = sailed(), shapely.STRtree(wild())
    parts = [p for q in (wide, small) for p in shapely.get_parts(q) if p.geom_type == "Polygon" and p.area > 60]
    parts = [p for p in parts if not len(boats.query(p, predicate="intersects")) and not len(creeks.query(p, predicate="dwithin", distance=20))]
    other = water.difference(own.buffer(.2))
    other = shapely.union_all([p for p in shapely.get_parts(other) if p.area > 40])
    shapely.prepare(other)
    xy, n, rings, sink = [], [], [], []
    for p in parts:
        p = shapely.geometry.polygon.orient(p.simplify(.4)).segmentize(STEP)
        loops = [shapely.get_coordinates(q)[:-1] for q in (p.exterior, *p.interiors)]
        rings.append(len(loops))
        most = DRAIN if small.intersection(p).area > .5 * p.area else DEPTH
        for c in loops:
            t = np.clip(shapely.distance(other, shapely.points(c)) / FADE, 0, 1)
            sink.append(most * t * t * (3 - 2 * t))
            xy.append(c)
            n.append(len(c))
    print(f"{len(parts)} canals, {sum(p.length for p in parts) / 2000:.0f} km, {sum(n)} corners")
    # Items only mark which tiles have canals and where they run: a point on the bank every 100 m
    at = np.concatenate([shapely.get_coordinates(shapely.line_interpolate_point(p.exterior, np.arange(0, p.exterior.length, 100))) for p in parts])
    # Not where a road or a building stands over the canal like a bridge
    space = Space()
    at = at[~(space.built(at) | space.road(at))]
    gone = mistakes(own)
    print(f"{len(gone)} traced outlines in canals taken away")
    publish(
        "canals", "Concrete canals", at,
        extra={"outlines.bin": {"c_xy": ("i4", np.rint(np.concatenate(xy) * 10).ravel()), "c_n": ("u2", n), "c_rings": ("u1", rings), "c_sink": ("u1", np.rint(np.concatenate(sink) * 20))}},
        sources=[dict(name="Canals and drains", publisher="OpenStreetMap contributors, through Overture Maps", url="https://overturemaps.org", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])],
        measured="where each canal and drain runs, and how wide the large ones are", estimated="how deep it lies below the street, its concrete sides, and the width of canals and drains that are mapped only as a line", stands="any", replaces=gone,
        checks=[dict(name=k, lat=a, lon=o, within=100, url=SLA) for k, a, o in CHECKS])


if __name__ == "__main__":
    main()
