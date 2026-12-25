"""Quay cranes, container yards and ships at berth. Usage, after download.py and build.py: python pipeline/city/ports.py

The satellite height map of June 2023 shows cranes and ships along the quays as tall spots, which is where they are put.
Then run pipeline/waters.py, so that boats keep clear of the ships. See docs/city/ports.md.
"""
import numpy as np
import rasterio
import rasterio.features
import scipy.ndimage as ndi
import shapely

from common import publish
from shore import drawn

from build import load, name_of
from config import ORIGIN_E, ORIGIN_N, OVERTURE_RELEASE, RAW

# Keep in step with src/city/ports/index.ts
CRANE, GANTRY, STACK, CONTAINER_SHIP, BULK_SHIP = range(1, 6)
# Ports that move containers, whose whole yard is filled between the mapped lanes. Elsewhere only where the satellite saw something
FULL = {"Pasir Panjang Container Terminal", "Brani Terminal", "Keppel Terminal"}
PORTS = FULL | {"Pasir Panjang Terminal", "Tuas Mega Port", "Jurong Port", "PSA Jurong Island Terminal (JIT)"}
CRANE_GAP, CRANE_IN = 42, 19          # metres between cranes, and from the quay edge to the middle of one
TALL = 16                             # metres. Lower things on the quay are sheds and boxes
BAY, ROW = 13.2, 2.75                 # a forty-foot container with its gap
SHIPS = {CONTAINER_SHIP: (140, 21), BULK_SHIP: (100, 16)}        # half length and half beam, as in src/travel/ships.ts
CHECKS = [("Pasir Panjang Terminal 2", 1.2770, 103.7840), ("Brani Terminal", 1.2590, 103.8345), ("Keppel Terminal", 1.2690, 103.8390),
          ("Tuas Port, finger 1", 1.2480, 103.6200), ("Jurong Port", 1.3080, 103.7190)]


class Heights:
    def __init__(self):
        self.f = rasterio.open(RAW / "satellite_heights.tif")
        h, p = self.f.read()
        self.h = ndi.maximum_filter(np.where(p > 8, h / 2, 0), 3)      # metres, wherever it may be something at all
        self.low = ndi.uniform_filter(h / 2 * (p > 1), 7)

    def at(self, a, x, y):
        c, r = ~self.f.transform * (np.asarray(x) + ORIGIN_E, np.asarray(y) + ORIGIN_N)
        r, c = np.asarray(r).astype(int), np.asarray(c).astype(int)
        ok = (r >= 0) & (c >= 0) & (r < a.shape[0]) & (c < a.shape[1])
        return np.where(ok, a[np.clip(r, 0, a.shape[0] - 1), np.clip(c, 0, a.shape[1] - 1)], 0)


def slab(x, y, heading, length, width):
    f, s = np.array([np.sin(heading), np.cos(heading)]) * length / 2, np.array([np.cos(heading), -np.sin(heading)]) * width / 2
    m = np.array([x, y])
    return shapely.Polygon([m + f + s, m + f - s, m - f - s, m - f + s])

TRACED = {"Google Open Buildings", "Microsoft ML Buildings"}


def quays(land, port):
    """Straight waterfronts of a port as (start, end), with the water on the right."""
    for p in shapely.get_parts(shapely.clip_by_rect(land, *port.buffer(200).bounds)):
        if p.geom_type != "Polygon":
            continue
        frame = shapely.box(*port.buffer(200).bounds).exterior.buffer(1)
        for ring in (shapely.geometry.polygon.orient(p.simplify(4)).exterior,):
            c = shapely.get_coordinates(ring)
            for a, b in zip(c[:-1], c[1:]):
                line = shapely.LineString([a, b])
                if line.length > 150 and line.interpolate(.5, normalized=True).distance(port) < 70 and not frame.contains(line):
                    yield a, b


