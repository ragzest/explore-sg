"""Navigable water and boat routes. Usage, after download.py: python pipeline/waters.py

A cell is navigable only if every source agrees: it is mapped as water, it is inside Singapore's limits, nothing stands in
it (piers, breakwaters, dams, fish farms), it is not a reef, flat or shore in the NParks habitat map, and it is not a
prohibited area. Drains, ponds and reservoirs closed to boats never qualify. See docs/DATA.md.
"""
import collections
import heapq
import json
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import rasterio.features
import scipy.ndimage as ndi
import shapely
import shapely.geometry
from rasterio.transform import from_origin

from build import build_land, load, name_of, project
from config import BOAT_ANCHORAGES, BOAT_AREAS, BOAT_PLACES, BOAT_PROHIBITED, BOAT_ROUTES, BOAT_SHIPS, OUT, RAW, ROOT
from container import pack, unpack

STEP = 0.5          # metres per unit of stored clearance
FAR = 250           # units; anything further from an obstacle is stored as this
UNBRIDGED = Path(__file__).with_name("unbridged.bin")
# NParks habitat types that dry out, or are too shallow for a hull
SHALLOW = {"Coral Reef Slope", "Coral Rubble with Seagrass and Algae", "Mangrove", "Mudflat", "Rocky Shore", "Sand and Rubble",
           "Sandflat", "Sandy Beach", "Seagrass Meadow", "Seagrass and Algae", "Coral on Rock Bund", "Rock Bund", "Shallow Water",
           "Coastal Vegetation"}
K = 3               # raster cells per grid node, each way
COARSE = 5          # grid nodes per cell of the name and reason maps, each way
HULL = 2.0          # metres of clear water a route needs on both sides


def official(name):
    rows = [f for f in json.loads((RAW / name).read_text())["features"] if f["geometry"]]
    return [f["properties"] for f in rows], project(shapely.force_2d(np.array([shapely.geometry.shape(f["geometry"]) for f in rows])))


def union(g):
    return shapely.union_all(shapely.make_valid(np.asarray(g, object)))


def moored():
    """Outlines that a city part draws on the water and wants boats to stay clear of: yachts, solar farms, ships at berth."""
    out = []
    for path in sorted((ROOT / "public" / "city").glob("*/keep.bin")):
        _, s = unpack(path.read_bytes())
        out += [shapely.Polygon(q) for q in np.split(s["k_xy"].reshape(-1, 2) / 10, np.cumsum(s["k_n"].astype(int))[:-1])]
    return out


def feet():
    """Feet of road bridges and MRT viaducts, as the app draws them (see Decks.piers in src/engine/decks.ts): middle, direction of the deck, and half
    the width and length."""
    out = []
    _, s = unpack((OUT / "decks.bin").read_bytes())
    ends = np.cumsum(s["d_n"].astype(int))
    for a, b in zip(np.r_[0, ends[:-1]], ends):
        xy, left, right = s["d_xy"][a * 2:b * 2].reshape(-1, 2) / 10, s["d_left"][a:b] / 10, s["d_right"][a:b] / 10
        for k in np.flatnonzero(s["d_fit"][a:b] & 4):
            t = xy[min(k + 1, len(xy) - 1)] - xy[max(k - 1, 0)]
            t = t / (np.hypot(*t) or 1)
            out.append((xy[k] + np.array([-t[1], t[0]]) * (left[k] - right[k]) / 2, t, min(1.7, (left[k] + right[k]) * .16), .8))
    _, s = unpack((ROOT / "public" / "city" / "rail" / "track.bin").read_bytes())
    for p, d in zip(s["q_xy"].reshape(-1, 2) / 10, s["q_dir"] / 128 * np.pi):
        out.append((p, np.array([np.sin(d), np.cos(d)]), .95, .85))
    return out


def pillars():
    return union([shapely.LineString([p - t * l, p + t * l]).buffer(w, cap_style="flat") for p, t, w, l in feet()])


