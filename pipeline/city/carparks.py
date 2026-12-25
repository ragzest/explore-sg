"""HDB surface car parks: the asphalt between the blocks, and the parking lots on it. Usage: python pipeline/city/carparks.py

Needs building, segment and infrastructure.parquet from pipeline/download.py, and the finished trees part: no lot is painted where a tree stands.
"""
import csv
import json

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import STRtree

from common import RAW, TILE_M, data_gov, open_data, publish, scene
from config import OVERTURE_RELEASE
from space import Space, items

KERBS, BLOCKS, REGISTER = "d_7e8ecc485c30c0f22eb323f02b9075f1", "d_16b157c52ed637edd6ba1232e026258d", "d_23f946fa557947f93a8043bbef41dd09"
GAP = 16                    # metres: an opening in a kerb line that is still an entrance
LOT_W, LOT_L = 2.4, 4.8     # the usual size of a car parking lot in Singapore
TRUNK = .3                  # metres between the middle of a tree and a painted lot
AISLE = 5.6                 # metres that must stay clear in front of a lot
UNIT = .05                  # metres per step in the outlines
HDB_NEAR = 45               # metres from an HDB building: further out, a mapped car park belongs to somebody else

# HDB Carpark Information, a separate list with one point per car park
PLACES = [("T72, Tampines Street 41", 1.35809, 103.94561), ("Y1, Yishun Avenue 5", 1.43094, 103.82747), ("W100, Woodlands Drive 16", 1.4287, 103.79224),
          ("JSR2, Jurong West Central 1", 1.34328, 103.70493), ("TP10, Lorong 5 Toa Payoh", 1.33492, 103.85359)]


def shapes(path):
    f = [json.dumps(x["geometry"]) for x in json.loads(path.read_text())["features"] if x["geometry"]]
    return shapely.transform(shapely.force_2d(shapely.from_geojson(f)), lambda c: scene(*c.T))


def overture(name, kind=None):
    t = pq.read_table(RAW / f"{name}.parquet", columns=["geometry"], filters=kind and [("class", "=", kind)])
    return shapely.transform(shapely.force_2d(shapely.from_wkb(t["geometry"].to_pylist())), lambda c: scene(*c.T))


def close(kerbs):
    """HDB draws kerbs as loose lines that stop at entrances. Joins each loose end to its nearest free one, then finds the faces."""
    lines = shapely.get_parts(shapely.line_merge(shapely.set_precision(shapely.union_all(shapely.get_parts(kerbs)), .02)))
    loose = lines[~shapely.is_closed(lines)]
    ends = shapely.get_coordinates(np.concatenate([shapely.get_point(loose, 0), shapely.get_point(loose, -1)]))
    own = np.tile(np.arange(len(loose)), 2)
    a, b = STRtree(shapely.points(ends)).query(shapely.points(ends), predicate="dwithin", distance=GAP)
    a, b = a[a < b], b[a < b]
    far = np.hypot(*(ends[a] - ends[b]).T)
    tree, used, joins = STRtree(lines), set(), []
    for i in np.argsort(far, kind="stable"):
        p, q = ends[a[i]], ends[b[i]]
        if a[i] in used or b[i] in used or far[i] < .03 or (own[a[i]] == own[b[i]] and loose[own[a[i]]].length < 2 * far[i]):
            continue
        if len(tree.query(shapely.LineString([p + (q - p) * .02, q + (p - q) * .02]), predicate="intersects")):
            continue
        used |= {a[i], b[i]}
        joins.append(shapely.LineString([p, q]))
    return shapely.get_parts(shapely.polygonize([shapely.union_all(np.concatenate([lines, joins]))]))


def within(faces, things, measure):
    """Total length or area of some things inside each face."""
    a, b = STRtree(faces).query(things, predicate="intersects")
    out = np.zeros(len(faces))
    np.add.at(out, b, measure(shapely.intersection(things[a], faces[b])))
    return out