def main():
    rng = np.random.default_rng(8)
    sky, ground = Heights(), drawn()
    land = ground[0].difference(ground[5])
    t, g = load("land_use", ["class", "names", "geometry"])
    ports = {}
    for r, q in zip(t.to_pylist(), g):
        if name_of(r["names"]) in PORTS:
            ports[name_of(r["names"])] = shapely.make_valid(q)
    assert ports.keys() == PORTS, PORTS - ports.keys()
    area = shapely.union_all(list(ports.values()))
    t, g = load("segment", ["subtype", "class", "geometry"])
    near = shapely.intersects(g, area)
    roads = shapely.union_all([q.buffer(5.5 if r["class"] in ("service", "unclassified") else 8, cap_style="flat") for r, q, o in zip(t.to_pylist(), g, near) if o and r["subtype"] == "road"])
    t, g = load("building", ["class", "height", "num_floors", "names", "sources", "geometry"])
    near = shapely.intersects(g, area)
    houses = [(q, r["names"] or r["num_floors"] or r["class"] or (r["sources"][0]["dataset"] == "OpenStreetMap" and r["height"]), r["sources"][0]["dataset"]) for r, q, o in zip(t.to_pylist(), g, near) if o]

    items, ships, aprons, used = [], [], [], []
    for name, port in ports.items():
        for a, b in quays(land, port):
            size = np.hypot(*(b - a))
            u = (b - a) / size
            sea = np.array([u[1], -u[0]])
            face = np.arctan2(sea[0], sea[1]) % (2 * np.pi)
            q = shapely.LineString([a, b])
            if any(q.buffer(20).contains(o) or o.buffer(20).contains(q) for o in used):      # two ports share a quay
                continue
            used.append(q)
            aprons.append(shapely.Polygon([a + sea * 45, b + sea * 45, b - sea * 62, a - sea * 62]))
            s = np.arange(4, size - 4, 4.0)
            # Tall things on the apron, and over the water where the boom or a ship is
            inland = np.max([sky.at(sky.h, *(a + u * s[:, None] - sea * d).T) for d in range(4, 48, 4)], axis=0)
            over = np.max([sky.at(sky.h, *(a + u * s[:, None] + sea * d).T) for d in range(6, 44, 4)], axis=0)
            put, score = [], np.where((s > 25) & (s < size - 25), np.maximum(inland, over * .8), 0)
            for k in np.argsort(-score, kind="stable"):
                if score[k] < TALL:
                    break
                if all(abs(s[k] - o) >= CRANE_GAP for o in put):
                    put.append(s[k])
            for o in put:
                x, y = a + u * o - sea * CRANE_IN
                items.append((x, y, face, CRANE, 0))
            # Ships: long runs of tall readings on the water side
            kind = CONTAINER_SHIP if name != "Jurong Port" and name != "PSA Jurong Island Terminal (JIT)" else BULK_SHIP
            half, beam = SHIPS[kind]
            wet = ndi.uniform_filter1d((over > 7).astype(float), max(3, int(half * 1.2 / 4)), mode="constant")
            for k in np.argsort(-wet, kind="stable"):
                o = s[k]
                if wet[k] < .34:
                    break
                if not half + 8 < o < size - half - 8 and size > 2 * half + 16:
                    o = np.clip(o, half + 8, size - half - 8)
                x, y = a + u * o + sea * (beam + 4)
                heading = (np.arctan2(u[0], u[1]) + (np.pi if rng.random() < .5 else 0)) % (2 * np.pi)
                hull = slab(x, y, heading, 2 * half + 20, 2 * beam)
                if size > 2 * half and not hull.intersects(land) and not any(hull.intersects(h) for h in ships):
                    ships.append(hull)
                    items.append((x, y, heading, kind, 0))

    apron = shapely.union_all(aprons)
    # Computers traced container stacks and cranes as houses, so in the container terminals their outlines go
    yards = shapely.union_all([p for n, p in ports.items() if n not in ("Jurong Port", "PSA Jurong Island Terminal (JIT)")])
    shapely.prepare([apron, yards])
    gone = [q for q, known, by in houses if not known and q.area < 9000 and (q.intersects(apron) or by in TRACED and yards.contains(q.centroid))]
    out = {id(q) for q in gone}
    replaced = [p for p in (q.representative_point() for q in gone)]
    walls = shapely.union_all([q.buffer(5) for q, *_ in houses if id(q) not in out])
    for name, port in ports.items():
        yard = port.intersection(land).difference(shapely.union_all([apron, roads, walls]))
        for p in shapely.get_parts(yard):
            if p.geom_type != "Polygon" or p.area < 900:
                continue
            c = shapely.get_coordinates(p.minimum_rotated_rectangle)
            e, f = c[1] - c[0], c[2] - c[1]
            if np.hypot(*e) < np.hypot(*f):
                e, f = f, e
            if name == "Tuas Mega Port":          # its lanes are not mapped; the satellite shows blocks end-on to the quay
                e, f = np.array([0, 1.0]), np.array([1.0, 0])
            along, across = e / np.hypot(*e), np.array([-e[1], e[0]]) / np.hypot(*e)
            heading = np.arctan2(along[0], along[1]) % np.pi
            q = shapely.get_coordinates(p.exterior)
            u, v = q @ along, q @ across
            wide = v.max() - v.min()
            rows = 6 if wide < 45 or name == "Tuas Mega Port" else 8
            lane = rows * ROW + (11 if wide > 34 else 0)
            n = max(1, int((wide - 2) / lane)) if wide > rows * ROW + 1 else 0
            if not n:
                rows = int((wide - 2) / ROW)
                n = int(rows >= 3)
            shapely.prepare(p)
            for k in range(n):
                mid = (v.min() + v.max()) / 2 + (k - (n - 1) / 2) * lane
                level, bays = rng.uniform(1.4, 4.2), 0
                for m in np.arange(u.min() + BAY, u.max() - BAY, BAY):
                    x, y = along * (m + BAY / 2) + across * mid
                    if not p.contains(slab(x, y, heading, BAY - 1, rows * ROW)):
                        continue
                    if name not in FULL and sky.at(sky.low, x, y) < .12:
                        continue
                    bays += 1
                    level = np.clip(level + rng.normal(0, .8), .8, 5)
                    for side in (-1, 1):       # two halves of different height
                        h = int(np.clip(round(level + rng.normal(0, .8)), 0, 5))
                        if h:
                            w = rows // 2 if side < 0 else rows - rows // 2
                            off = side * (rows * ROW / 2 - w * ROW / 2)
                            items.append((*(np.array([x, y]) + across * off), heading, STACK, h * 16 + w))
                    if bays % 17 == 8 and rows == 6:
                        items.append((x, y, heading, GANTRY, 0))
    a = np.array(items, float)
    print({n: int((a[:, 3] == k).sum()) for n, k in dict(cranes=CRANE, gantries=GANTRY, stacks=STACK, box=CONTAINER_SHIP, bulk=BULK_SHIP).items()}, "buildings replaced", len(replaced))
    keep = [shapely.get_coordinates(q.exterior)[:-1] for q in ships]
    publish(
        "ports", "Container ports", a[:, :2], heading=a[:, 2], kind=a[:, 3].astype(int), items={"p_box": ("u1", a[:, 4])},
        extra={"keep.bin": {"k_xy": ("i4", np.rint(np.concatenate(keep) * 10).ravel()), "k_n": ("u2", [len(k) for k in keep])}},
        sources=[dict(name="Ports, quays and yard lanes", publisher="OpenStreetMap contributors, through Overture Maps", url="https://overturemaps.org", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10]),
                 dict(name="Open Buildings 2.5D Temporal", publisher="Google Research", url="https://sites.research.google/gr/open-buildings/temporal/", licence="CC BY 4.0", date="2023-06-30")],
        measured="the quays, the yard lanes, and where satellite images of June 2023 show something tall at the quay",
        estimated="the cranes and ships placed there, every container, and the yard cranes",
        replaces=[(p.x, p.y) for p in inside_drawn(replaced)], stands="any",
        checks=[dict(name=n, lat=a, lon=o, within=300, url=f"https://www.openstreetmap.org/#map=16/{a}/{o}") for n, a, o in CHECKS])


def inside_drawn(points):
    """Only points that still lie in a building the map draws, as the tests demand."""
    import json

    from build import OUT
    from config import TILE_M
    from container import unpack
    out, tiles = [], json.loads((OUT / "index.json").read_text())["tiles"]
    xy = shapely.get_coordinates(points)
    for i, (tx, ty, *_) in enumerate(tiles):
        near = np.abs(xy - (np.array([tx, ty]) + .5) * TILE_M).max(1) < TILE_M
        if not near.any():
            continue
        _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
        c, r, q, n = 0, 0, s["b_xy"].reshape(-1, 2) / 10 + (np.array([tx, ty]) + .5) * TILE_M, s["b_n"].astype(int)
        shapes = []
        for rings in s["b_rings"].astype(int):
            shapes.append(shapely.Polygon(q[c:c + n[r]]))
            c += n[r:r + rings].sum()
            r += rings
        if shapes:
            hit = np.unique(shapely.STRtree(shapes).query(np.array(points)[near], predicate="within")[0])
            out += list(np.flatnonzero(near)[hit])
    return [points[i] for i in sorted(set(out))]


if __name__ == "__main__":
    main()