class Sources:
    def __init__(self):
        self.land, self.abroad, _, _, land_t, land_g = build_land()
        kinds = np.array(land_t["class"].to_pylist())
        t, g = load("division_area", ["country", "subtype", "names", "geometry"])
        self.limits = union([q for r, q in zip(t.to_pylist(), g) if r["country"] == "SG" and r["subtype"] == "country"])
        t, g = load("water", ["class", "subtype", "names", "geometry"])
        rows, water_g = t.to_pylist(), g
        inland = [i for i, (r, q) in enumerate(zip(rows, g)) if q.geom_type.endswith("Polygon") and r["subtype"] not in ("ocean", "physical")
                  and r["class"] not in ("swimming_pool", "reflecting_pool", "wastewater", "pond")]
        self.water, self.water_name = g[inland], [name_of(rows[i]["names"]) for i in inland]
        t, g = load("infrastructure", ["class", "names", "geometry"])
        built = []
        for c, q in zip(t["class"].to_pylist(), g):
            if c in ("pier", "breakwater", "dam", "weir"):
                built.append(q if q.geom_type.endswith("Polygon") else q.buffer({"pier": 2, "weir": 2}.get(c, 5)))
        self.built = union(built + moored())
        # Some houses stand out over a river. Boats keep a little more than a fender's width from the wall
        g = load("building", ["geometry"])[1]
        g = shapely.make_valid(g[np.unique(shapely.STRtree(g).query(self.water, predicate="intersects")[1])])
        self.houses = union(shapely.buffer(g, 1.5))
        self.pillars = pillars()
        self.named = []      # smallest last, so a bay wins over the strait it opens into
        for r, q in zip(rows, water_g):
            n = name_of(r["names"])
            open_ = r["class"] in ("strait", "bay")
            if n and (open_ and q.geom_type != "Point" or q.geom_type.endswith("Polygon") and q.area > 3e4 and r["subtype"] not in ("human_made", "ocean", "physical")):
                self.named.append((n, q if q.geom_type.endswith("Polygon") else q.buffer(500), open_))
        self.named.sort(key=lambda v: -v[1].area)
        self.reef = union([q.buffer(8) if q.geom_type == "Point" else q for q, k in zip(land_g, kinds) if k in ("reef", "rock", "bare_rock", "shingle")])
        p, g = official("national_map_polygon.geojson")
        # a "linkway" is a bridge or jetty, which piers and land already cover where it matters
        coast = [i for i, r in enumerate(p) if r["FOLDERPATH"] == "Layers/Coastal_Outlines" and "LINKWAY" not in (r["NAME"] or "")]
        self.coast = union(g[coast])
        p, g = official("coastal_habitat.geojson")
        self.shallow = union([q for r, q in zip(p, g) if r["HABITAT_TYPE"] in SHALLOW])
        p, g = official("national_map_line.geojson")
        self.boundary = union([q for r, q in zip(p, g) if r["FOLDERPATH"] == "Layers/International_bdy"])
        self.activity = union(official("activity_waterbody.geojson")[1])
        t = pq.read_table(RAW / "segment.parquet", filters=[("subtype", "=", "water")], columns=["names", "geometry"])
        g = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
        self.ferries = [(name_of(n), q) for n, q in zip(t["names"].to_pylist(), g)]
        # A scheduled ferry proves its own channel is deep enough, as at Changi Creek
        lanes = union([q.buffer(30) for q in g])
        self.shallow, self.reef = self.shallow.difference(lanes), self.reef.difference(lanes)


# Why a boat has to stop. Keep in step with WHY in src/data/waters.ts
SOLID, TOO_SHALLOW, PROHIBITED, BORDER, SHIP = 1, 2, 3, 4, 5