def surfaces(kerbs, drives, mapped, hdb):
    faces = close(kerbs)
    area = shapely.area(faces)
    faces, area = faces[area > 60], area[area > 60]
    merged = shapely.get_parts(shapely.union_all(shapely.make_valid(mapped)))
    driven = within(faces, drives, shapely.length) > .35 * np.sqrt(area)
    parked = within(faces, merged, shapely.area) > .5 * area
    built = within(faces, hdb, shapely.area) > .15 * area
    faces = faces[(driven | parked) & ~built & (area < 20000)]
    # Newer estates have mapped car parks that HDB's kerb file does not know yet
    near = np.unique(STRtree(hdb).query(merged, predicate="dwithin", distance=HDB_NEAR)[0])
    extra = merged[near]
    extra = extra[(within(extra, faces, shapely.area) < .2 * shapely.area(extra)) & (within(extra, hdb, shapely.area) < .1 * shapely.area(extra))
                  & (shapely.area(extra) > 60) & (shapely.area(extra) < 20000)]
    out = shapely.simplify(np.concatenate([faces, extra]), .12)
    return out[shapely.is_valid(out) & (shapely.get_type_id(out) == 3)], len(faces), len(extra)


def clear(areas):
    """Takes the buildings that the app draws out of the surfaces. One that is mostly building is a multi-storey car park, not an open one."""
    space, tiles = Space(without=False), {tuple(t) for c in (shapely.bounds(areas)[:, :2], shapely.bounds(areas)[:, 2:]) for t in np.floor(c / TILE_M).astype(int).tolist()}
    around = {(x + i, y + j) for x, y in tiles for i in (-1, 0, 1) for j in (-1, 0, 1)}
    walls = np.concatenate([space._buildings(t) for t in sorted(around)])
    tree, out = STRtree(walls), []
    for a in areas:
        near = tree.query(a, predicate="intersects")
        if len(near):
            whole, a = a.area, shapely.difference(a, shapely.buffer(shapely.union_all(walls[near]), .3, join_style="mitre"))
            if a.area < .5 * whole:
                continue
            # Slivers between a kerb and a wall go too
            a = shapely.simplify(shapely.buffer(shapely.buffer(a, -.6, join_style="mitre"), .6, join_style="mitre"), .12)
        out += [p for p in shapely.get_parts(a) if p.area > 60 and p.is_valid and shapely.get_type_id(p) == 3]
    return np.array(out), walls


def rows(area, drives, walls, trunks):
    """Lots along the straight kerbs: (x, y, heading into the aisle, how many). Only where a car could really turn in."""
    inside = shapely.buffer(area, .12)
    shapely.prepare(inside)
    out, taken, edges = [], [], []
    for k, ring in enumerate([area.exterior, *area.interiors]):
        c = shapely.get_coordinates(shapely.simplify(ring, .35))
        if shapely.is_ccw(ring) != (k == 0):
            c = c[::-1]             # keep the asphalt on the left
        edges += list(zip(c[:-1], c[1:]))
    edges.sort(key=lambda e: -np.hypot(*(e[1] - e[0])))
    for p, q in edges:
        long = np.hypot(*(q - p))
        if long < 2 * LOT_W:
            break
        d = (q - p) / long
        n = np.array([-d[1], d[0]])
        k = int((long - .3) / LOT_W)
        first = p + d * ((long - k * LOT_W) / 2)
        at = first + np.outer((np.arange(k) + .5) * LOT_W, d)

        def slab(w, z0, z1):
            c = np.stack([at - d * w + n * z0, at + d * w + n * z0, at + d * w + n * z1, at - d * w + n * z1], 1)
            return shapely.polygons(c)
        lot = slab(LOT_W / 2 - .02, 0, LOT_L)
        ok = shapely.contains(inside, slab(LOT_W / 2 - .1, .15, LOT_L + AISLE)) & ~shapely.intersects(drives, slab(LOT_W / 2, .2, LOT_L + .6))
        ok &= ~shapely.intersects(walls, lot) & ~shapely.dwithin(trunks, lot, TRUNK)
        if taken:
            ok &= ~shapely.intersects(shapely.union_all(taken), slab(LOT_W / 2 - .05, .1, LOT_L + AISLE - .5))
        run = np.flatnonzero(np.diff(np.concatenate([[0], ok.astype(int), [0]])))
        for a, b in zip(run[::2], run[1::2]):
            if b - a < 2:
                continue
            start = first + d * a * LOT_W
            out.append((*start, np.arctan2(n[0], n[1]) % (2 * np.pi), b - a))
            taken.append(shapely.union_all(lot[a:b]))
    return out


def mouths(area, drives):
    """Where a drive crosses the edge: no kerb there."""
    return shapely.get_coordinates(shapely.intersection(area.boundary, drives))


