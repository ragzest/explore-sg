"""Building sites: unfinished frames, tower cranes and hoardings. Usage: python pipeline/city/sites.py

Needs data/raw/land_use.parquet from download.py, public/data/tiles and public/data/nav. See docs/city/sites.md.
"""
import datetime
import json
import re
import zlib

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import STRtree
from shapely.geometry import Polygon

from common import OUT_LAND, data_gov, open_data, publish, scene
from config import RAW, ROOT, TILE_M
from container import unpack
from nearroads import Roads, carriageways
from tanks import DATA, rings

FRAME, HOARDING, CRANE = range(3)
FLOOR = 3.3
TALL = 15                    # a site counts as a building project from here on
STALE = "2022"               # nobody has touched these outlines since, so the work is probably done
FENCED = 200_000             # larger areas are reclaimed land and airfields, not one builder's yard
# Styles of styles.py that can be a mapped plan of something unfinished. HDB blocks with a record exist, so 1 to 4 are not here
PLANNED = {0, 5, 6, 7, 8, 9, 11, 12, 13, 18}
SALES = "d_0e2b42f98535686282031a42c9c7b05a"
# Share of the frame that stands, where the builder says how far it is. Rounded from the stage, not a measurement
KNOWN = {
    "8 Shenton Way": .35,    # raft foundation poured in January 2025, completion 2028 (Pan-United, March 2025)
    "Newport Plaza": .9,     # structure and finishing under way, completion end of 2027 (CDL, September 2026)
    "Zyon Grand": .06,       # foundations and first concrete frame, completion 2030 (CDL, 2026)
}


def progress(name, awarded, today):
    """How much of the frame stands, from 0 to 1. An estimate: nobody publishes this."""
    luck = zlib.crc32(name.encode()) % 1000 / 1000
    if name in KNOWN:
        return KNOWN[name]
    if awarded:
        # Private projects start their frame about two years after the land sale and top out two years later
        months = (today - awarded).days / 30.4
        return float(np.clip((months - 26) / 24 + (luck - .5) * .1, .05, .95))
    return .3 + .6 * luck


def polygons(g):
    return [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 40]