def coarse_labels(g, n, shapes):
    """Paints (value, geometry) pairs over cells of n nodes, later ones on top."""
    w, h, c = -(-g.w // n), -(-g.h // n), g.cell * n
    shapes = [(q, v) for v, q in shapes if not q.is_empty]
    if not shapes:
        return np.zeros((h, w), "u1")
    return rasterio.features.rasterize(shapes, (h, w), transform=from_origin(g.x0 - g.cell / 2, g.y1 + g.cell / 2, c, c), all_touched=True, dtype="u1")


class Grid:
    """Metres of clear water around every node, never overstated. Row 0 is the north edge."""

    def __init__(self, box, cell):
        self.x0, y0, x1, self.y1 = box
        self.cell = cell
        self.w, self.h = int((x1 - self.x0) / cell) + 1, int((self.y1 - y0) / cell) + 1

    def burn(self, geoms, rows, touched):
        """Raster of some rows of nodes, K cells to a node, so that every node is the middle of one."""
        c, n = self.cell / K, rows[1] - rows[0]
        y = self.y1 - rows[0] * self.cell
        to = from_origin(self.x0 - c * K / 2, y + c * K / 2, c, c)
        frame = shapely.box(self.x0 - self.cell, y - (n + 1) * self.cell, self.x0 + (self.w + 1) * self.cell, y + self.cell)
        geoms = [q for q in (g.intersection(frame) for g in geoms if g.intersects(frame)) if not q.is_empty]
        if not geoms:
            return np.zeros((n * K, self.w * K), bool)
        return rasterio.features.rasterize(geoms, (n * K, self.w * K), transform=to, all_touched=touched, dtype="u1") > 0

    def fill(self, water, blocked, seeds):
        water, blocked = [[p for g in gs for p in shapely.get_parts(g)] for gs in ([water], blocked)]
        c, margin = self.cell / K, int(FAR * STEP / self.cell) + 2
        self.m = np.zeros((self.h, self.w), "f4")
        for top in range(0, self.h, 600):     # in bands, to keep memory low
            r0, r1 = max(0, top - margin), min(self.h, top + 600 + margin)
            # a cell must lie in the water, and one that anything solid touches is lost
            ok = self.burn(water, (r0, r1), False) & ~self.burn(blocked, (r0, r1), True)
            ok[:, [0, -1]] = False            # never sail off the chart
            if r0 == 0:
                ok[0] = False
            if r1 == self.h:
                ok[-1] = False
            d = ndi.distance_transform_edt(ok)[1::K, 1::K] * c - c
            n = min(600, self.h - top)
            self.m[top:top + n] = d[top - r0:top - r0 + n]
        self.m = np.minimum(np.floor(np.maximum(self.m, 0) / STEP), FAR) * STEP
        label, n = ndi.label(self.m > 0)
        keep = np.zeros(n + 1, bool)
        for x, y in seeds:
            v = label[int(round((self.y1 - y) / self.cell)), int(round((x - self.x0) / self.cell))]
            if not v:
                raise RuntimeError(f"seed {x}, {y} is not afloat")
            keep[v] = True
        self.m[~keep[label]] = 0
        return self

    def every(self, n):
        """The same water on fewer nodes, for route finding."""
        g = Grid.__new__(Grid)
        g.x0, g.y1, g.cell, g.m = self.x0, self.y1, self.cell * n, self.m[::n, ::n]
        g.h, g.w = g.m.shape
        return g

    def at(self, p):
        """Clear water at points, as src/data/waters.ts reads it. Clearance cannot fall faster than one metre per metre, so the
        best of the four nodes around a point, less the distance to it, can never promise water that is not there."""
        p = np.atleast_2d(p)
        u, v = (p[:, 0] - self.x0) / self.cell, (self.y1 - p[:, 1]) / self.cell
        j, i = np.clip(u.astype(int), 0, self.w - 2), np.clip(v.astype(int), 0, self.h - 2)
        return np.max([self.m[i + b, j + a] - np.hypot(u - j - a, v - i - b) * self.cell for a in (0, 1) for b in (0, 1)], axis=0) \
            * ((u >= 0) & (v >= 0) & (u < self.w - 1) & (v < self.h - 1))

    def nearest(self, x, y, room):
        i, j = np.nonzero(self.m >= room)
        k = np.argmin((self.x0 + j * self.cell - x) ** 2 + (self.y1 - i * self.cell - y) ** 2)
        return int(i[k]), int(j[k])

    def path(self, a, b, room, guide=None):
        """Cheapest way between two points that keeps `room` metres off, prefers open water, and hugs `guide` if given."""
        (si, sj), (ti, tj) = self.nearest(*a, room), self.nearest(*b, room)
        pad = max(80, int(max(abs(si - ti), abs(sj - tj)) * .8))
        i0, i1 = max(0, min(si, ti) - pad), min(self.h, max(si, ti) + pad)
        j0, j1 = max(0, min(sj, tj) - pad), min(self.w, max(sj, tj) + pad)
        m = self.m[i0:i1, j0:j1]
        cost = 1 + 3 * np.clip(1 - m / (room * 4), 0, 1) ** 2
        if guide is not None:
            line = np.ones(m.shape, bool)
            q = shapely.get_coordinates(shapely.segmentize(guide, self.cell / 2))
            r, c = np.rint((self.y1 - q[:, 1]) / self.cell).astype(int) - i0, np.rint((q[:, 0] - self.x0) / self.cell).astype(int) - j0
            ok = (r >= 0) & (c >= 0) & (r < m.shape[0]) & (c < m.shape[1])
            line[r[ok], c[ok]] = False
            cost = cost + np.minimum(ndi.distance_transform_edt(line) * self.cell / 60, 6)
        H, W = m.shape
        cost, free = cost.ravel(), (m >= room).ravel()
        start, end = (si - i0) * W + sj - j0, (ti - i0) * W + tj - j0
        best, back, heap = {start: 0.0}, {}, [(0.0, start)]
        moves = [(r, c, float(np.hypot(r, c))) for r in (-2, -1, 0, 1, 2) for c in (-2, -1, 0, 1, 2)
                 if (r or c) and (abs(r) + abs(c) == 3 or max(abs(r), abs(c)) == 1)]
        while heap:
            _, u = heapq.heappop(heap)
            if u == end:
                break
            g, r, c = best[u], u // W, u % W
            for dr, dc, l in moves:
                y, x = r + dr, c + dc
                if not (0 <= y < H and 0 <= x < W):
                    continue
                v = y * W + x
                if not free[v]:
                    continue
                n = g + l * cost[v]
                if n < best.get(v, 1e18):
                    best[v], back[v] = n, u
                    heapq.heappush(heap, (n + float(np.hypot(y - end // W, x - end % W)), v))
        else:
            raise RuntimeError(f"no water between {a} and {b}")
        out = [end]
        while out[-1] != start:
            out.append(back[out[-1]])
        u = np.array(out[::-1])
        return np.column_stack([self.x0 + (u % W + j0) * self.cell, self.y1 - (u // W + i0) * self.cell])


def unbridged():
    """The water without the piers of bridges, for pipeline/decks.py, which decides where those stand. Only good for telling
    whether a point is on the water: clearances further out are cut short."""
    _, s = unpack(UNBRIDGED.read_bytes())
    out = published()
    for i, g in enumerate(out.values()):
        g.m = s[f"m{i}"].reshape(g.h, g.w) * STEP
    return out


def published():
    """{area id: Grid} as last written, for the other scripts."""
    _, s = unpack((OUT / "waters.bin").read_bytes())
    out = {}
    for i, a in enumerate(json.loads((OUT / "waters.json").read_text())["areas"]):
        g = out[a["id"]] = Grid.__new__(Grid)
        g.x0, g.y1, g.cell, g.w, g.h = (a[k] for k in ("x0", "y1", "cell", "w", "h"))
        g.m = np.cumsum(s[f"m{i}"].reshape(g.h, g.w), axis=0, dtype="u1") * STEP
    return out


def resample(p, step):
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, d[-1], max(2, int(round(d[-1] / step)) + 1))
    return np.column_stack([np.interp(t, d, p[:, 0]), np.interp(t, d, p[:, 1])])


def smooth(grid, p, room, step):
    """Relaxes a path into gentle curves. A point only moves where it still has room, so the line stays in the water."""
    p = resample(p, step)
    odd = np.arange(len(p)) % 2 == 1
    odd[[0, -1]] = False
    even = ~odd
    even[[0, -1]] = False
    room *= .6
    for k in range(320):
        q = p.copy()
        i = np.flatnonzero(even if k % 2 else odd)    # neighbours hold still, so whole segments can be checked
        q[i] = p[i] * .5 + (p[i - 1] + p[i + 1]) * .25
        ok = np.min([grid.at(q[i] * t + p[i + j] * (1 - t)) for j in (-1, 1) for t in (.25, .5, .75, 1)], axis=0) >= room
        p[i[ok]] = q[i[ok]]
    return p


def hull_of(s):
    """Outline of a ship at anchor, as a rounded bar."""
    half, beam = BOAT_SHIPS[s["kind"]]
    d = np.array([np.sin(s["heading"]), np.cos(s["heading"])]) * (half - beam) * s["size"]
    at = np.array([s["x"], s["y"]])
    return shapely.LineString([at - d, at + d]).buffer(beam * s["size"])


def anchor(g, ferries):
    """Ships at anchor, spread over the anchorages in deep, open water and away from every ferry line. They all lie to the
    tide, which runs along the strait. The anchorages are real, the ships are not."""
    r, out, lanes = np.random.default_rng(65), [], union([q for _, q in ferries]).buffer(120)
    shapely.prepare(lanes)
    for code, name, lon, lat, radius, count, kinds in BOAT_ANCHORAGES:
        (cx, cy), = shapely.get_coordinates(project(np.array([shapely.Point(lon, lat)])))
        placed = 0
        for _ in range(4000):
            if placed == count:
                break
            a, d = r.uniform(0, 2 * np.pi), radius * np.sqrt(r.uniform())
            s = dict(kind=str(r.choice(kinds)), x=round(cx + d * np.sin(a)), y=round(cy + d * np.cos(a)),
                     heading=round(float(1.22 + r.normal(0, .07)), 3), size=round(float(r.uniform(.8, 1.08)), 2))
            hull = hull_of(s)
            if any(np.hypot(s["x"] - o["x"], s["y"] - o["y"]) < 330 + 60 * (o["kind"] != "bunker") for o in out) or lanes.intersects(hull):
                continue
            if g.at(resample(shapely.get_coordinates(hull.exterior), 20)).min() < 60:
                continue
            out.append(s)
            placed += 1
        print(code, name, placed, "ships", flush=True)
    return out


def lane(g, route):
    """The round trip that other boats sail along a guided route. They keep to starboard, so they pass each other and the
    traveller port to port, and they turn back where the water gets too narrow for that."""
    beam, off = (1.9, 5.5) if route["boat"] == "bumboat" else (2.8, 14)
    p = resample(np.array(route["line"], float).reshape(-1, 2) / 2, 6)
    t = ndi.gaussian_filter1d(np.gradient(p, axis=0), 2, axis=0)
    t /= np.hypot(*t.T)[:, None]
    right, out = np.column_stack([t[:, 1], -t[:, 0]]), np.zeros(len(p))
    for d in np.arange(beam, off + .1, .3):   # as far to the side as the water allows both ways
        fits = np.minimum(g.at(p + right * d), g.at(p - right * d)) >= beam + .3
        out[fits & (out > d - .5) | fits & (d == beam)] = d
    label, n = ndi.label(out > 0)
    run = label == max(range(1, n + 1), key=lambda k: (label == k).sum())
    p, right = p[run], right[run]
    out = out[run]
    closed = np.hypot(*(p[0] - p[-1])) < 60
    for _ in range(40):                       # draw in the bends that cut a corner
        d = ndi.minimum_filter1d(out, 9)[:, None]
        sides = [p + right * d] if closed else [p + right * d, p - right * d]
        bad = np.zeros(len(p), bool)
        for q in sides:
            for f in np.arange(0, 1, .15):
                bad[:-1] |= g.at(q[:-1] * (1 - f) + q[1:] * f) < beam + .2
        if not bad.any():
            break
        out[ndi.binary_dilation(bad, iterations=5)] *= .85
    line = sides[0] if closed else np.vstack([sides[0], sides[1][::-1]])
    line = np.vstack([line, line[:1]])
    if g.at(resample(line, 1)).min() < beam:
        raise RuntimeError(f"lane {route['id']} leaves the water")
    return dict(id=route["id"], boat=route["boat"], line=np.rint(line * 10).astype(int).ravel().tolist())


def build_grids(src):
    grids, areas, sections, ships, open_ = {}, [], {}, [], {}
    for a in BOAT_AREAS:
        box = a["box"]
        frame = shapely.box(*box)
        if a["id"] == "sea":
            # the limits come as one polygon in Overture; SLA draws the same line with Malaysia
            water = src.limits.intersection(frame)
            blocked = [q.intersection(frame) for q in (src.land, src.abroad, src.coast, src.reef, src.shallow, src.built, src.boundary.buffer(10))]
            closed = [shapely.Point(x, y).buffer(r) for x, y, r in BOAT_PROHIBITED.values()]
            blocked += closed
            why = [(BORDER, frame.difference(water)), (BORDER, src.boundary.buffer(40)), (PROHIBITED, union(closed)), (TOO_SHALLOW, src.shallow), (TOO_SHALLOW, src.reef), (SOLID, union([src.land, src.abroad, src.coast, src.built]))]
        else:
            near = [q for q in src.water if q.intersects(frame)]
            water = union(near).intersection(frame)
            if a.get("activity"):
                # URA leaves gaps under bridges, and the two surveys differ by a few metres
                water = water.buffer(.5).intersection(src.activity.buffer(40))
            blocked, why = [src.built.intersection(frame), src.houses.intersection(frame)], []
        g = Grid(box, a["cell"]).fill(water, blocked, a["seeds"])
        # Bridges are made to fit this water, and their piers then stand in it: see unbridged()
        open_[f"m{len(areas)}"] = ("u1", np.minimum(np.rint(g.m / STEP), np.ceil(a["cell"] * 1.5 / STEP)).astype("u1").ravel())
        blocked.append(src.pillars.intersection(frame))
        if a["id"] == "sea":
            ships = anchor(g, src.ferries)
            hulls = [hull_of(s) for s in ships]
            blocked += hulls
            why.append((SHIP, union(hulls).buffer(60)))
        g.fill(water, blocked, a["seeds"])
        km2 = round(float((g.m > 0).sum()) * a["cell"] ** 2 / 1e6, 2)
        grids[a["id"]] = g
        units = np.rint(g.m / STEP).astype(int)
        key = f"m{len(areas)}"
        sections[key] = ("u1", (np.diff(units, axis=0, prepend=0) & 255).ravel())
        near = [(name, q) for name, q, open_ in src.named if open_ == (a["id"] == "sea") and q.intersects(frame) and name not in a.get("skip", ())]
        names = [a["name"], *dict.fromkeys(name for name, _ in near if name != a["name"])]
        for part, shapes in (("n", [(names.index(name), q) for name, q in near]), ("y", why)):
            sections[f"{part}{len(areas)}"] = ("u1", coarse_labels(g, COARSE, shapes).ravel())
        areas.append(dict(id=a["id"], name=a["name"], boat=a["boat"], x0=g.x0, y1=g.y1, cell=g.cell, w=g.w, h=g.h, km2=km2, names=names))
        print(a["id"], g.w, g.h, km2, "km2", flush=True)

    UNBRIDGED.write_bytes(pack(open_))
    return grids, areas, sections, ships


def plan(src, grids):
    coarse, places = {k: g.every(2) for k, g in grids.items()}, []
    for p in BOAT_PLACES:
        g = coarse[p["area"]]
        (px, py), = shapely.get_coordinates(project(np.array([shapely.Point(*p["at"])])))
        i, j = g.nearest(px, py, p["room"])
        x, y = g.x0 + j * g.cell, g.y1 - i * g.cell
        places.append(dict(id=p["id"], name=p["name"], area=p["area"], x=round(x), y=round(y), moved=round(float(np.hypot(x - px, y - py)))))
    at = {p["id"]: (p["x"], p["y"]) for p in places}
    ferries = collections.defaultdict(list)
    for n, q in src.ferries:
        ferries[n].append(q)
    routes = []
    for r in BOAT_ROUTES:
        g, room = grids[r["area"]], r["room"]
        legs, stops, d = [], [], 0.0
        for a, b, *mapped in r["legs"]:
            guide = union(ferries[mapped[0]]) if mapped else None
            if mapped and guide.is_empty:
                raise RuntimeError(f"ferry line missing: {mapped[0]}")
            leg = smooth(g, coarse[r["area"]].path(at[a], at[b], room, guide), room, r["step"])
            if not stops:
                stops.append([a, 0])
            d += float(np.hypot(*np.diff(leg, axis=0).T).sum())
            stops.append([b, round(d)])
            legs.append(leg if not legs else leg[1:])
        line = np.vstack(legs)
        worst = float(g.at(resample(line, 1)).min())
        if worst < HULL:
            raise RuntimeError(f"{r["id"]} leaves the water: {worst:.1f} m near {resample(line, 1)[g.at(resample(line, 1)).argmin()].round()}")
        routes.append(dict(id=r["id"], name=r["name"], note=r["note"], area=r["area"], boat=r["boat"], mapped=any(len(l) > 2 for l in r["legs"]),
                           km=round(d / 1000, 1), clear=round(worst, 1), stops=stops, line=np.rint(line * 2).astype(int).ravel().tolist()))
        print(r["id"], round(d / 1000, 1), "km, least clearance", round(worst, 1), "m", flush=True)
    return places, routes


def main():
    src = Sources()
    grids, areas, sections, ships = build_grids(src)
    places, routes = plan(src, grids)
    lanes = [lane(grids[r["area"]], r) for r in routes if r["id"] != "raffles"]
    (OUT / "waters.json").write_text(json.dumps(dict(step=STEP, areas=areas, places=places, routes=routes, ships=ships, lanes=lanes), separators=(",", ":")))
    (OUT / "waters.bin").write_bytes(pack(sections))
    print("waters.bin", (OUT / "waters.bin").stat().st_size // 1000, "KB")


if __name__ == "__main__":
    main()