def main():
    kerb_path, kerb_date = data_gov(KERBS, "hdb_carpark_lines.geojson")
    block_path, block_date = data_gov(BLOCKS, "hdb_existing.geojson")
    list_path, list_date = data_gov(REGISTER, "hdb_carpark.csv")
    kerbs, hdb = shapes(kerb_path), shapely.make_valid(shapes(block_path))
    drives = overture("segment", "service")
    mapped = overture("infrastructure", "parking")
    mapped = mapped[shapely.get_dimensions(mapped) == 2]
    areas, official, extra = surfaces(kerbs, drives, mapped, hdb)
    print(f"{official} car park surfaces from HDB kerbs, {extra} more from OpenStreetMap, {shapely.area(areas).sum() / 1e4:.0f} ha")

    before = shapely.area(areas).sum()
    areas, drawn = clear(areas)
    print(f"{len(areas)} left after taking out buildings, {(before - shapely.area(areas).sum()) / 1e4:.1f} ha less")
    walls = np.concatenate([hdb, drawn, shapely.make_valid(overture("building"))])
    drive_tree, wall_tree, none = STRtree(drives), STRtree(walls), shapely.Point(1e7, 1e7)
    trees = shapely.points(items("trees")[0])
    tree_tree = STRtree(trees)
    lots, open_ = [], []
    for a in areas:
        near = shapely.union_all(drives[drive_tree.query(a)]) if len(drive_tree.query(a)) else none
        wall = shapely.union_all(walls[wall_tree.query(a)]) if len(wall_tree.query(a)) else none
        lots.append(rows(a, near, wall, shapely.multipoints(trees[tree_tree.query(a, predicate="intersects")])))
        open_.append(mouths(a, near))
    count = sum(r[3] for l in lots for r in l)

    # How well do these agree with HDB's own list of car parks, which has one point each?
    listed = [r for r in csv.DictReader(list_path.open()) if r["car_park_type"] == "SURFACE CAR PARK"]
    point = shapely.points([(float(r["x_coord"]) - 28000, float(r["y_coord"]) - 38000) for r in listed])
    gap = shapely.distance(shapely.union_all(areas), point)
    print(f"{count} lots. Of {len(listed)} listed surface car parks {np.mean(gap < 30):.1%} have a surface within 30 m, {np.mean(gap < 100):.1%} within 100 m")

    xy = shapely.get_coordinates(shapely.point_on_surface(areas))
    tile = np.floor(xy / TILE_M).astype(int)
    files, index = {}, np.zeros(len(areas), int)
    for t in np.unique(tile, axis=0):
        i = np.flatnonzero((tile == t).all(1))
        index[i] = np.arange(len(i))
        mid = (t + .5) * TILE_M
        rings = [[a.exterior, *a.interiors] for a in areas[i]]
        w = [(k, *r) for k, j in enumerate(i) for r in lots[j]]
        w = np.array(w, float).reshape(-1, 5)
        gaps = np.array([(k, *p) for k, j in enumerate(i) for p in open_[j]], float).reshape(-1, 3)
        files[f"a{t[0]}_{t[1]}.bin"] = {
            "s_rings": ("u1", [len(r) for r in rings]), "s_n": ("u2", [len(r.coords) - 1 for l in rings for r in l]),
            "s_xy": ("i2", np.rint((np.concatenate([shapely.get_coordinates(r)[:-1] for l in rings for r in l]) - mid) / UNIT).ravel()),
            "w_of": ("u2", w[:, 0]), "w_xy": ("i2", np.rint((w[:, 1:3] - mid) / UNIT).ravel()),
            "w_dir": ("u2", np.rint(w[:, 3] / (2 * np.pi) * 65536) % 65536), "w_n": ("u1", np.minimum(w[:, 4], 255)),
            "o_of": ("u2", gaps[:, 0]), "o_xy": ("i2", np.rint((gaps[:, 1:] - mid) / UNIT).ravel())}
    publish(
        "carparks", "HDB car parks", xy, items={"p_id": ("u2", index)}, extra=files,
        sources=[open_data("HDB Car Park Lines", "Housing & Development Board", KERBS, kerb_date),
                 open_data("HDB Existing Building", "Housing & Development Board", BLOCKS, block_date),
                 open_data("HDB Carpark Information", "Housing & Development Board", REGISTER, list_date),
                 dict(name="Service roads and car parks, OpenStreetMap through Overture Maps", publisher="OpenStreetMap contributors",
                      url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=OVERTURE_RELEASE.split(".")[0])],
        measured="the kerbs around each open-air car park",
        estimated="where the lots are painted, and which of them have a car in them",
        checks=[dict(name=n, lat=lat, lon=lon, within=120, url=f"https://data.gov.sg/datasets/{REGISTER}/view") for n, lat, lon in PLACES])

if __name__ == "__main__":
    main()