def main():
    config = (ROOT / "pipeline" / "config.py").read_text()
    release = re.search(r"\d{4}-\d\d-\d\d", config.split("OVERTURE_RELEASE")[1])[0]
    today = datetime.date.fromisoformat(release)
    _, ov = unpack(OUT_LAND.read_bytes())
    land = shapely.union_all(shapely.make_valid([Polygon(r) for r, k in zip(rings(ov, "a", 1), ov["a_kind"]) if k == 0]))
    shapely.prepare(land)

    path, sold_on = data_gov(SALES, "ura_sale_sites.geojson")
    sales = []
    for f in json.loads(path.read_text())["features"]:
        when = f["properties"].get("DATE_AWARD")
        if f["geometry"] and when and when >= "2020":
            g = shapely.transform(shapely.from_geojson(json.dumps(f["geometry"])), lambda c: scene(c[:, 0], c[:, 1]))
            sales.append((shapely.make_valid(shapely.force_2d(g)), datetime.datetime.strptime(when, "%Y%m%d").date()))
    sale_tree = STRtree([s[0] for s in sales])

    built, info = [], []
    for i, (tx, ty, *_) in enumerate(json.loads((DATA / "index.json").read_text())["tiles"]):
        _, s = unpack((DATA / "tiles" / f"{i}.bin").read_bytes())
        for k, ring in enumerate(rings(s, "b", .1, ((tx + .5) * TILE_M, (ty + .5) * TILE_M))):
            built.append(shapely.make_valid(Polygon(ring)))
            info.append((s["b_top"][k] / 10, int(s["b_style"][k])))
    tree, area = STRtree(built), shapely.area(built)

    sites = []
    for r in pq.read_table(RAW / "land_use.parquet", columns=["class", "names", "geometry", "sources"]).to_pylist():
        if r["class"] != "construction" or max((q["update_time"] or "" for q in r["sources"]), default="") < STALE:
            continue
        g = shapely.make_valid(shapely.transform(shapely.from_wkb(r["geometry"]), lambda c: scene(c[:, 0], c[:, 1])))
        if polygons(g) and land.contains(g.centroid):
            sites.append((g, (r["names"] or {}).get("primary") or f"{g.centroid.x:.0f} {g.centroid.y:.0f}"))
    sites.sort(key=lambda s: (-s[0].area, s[1]))

    xy, kind, heading, ref, tall, size, tone, frames, gone = [], [], [], [], [], [], [], [], set()

    def add(k, at, h=0., r=0, t=0., w=0., c=0):
        xy.append(at), kind.append(k), heading.append(h % (2 * np.pi)), ref.append(r), tall.append(t), size.append(w), tone.append(c)

    for g, name in sites:
        inside = [j for j in tree.query(g, predicate="intersects") if j not in gone and info[j][1] in PLANNED and built[j].intersection(g).area > .8 * area[j]]
        colour = zlib.crc32(name.encode())
        if g.area > FENCED or max((info[j][0] for j in inside), default=0) < TALL:
            continue
        gone.update(inside)
        awarded = [sales[j][1] for j in sale_tree.query(g, predicate="intersects") if sales[j][0].intersection(g).area > .4 * g.area]
        share, taken = progress(name, max(awarded, default=None), today), shapely.Point()
        # Parts of one building overlap on the map, so the tallest takes its ground first
        for j in sorted(inside, key=lambda j: (-info[j][0], j)):
            top = info[j][0]
            for p in polygons(shapely.make_valid(built[j].difference(taken).simplify(.7)).buffer(-.6, join_style="mitre").buffer(.6, join_style="mitre")):
                floors = max(1, round(top / FLOOR))
                done = max(1, min(floors, round(max(floors * share, min(floors, 2)))))
                ring = shapely.get_coordinates(shapely.geometry.polygon.orient(p).exterior)[:-1]
                mid = p.representative_point()
                add(FRAME, (mid.x, mid.y), r=len(frames), t=done * FLOOR, c=colour % 251)
                # The core behind the floors, with fewer corners. It never reaches past the outline
                shapes = next(q for inset, loose in ((1.2, 1.1), (.3, .2), (0, 0)) if (q := polygons(p.buffer(-inset, join_style="mitre").simplify(loose))))
                core = shapely.get_coordinates(shapely.geometry.polygon.orient(max(shapes, key=lambda q: q.area)).exterior)[:-1]
                frames.append((ring - (mid.x, mid.y), done, floors, (mid.x, mid.y), core - (mid.x, mid.y)))
                if top > 25 and p.area > 250:
                    # The crane stands just outside the long side, taller than what is built
                    d = np.roll(ring, -1, 0) - ring
                    e = int(np.hypot(*d.T).argmax())
                    out = np.array([d[e][1], -d[e][0]]) / np.hypot(*d[e])
                    at = ring[e] + d[e] * .3 + out * 3.2
                    if not any(kind[q] == CRANE and np.hypot(*(np.array(xy[q]) - at)) < 60 for q in range(len(xy) - 1, max(-1, len(xy) - 60), -1)):
                        add(CRANE, tuple(at), h=(colour % 97) / 97 * 2 * np.pi + len(frames), t=done * FLOOR + 14 + colour % 5, w=min(12., 6 + p.area / 200), c=colour % 251)
            taken = shapely.union(taken, built[j])
    projects = sum(1 for n, k in enumerate(kind) if k == FRAME)

    # Hoardings along the edge of every site, left open where a road or a building that still stands is in the way
    roads = Roads()
    stands = STRtree([b for j, b in enumerate(built) if j not in gone])
    pieces = []
    for g, name in sites:
        if not 300 < g.area < FENCED:
            continue
        colour = zlib.crc32(name.encode()) % 251
        for p in polygons(g.buffer(-.4)):
            edge = shapely.geometry.polygon.orient(p.simplify(.5)).exterior.coords
            for a, b in zip(edge, edge[1:]):
                a, b = np.array(a), np.array(b)
                n = max(1, int(np.ceil(np.hypot(*(b - a)) / 12)))
                for q in range(n):
                    c, d = a + (b - a) * q / n, a + (b - a) * (q + 1) / n
                    if np.hypot(*(d - c)) > .6:
                        pieces.append((c, d, colour))
    lines = shapely.linestrings([(c, d) for c, d, _ in pieces])
    bad = np.zeros(len(lines), bool)
    bad[roads.tree.query(lines, predicate="dwithin", distance=4.5)[0]] = True
    # Some roads are not in the network but are drawn, so test the carriageway itself as well
    where = shapely.get_coordinates(shapely.centroid(lines))
    for mid, road in carriageways():
        near = np.flatnonzero((np.abs(where - mid) < TILE_M / 2 + 20).all(1))
        if len(road) and len(near):
            bad[near[STRtree(road).query(lines[near], predicate="dwithin", distance=.4)[0]]] = True
    bad[stands.query(lines, predicate="intersects")[0]] = True
    bad |= ~shapely.contains(land, lines)
    # Neighbouring sites share an edge: one fence is enough
    mids = shapely.centroid(lines)
    twins = STRtree(mids).query(mids, predicate="dwithin", distance=1.5)
    bad[twins[0][twins[1] < twins[0]]] = True
    for (c, d, colour), no in zip(pieces, bad):
        if not no:
            v = d - c
            add(HOARDING, tuple((c + d) / 2), h=np.arctan2(v[1], -v[0]), w=float(np.hypot(*v)), c=colour)

    points = np.concatenate([f[0] for f in frames])
    replaces = [built[j].representative_point().coords[0] for j in sorted(gone)]
    publish(
        "sites", "Building sites", np.array(xy), kind=kind, heading=heading,
        items={"p_ref": ("u2", np.array(ref)), "p_tall": ("u2", np.rint(np.array(tall) * 10)), "p_size": ("u1", np.rint(np.array(size) * 20)), "p_tone": ("u1", np.array(tone))},
        extra={"frames.bin": {"f_n": ("u2", np.array([len(f[0]) for f in frames])), "f_xy": ("i2", np.rint(points / .025).ravel()),
                              "c_n": ("u2", np.array([len(f[4]) for f in frames])), "c_xy": ("i2", np.rint(np.concatenate([f[4] for f in frames]) / .025).ravel()),
                              "f_at": ("i4", np.rint(np.array([f[3] for f in frames]) * 10).ravel()), "f_done": ("u1", np.array([f[1] for f in frames])), "f_all": ("u1", np.array([f[2] for f in frames]))}},
        sources=[dict(name="OpenStreetMap construction sites, through Overture Maps", publisher="OpenStreetMap contributors",
                      url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=release),
                 open_data("URA Sale Sites", "Urban Redevelopment Authority", SALES, sold_on)],
        measured="which plots are being built on, their edges, and the outlines of the planned buildings",
        estimated="how far each building is, from the date the land was sold where that is known; cranes, nets and hoardings",
        checks=PLACES, replaces=replaces)
    print(np.bincount(kind), "frames, hoardings, cranes;", projects, "frames;", len(gone), "mapped buildings replaced")


# Middle of plots in URA's own record of land sales
SEEN = f"https://data.gov.sg/datasets/{SALES}/view"
PLACES = [dict(name=n, lat=lat, lon=lon, within=120, url=SEEN) for n, lat, lon in [
    ("Zyon Grand (Zion Road Parcel A)", 1.29054, 103.83375), ("Promenade Peak (Zion Road Parcel B)", 1.29151, 103.83318),
    ("One Marina Gardens (Marina Gardens Lane)", 1.27578, 103.86294), ("Penrith (Margaret Drive)", 1.29590, 103.80873),
    ("Skye at Holland (Holland Drive)", 1.31216, 103.79287)]]

if __name__ == "__main__":
    main()
