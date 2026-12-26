"""Running tracks, and football fields with their lines and goals. Usage: python pipeline/city/fields.py

The outlines are on the map: OpenStreetMap has most tracks and fields of schools, stadiums and parks. Courts and small pitches with a hard
floor belong to play.py. Needs land_use.parquet from pipeline/download.py and the building tiles and streets. See docs/city/fields.md.
"""
import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import STRtree

from common import RAW, publish, scene
from gardens import turn_rest
from mapped import OSM
from fences import land
from placement import asphalt, base

TRACK, FIELD = 0, 1                 # p_kind
STEP = .05                          # metres per unit in rings.bin and of a field's sides
LANE = 1.22                         # World Athletics
SPORTS = {"soccer", "football", "rugby", "rugby_league", "rugby_union", "american_football", "multi"}
LEAST_M2, INSIDE = 900, 1.          # smaller fields are courts, see play.py. The lines keep this far inside the outline


def outline(g, tags):
    """The outer edge of a running track, as a ring against the clock, and how many lanes it has. Or None."""
    lanes = int(tags["lanes"]) if tags.get("lanes", "").isdigit() else 0
    if g.geom_type == "LineString":
        if not g.is_ring:
            return None
        ring, lanes = shapely.Polygon(g), lanes or (6 if g.length > 300 else 4)
        ring = ring.buffer(lanes * LANE / 2)                        # a line is taken for the middle of the lanes
    elif g.geom_type == "Polygon" and g.interiors:
        hole = max(g.interiors, key=lambda r: r.length)
        wide = (shapely.Polygon(g.exterior).area - shapely.Polygon(hole).area) / ((g.exterior.length + hole.length) / 2)
        ring, lanes = shapely.Polygon(g.exterior), max(1, round(wide / LANE))
    elif g.geom_type == "Polygon":
        ring, lanes = shapely.Polygon(g.exterior), lanes or (8 if g.length > 400 else 6 if g.length > 280 else 4)
    else:
        return None
    # Two straights and two bends: a running path that winds through a park is no track
    hull = ring.convex_hull
    if not 120 < ring.length < 560 or ring.area < .93 * hull.area or not 1 <= lanes <= 10:
        return None
    # Bends are often mapped with a handful of points. Real ones are half circles, so the corners are rounded as far as the width allows
    c = shapely.get_coordinates(shapely.oriented_envelope(ring))
    bend = .4 * min(np.hypot(*(c[1] - c[0])), np.hypot(*(c[2] - c[1])))
    ring = ring.buffer(-bend).buffer(bend, quad_segs=12).simplify(.08)
    if ring.is_empty or ring.geom_type != "Polygon":
        return None
    return shapely.geometry.polygon.orient(ring).exterior.segmentize(6), lanes


def field(g):
    """(x, y, heading, across, along) of a field, or None if its outline is no rectangle."""
    c = shapely.get_coordinates(shapely.oriented_envelope(g))
    sides = [c[1] - c[0], c[2] - c[1]]
    u, v = sorted(sides, key=lambda s: np.hypot(*s))
    across, along = np.hypot(*u) - 2 * INSIDE, np.hypot(*v) - 2 * INSIDE
    if g.area < .9 * np.hypot(*u) * np.hypot(*v) or along > 2.1 * across or along > 125 or across < 18:
        return None
    return (*c[:4].mean(0), np.arctan2(*v) % np.pi, across, along)


def main():
    t = pq.read_table(RAW / "land_use.parquet", columns=["id", "class", "geometry", "source_tags"], filters=[("class", "in", ["pitch", "track"])]).sort_by("id")
    shape = shapely.transform(shapely.force_2d(shapely.from_wkb(t["geometry"].to_pylist())), lambda c: scene(*c.T))
    tags, sort = [dict(x or []) for x in t["source_tags"].to_pylist()], t["class"].to_pylist()
    b, _ = base()
    solid = STRtree(b["geom"][b["base"] < 6])
    road, ours = STRtree(asphalt()), land()
    shapely.prepare(ours)

    def covered(g, tree):
        hit = tree.query(g, predicate="intersects")
        return shapely.union_all(shapely.make_valid(tree.geometries[hit])).intersection(g).area if len(hit) else 0

    rows, rings, seen = [], [], []
    for g, tag, kind in zip(shape, tags, sort):
        if not ours.contains(g.centroid):
            continue
        sport = set(tag.get("sport", "").split(";"))
        if kind == "track" and (sport & {"running", "athletics"}) and (got := outline(g, tag)):
            ring, lanes = got
            band = shapely.Polygon(ring).difference(shapely.Polygon(ring).buffer(-lanes * LANE))
            if covered(band, solid) > 5 or covered(band, road) > 5 or any(band.intersects(s) for s in seen):
                continue
            seen.append(band)
            mid = np.array(shapely.Polygon(ring).centroid.coords[0])
            rows.append((*mid, 0, TRACK, len(rings), lanes))
            rings.append(np.rint((np.array(ring.coords)[:-1] - mid) / STEP).astype(int))
        elif kind == "pitch" and g.geom_type == "Polygon" and g.area > LEAST_M2 and sport & SPORTS and tag.get("surface") not in ("concrete", "asphalt", "tartan"):
            if (got := field(g)) and covered(g, solid) < 2 and covered(g, road) < 2:
                x, y, heading, across, along = got
                rows.append((x, y, heading, FIELD, across / STEP, along / STEP))
    r = np.array(rows, float)
    print((r[:, 3] == TRACK).sum(), "running tracks,", (r[:, 3] == FIELD).sum(), "football fields")
    way = np.column_stack([np.sin(r[:, 2]), np.cos(r[:, 2])])
    publish("fields", "Running tracks and football fields", r[:, :2], heading=r[:, 2], kind=r[:, 3].astype(int),
            items={"c_a": ("u2", np.rint(r[:, 4]).astype(int)), "c_b": ("u2", np.rint(r[:, 5]).astype(int)), "p_turn": ("i2", turn_rest(way))},
            extra={"rings.bin": {"r_n": ("u2", [len(q) for q in rings]), "r_xy": ("i2", np.concatenate(rings).ravel())}},
            sources=[OSM], measured="where each track and field lies, its outline, and the sport",
            estimated="the number of lanes where it is not on the map, the lines inside the fields, their goals, and all colours",
            checks=[dict(name=n, lat=la, lon=lo, within=m, url=u) for n, la, lo, m, u in CHECKS])


PLOTS = "https://data.gov.sg/datasets/d_a8c3546b26712e35021f3a681d0353ae/view"
CHECKS = [("Raffles Institution, plot in URA's Master Plan", 1.34562, 103.83984, 300, PLOTS), ("Keming Primary School, plot in URA's Master Plan", 1.34520, 103.75629, 300, PLOTS),
          ("Bedok South Secondary School, plot in URA's Master Plan", 1.32535, 103.95098, 300, PLOTS)]

if __name__ == "__main__":
    main()
