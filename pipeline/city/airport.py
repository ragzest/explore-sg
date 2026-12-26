"""Aircraft on stands, jet bridges and ground vehicles at Changi and Seletar. Usage, after build.py: python pipeline/city/airport.py

The two military air bases that share the runways are left as the base map draws them: nothing is added there.
See docs/city/airport.md.
"""
import re
import sys

import numpy as np
import shapely
from shapely import Point, Polygon, STRtree

from common import publish
from flights import flights
from mapped import HALF_WIDTH, OSM, TILE_M, _outlines, drawn, layer
from terminals import KERB_4, PARTS, terminals

# Aircraft: length, span, sill height of the front doors, distance from the nose to the first and second door.
# Keep the order in step with KINDS in src/city/airport/index.ts
TYPES = {"narrow": (37.6, 35.8, 3.4, 5.0, 0), "wide": (66.8, 64.8, 4.9, 6.6, 18.5), "super": (72.7, 79.8, 5.1, 6.2, 21.5),
         "freighter": (70.6, 64.4, 4.9, 0, 0), "prop": (27.2, 27.1, 0, 0, 0), "jet": (24.0, 23.0, 0, 0, 0), "light": (8.2, 11.0, 0, 0, 0)}
KIND = {k: i for i, k in enumerate(TYPES)}
HEIGHTS = dict(name="Open Buildings 2.5D Temporal", publisher="Google Research", url="https://sites.research.google/gr/open-buildings/temporal/", licence="CC BY 4.0", date="2023-06-30")
TUG, BELT, DOLLIES, CATERING, FUEL, POWER, STAIRS, LOADER = range(10, 18)
DISPLACED = {"20R": 740}      # metres from the end of the runway to where aircraft may touch down, AIP Singapore AD 2.12
GAP = 5                       # metres between the nose and the end of the stand
FLOOR = 5.2                   # height of the gate lounges above the apron, an estimate
CHECKS = [("Changi Airport reference point, at the control tower", 1.359211, 103.989325, 300, "https://aim-sg.caas.gov.sg/aip/"),
          ("Seletar Airport", 1.41555, 103.86673, 300, "https://ourairports.com/airports/WSSL/"),
          ("Changi Airport MRT station, between Terminals 2 and 3", 1.3574, 103.9884, 300, "https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view")]


def unit(h):
    return np.array([np.sin(h), np.cos(h)])


def right(h):
    return np.array([np.cos(h), -np.sin(h)])


def tag(r, k):
    return dict(r["source_tags"] or []).get(k, "")


def nose_heading(p, gate=None):
    """Way the aircraft faces on a stand. Stands are drawn as wide as the wings at the back and narrow to a neck for the nose,
    and are the same on both sides. So: the axis that mirrors the outline best, towards the end farthest from its middle. Where
    a gate is known, the nose points to it."""
    c = shapely.get_coordinates(p.exterior.simplify(.3))
    e = np.diff(c, axis=0)
    size = np.hypot(*e.T)
    turn = np.arctan2(e[:, 0], e[:, 1])
    best = None
    for h in np.unique(np.round(np.arctan2(e[size > 6, 0], e[size > 6, 1]) % (np.pi / 2), 2)):
        for a in (h, h + np.pi / 2):
            f, r, o = unit(a), right(a), np.array(p.centroid.coords[0])
            q = shapely.transform(p, lambda v: np.column_stack([(v - o) @ r, (v - o) @ f]))
            square = size[np.abs(np.sin(2 * (turn - a))) < .1].sum() / size.sum()     # the back and sides lie along the axis
            for shift in (-4, -2, 0, 2, 4):
                m = shapely.transform(q, lambda v: v * [-1, 1] + [shift, 0])
                score = q.intersection(m).area / q.union(m).area + .5 * square
                y0, y1 = q.bounds[1], q.bounds[3]
                if best is None or score > best[0]:
                    way = a if y1 > -y0 else a + np.pi
                    if gate is not None:
                        to = (gate - o) / np.hypot(*(gate - o))
                        way = a if unit(a) @ to > 0 else a + np.pi
                        if unit(way) @ to < .6:
                            continue
                    best = score, way
    return best[1] % (2 * np.pi) if best else nose_heading(p)


def frame(p, h):
    """Outline in the stand's own axes: right of the nose, and forward."""
    f, r = unit(h), right(h)
    return shapely.transform(p, lambda v: np.column_stack([v @ r, v @ f]))


def stand(p, h):
    """(neck position, usable width, usable length)"""
    q = frame(p, h)
    top = q.bounds[3]
    neck = q.intersection(shapely.box(-1e6, top - 9, 1e6, top - 5))
    rows = [q.intersection(shapely.LineString([(-1e6, y), (1e6, y)])).length for y in np.linspace(q.bounds[1] + 3, top, 24)]
    x = neck.centroid.x
    return x * right(h) + top * unit(h), max(rows), top - q.bounds[1]


def refs(text):
    """Gate names in a label such as C20/C21 or A6-A8."""
    m = re.findall(r"([A-Z])?(\d+)", text)
    if not m:
        return set()
    if "-" in text and len(m) == 2:
        return {f"{m[0][0]}{i}" for i in range(int(m[0][1]), int(m[1][1]) + 1)}
    return {f"{a or m[0][0]}{n}" for a, n in m}


def cut(shape, step=120):
    """Polygons of a shape, cut along a grid so that they can bend with the ground."""
    x0, y0, x1, y1 = (int(np.floor(v / step)) for v in shape.bounds)
    cells = np.array([shapely.box(i * step, j * step, (i + 1) * step, (j + 1) * step) for i in range(x0, x1 + 1) for j in range(y0, y1 + 1)])
    shapely.prepare(shape)
    for q in shapely.get_parts(shapely.intersection(shape, cells[shapely.intersects(shape, cells)])):
        if q.geom_type == "Polygon" and q.area > 1:
            yield q


def strings(shape):
    """Every line in a shape as an array of points."""
    for q in shapely.get_parts(shapely.line_merge(shape) if shape.geom_type == "MultiLineString" else shape):
        if q.geom_type == "LineString" and q.length > 1:
            yield shapely.get_coordinates(shapely.segmentize(q, 60))


def gone_by(ref):
    """Displaced threshold at the first and the second end of a runway, in metres."""
    return [DISPLACED.get(v.strip(), 0) for v in ref.split("/")]


def surfaces(air, aprons, base, changi, seletar, leads, lounges):
    """Pavement, painted lines, runways and lamps. The lines follow ICAO Annex 14, as they are not mapped."""
    lawns = shapely.union_all([shapely.make_valid(r["shape"]) for r in layer("land_use", ["class"]) if r["class"] in ("grass", "meadow", "park")
                               and (changi.intersects(r["shape"]) or seletar.intersects(r["shape"])) and "Polygon" in r["shape"].geom_type])
    strips = []
    for r in air:
        s = r["shape"]
        # The grass strip at Seletar is for training, and the runway east of 02R lies inside the air base
        if r["class"] == "runway" and tag(r, "surface") == "asphalt" and (changi.contains(s.centroid) or seletar.contains(s.centroid)) and s.centroid.x < 20300:
            c = np.array([s.coords[0], s.coords[-1]])
            if np.cos(np.arctan2(*(c[1] - c[0])) - np.radians(10 * int(tag(r, "ref")[:2]))) < 0:
                c = c[::-1]      # start at the end that the first number belongs to
            strips.append((c, float(tag(r, "width") or 45), tag(r, "ref")))
    runways = shapely.union_all([shapely.LineString(c).buffer(w / 2 + 7.5, cap_style="flat") for c, w, _ in strips])
    lanes = [(r["shape"], seletar.intersects(r["shape"])) for r in air if r["class"] in ("taxiway", "taxilane") and r["shape"].geom_type == "LineString"
             and not tag(r, "disused:aeroway") and not tag(r, "construction:aeroway") and (changi.intersects(r["shape"]) or seletar.intersects(r["shape"]))]
    loops = flights([g for g, _ in lanes], strips)
    f = np.vstack([t for t, *_ in loops])
    fly = {"f_xy": ("i4", np.rint(f[:, :2] * 20).ravel()), "f_z": ("u2", np.rint(f[:, 2] * 20).clip(0)), "f_dir": ("u2", np.rint(f[:, 3] / (2 * np.pi) * 65536).astype(int) % 65536),
           "f_pitch": ("u1", np.rint(f[:, 4] * 10).clip(0)), "f_n": ("u2", [len(t) for t, *_ in loops]), "f_count": ("u1", [n for _, n, _ in loops]), "f_start": ("u2", [s for *_, s in loops])}
    centres = shapely.union_all([g for g, _ in lanes]).difference(base)
    body = shapely.union_all([g.buffer(7.5 if small else 11.5) for g, small in lanes]).difference(base)
    edge = shapely.union_all([g.buffer(11 if small else 19) for g, small in lanes]).difference(base)
    stands = shapely.union_all([shapely.make_valid(r["shape"]) for r in aprons])
    piers = [g for g in lounges if stands.distance(g) < 45]       # aprons run up to the walls
    concrete = shapely.union_all([stands, edge, *piers]).buffer(42, quad_segs=3).buffer(-42, quad_segs=3).intersection(stands.buffer(75)).difference(lawns).difference(runways.buffer(60)).difference(base)
    concrete = shapely.union_all([concrete, stands])
    ground = [(k, q) for k, s in enumerate((concrete, edge.difference(concrete), body)) for q in cut(s)]

    lines = [(0, c) for c in strings(centres)]
    lines += [(1, c) for c in strings(shapely.boundary(body).difference(concrete.buffer(1)).difference(runways.buffer(4)))]
    lines += [(3, c) for r in aprons if r["shape"].area < 14000 and r["shape"].geom_type == "Polygon" and changi.contains(r["shape"].centroid) for c in strings(r["shape"].exterior)]
    shapely.prepare(centres)
    for nose, h, depth in leads:
        back = shapely.LineString([nose - unit(h) * depth * .9, nose - unit(h) * (depth + 90)])
        hit = back.intersection(centres)
        far = min((np.hypot(*(np.array(q.coords[0]) - nose)) for q in shapely.get_parts(hit) if q.geom_type == "Point"), default=depth)
        lines.append((0, np.array([nose - unit(h) * 5, nose - unit(h) * far])))
        for d in (6, 9):
            lines.append((2, np.array([nose - unit(h) * d - right(h) * 3, nose - unit(h) * d + right(h) * 3])))
    # Stop lines before each runway, two solid and two broken
    for c, w, _ in strips:
        off = 90 if w > 50 else 75
        ring = shapely.LineString(c).buffer(off, cap_style="flat").exterior
        for g, small in lanes:
            if base.intersects(g):
                continue
            for q in shapely.get_parts(g.intersection(ring)):
                if q.geom_type != "Point" or runways.distance(q) < 20:
                    continue
                t = g.project(q)
                a, b = (np.array(g.interpolate(v).coords[0]) for v in (max(0, t - 2), t + 2))
                u = (b - a) / (np.hypot(*(b - a)) or 1)
                if shapely.LineString(c).distance(Point(q.coords[0] + u)) < shapely.LineString(c).distance(q):
                    u = -u      # now away from the runway
                n, o, half = np.array([u[1], -u[0]]), np.array(q.coords[0]), 7.5 if small else 11.5
                for k, d in ((4, 0), (4, .6), (1, 1.2), (1, 1.8)):
                    lines.append((k, np.array([o + u * d - n * half, o + u * d + n * half])))

    lamps = []

    def lamp(kind, p, h):
        lamps.append((*p, kind, h % (2 * np.pi)))

    for c, w, ref in strips:
        d = c[1] - c[0]
        length = np.hypot(*d)
        u = d / length
        n, h = np.array([u[1], -u[0]]), np.arctan2(*u)
        for t in np.arange(0, length + 1, 60):
            for side in (-1, 1):
                lamp(0, c[0] + u * t + n * side * (w / 2 + 1.5), h)
        if w > 50:
            for t in np.arange(30, length - 15, 30):
                lamp(3 if 300 < t < length - 300 else 2, c[0] + u * t, h if t > length / 2 else h + np.pi)
        for o, f, way, skip in zip((c[0], c[1]), (u, -u), (h, h + np.pi), gone_by(ref)):
            o = o + f * skip
            for k in np.linspace(-w / 2, w / 2, 21):
                lamp(1, o - f * 1.5 + n * k, way)
            for t in np.arange(60, 900 if w > 50 else 0, 60):
                for side in (-1, 1):
                    for k in (9, 10.5, 12):
                        lamp(4, o + f * t + n * side * k, way)
            for t in np.arange(30, 901 if w > 50 else 421, 30):
                for k in ([0] if w < 50 else [-2, 0, 2]) + ([-15, -11, -7, 7, 11, 15] if t == 300 else []):
                    p = o - f * t + n * k
                    if changi.contains(Point(p)) or seletar.contains(Point(p)):
                        lamp(5, p, way)
            for k in range(4):
                lamp(8 if k < 2 else 9, o + f * 330 - np.array([f[1], -f[0]]) * (w / 2 + 15 + 9 * k), way)
    for c in strings(centres.difference(concrete.buffer(-30))):
        s = shapely.LineString(c)
        for t in np.arange(10, s.length, 30):
            lamp(6, s.interpolate(t).coords[0], 0)
    for c in strings(shapely.boundary(edge).difference(concrete.buffer(8)).difference(runways.buffer(8))):
        s = shapely.LineString(c)
        for t in np.arange(20, s.length, 60):
            lamp(7, s.interpolate(t).coords[0], 0)

    rings = [shapely.get_coordinates(r)[:-1] for _, q in ground for r in (q.exterior, *q.interiors)]
    m = np.array(lamps)
    print("surfaces", len(ground), "lines", len(lines), "lamps", len(m), "runways", [r for *_, r in strips])
    code = [[int(v[:2]), " LCR".index(v[2:3] or " ")] for *_, r in strips for v in (r.split("/")[0].strip(), r.split("/")[1].strip())]
    return fly, {"g_xy": ("i4", np.rint(np.concatenate(rings) * 10).ravel()), "g_n": ("u2", [len(r) for r in rings]), "g_rings": ("u1", [1 + len(q.interiors) for _, q in ground]),
            "g_kind": ("u1", [k for k, _ in ground]), "l_xy": ("i4", np.rint(np.concatenate([c for _, c in lines]) * 20).ravel()), "l_n": ("u2", [len(c) for _, c in lines]),
            "l_kind": ("u1", [k for k, _ in lines]), "r_xy": ("i4", np.rint(np.concatenate([c for c, *_ in strips]) * 20).ravel()),
            "r_width": ("u1", [w for _, w, _ in strips]), "r_code": ("u1", np.ravel(code)),
            "r_skip": ("u2", np.ravel([gone_by(r) for *_, r in strips])),
            "m_xy": ("i4", np.rint(m[:, :2] * 10).ravel()), "m_kind": ("u1", m[:, 2]), "m_dir": ("u1", np.rint(m[:, 3] / (2 * np.pi) * 256).astype(int) % 256)}


def main():
    rng = np.random.default_rng(7)
    air = [r for r in layer("infrastructure", ["class", "subtype", "names", "source_tags"]) if r["subtype"] == "airport" or tag(r, "aeroway") == "jet_bridge"]
    base = shapely.union_all([r["shape"] for r in air if r["class"] == "military_airport"])
    fields = {r["names"]["primary"].split()[-3 if "SIN" in r["names"]["primary"] else 0]: r["shape"] for r in air if r["class"] == "international_airport"}
    changi, seletar = next(g for g in fields.values() if g.centroid.x > 10000), next(g for g in fields.values() if g.centroid.x < 10000)
    aprons = [r for r in air if r["class"] == "apron" and not base.intersects(r["shape"].centroid) and (changi.contains(r["shape"].centroid) or seletar.contains(r["shape"].centroid))]
    paths = shapely.union_all([r["shape"].buffer(26 if r["class"] == "runway" else 8) for r in air if r["class"] in ("runway", "taxiway")])
    gates = [(refs(tag(r, "ref")), np.array(r["shape"].coords[0])) for r in air if r["class"] == "airport_gate"]
    arms = [np.array(r["shape"].coords) for r in air if tag(r, "aeroway") == "jet_bridge"]

    # Aircraft and jet bridges seen on aerial pictures were traced as buildings. They stand on aprons and taxiways, so they go
    ground = shapely.union_all([r["shape"].buffer(4) for r in aprons if r["shape"].area < 60000] + [paths.difference(base)])
    lounges = [r["shape"] for r in layer("building", ["class"]) if r["shape"].area > 2500 and (changi.intersects(r["shape"]) or seletar.intersects(r["shape"]))]
    shapely.prepare(ground)
    solid, gone = [], []
    x0, y0, x1, y1 = [np.floor(v / TILE_M).astype(int) for v in ground.bounds]
    for tx in range(x0, x1 + 1):
        for ty in range(y0, y1 + 1):
            for o in _outlines((tx, ty)):
                o = shapely.make_valid(o)
                if o.area < 1500 and ground.intersects(o) and ground.intersection(o).area > .5 * o.area:
                    gone.append(o.representative_point().coords[0])
                else:
                    solid.append(o)
    walls = STRtree(solid)
    clear = lambda q: not len(walls.query(q, predicate="intersects"))

    items, tunnels, stands, taken, leads = [], [], 0, [], []

    def put(kind, at, h, tone=0.):
        items.append((*at, h % (2 * np.pi), kind, tone))

    def plane(kind, nose, h, tone):
        length, span = TYPES[kind][:2]
        mid = nose - unit(h) * length / 2
        f, r = unit(h) * length / 2, right(h) * span / 2
        body = Polygon([mid + f, mid + r - f * .1, mid - f, mid - r - f * .1])
        if not clear(body) or any(body.intersects(t) for t in taken):
            return False
        taken.append(body)
        put(KIND[kind], mid, h, tone)
        return True

    def tunnel(points, head):
        """A bridge from the wall to the door, as a line of (x, y, floor height)."""
        tunnels.append(([(*p, z) for p, z in points], head))

    def serve(kind, nose, h, bridged):
        """Vehicles around an aircraft, on the sides where they work: loading on the right, fuel under the right wing."""
        length, span = TYPES[kind][:2]
        at = lambda side, back: nose + right(h) * side - unit(h) * back
        big = kind in ("wide", "super", "freighter")
        half = 3.6 if big else 2.4
        spots = [(TUG, at(rng.uniform(-1, 1), -5.5), h + np.pi, .8), (POWER, at(5.5, 1), h + np.pi / 2, .6),
                 (LOADER if big else BELT, at(half + 4.6, length * .27), h - np.pi / 2, .75), (LOADER if big else BELT, at(half + 4.6, length * .72), h - np.pi / 2, .6),
                 (DOLLIES, at(half + 14 + rng.uniform(0, 2), length * .25), h + rng.choice([0, np.pi]), .7), (DOLLIES, at(half + 17, length * .78), h + np.pi, .5),
                 (FUEL, at(span * .27, length * .62), h, .45), (CATERING, at(half + 4.8, length * (.13 if big else .12)), h - np.pi / 2, .35)]
        if not bridged and kind != "freighter":
            spots.append((STAIRS, at(-half - 3.4, TYPES[kind][3] or 5), h + np.pi / 2, 1))
        for k, p, turn, chance in spots:
            if rng.random() < chance and clear(Point(p).buffer(4)):
                put(k, p, turn, rng.random())

    buildings = STRtree(lounges)
    for r in aprons:
        p, ref = shapely.make_valid(r["shape"]), tag(r, "ref")
        if p.geom_type != "Polygon":
            continue
        area = p.area
        if changi.contains(p.centroid) and (area < 9000 or ref and area < 14000):
            mine = [g for names, g in gates if ref and ref in names]
            if not ref:
                mine = [g for _, g in gates if p.distance(Point(g)) < 40]
            cargo = not ref and p.centroid.y > 650 and p.centroid.x > 17400
            shed = shapely.shortest_line(p, lounges[buildings.nearest(p)]) if cargo else None
            toward = min(mine, key=lambda g: p.distance(Point(g))) if mine else np.array(shed.coords[1]) if cargo and shed.length < 90 else None
            h = nose_heading(p, toward)
            nose, width, depth = stand(p, h)
            nose = nose - unit(h) * GAP
            leads.append((nose, h, depth))
            fits = [k for k in ("super", "wide", "narrow") if TYPES[k][1] <= width + 4 and TYPES[k][0] <= depth + 6]
            stands += 1
            if not fits:
                print("no aircraft fits", ref, round(width), round(depth))
                continue
            kind = "freighter" if cargo and fits[0] != "narrow" else fits[0]
            if kind == "super" and rng.random() < .7:
                kind = "wide"
            if not mine:
                # Away from the gates aircraft stop in the middle of the stand, as traced ones do
                nose = nose - unit(h) * max(0, (depth - TYPES[kind][0]) / 2 - GAP)
            full = rng.random() < (.84 if mine else .5) and plane(kind, nose, h, rng.random())
            if full:
                serve(kind, nose, h, bool(mine))
            if not mine:
                continue
            gate = min(mine, key=lambda g: np.hypot(*(g - nose)))
            arm = next((a if np.hypot(*(a[0] - gate)) < 6 else a[::-1] for a in arms if min(np.hypot(*(a[0] - gate)), np.hypot(*(a[-1] - gate))) < 6), None)
            _, _, sill, d1, d2 = TYPES[kind]
            radius = 2.0 if kind == "narrow" else 3.0 if kind == "wide" else 3.5
            door = nose - right(h) * (radius + .4) - unit(h) * d1
            # The fixed part runs from the wall to a round tower. From there the bridge turns and stretches to the door
            reach = door - gate
            pivot = arm[-1] if arm is not None and len(arm) > 2 else gate + reach / np.hypot(*reach) * min(9, .4 * np.hypot(*reach))
            if arm is not None and len(arm) > 2:
                pivot = arm[-2]
            if np.hypot(*(door - pivot)) > 48 or np.hypot(*(door - pivot)) < 5:
                pivot = gate + reach * .45
            head = (gate + pivot) / 2 if not full else door
            end = head if full else pivot + (door - pivot) * .55
            tunnel([(gate, FLOOR), (pivot, FLOOR), (end, sill)], h + np.pi / 2)
            if full and d2 and len(mine):
                back = nose - right(h) * (radius + .4) - unit(h) * d2
                if np.hypot(*(back - pivot)) < 50:
                    tunnel([(pivot, FLOOR), (back, sill)], h + np.pi / 2)
        elif area > 2500:
            # Aprons without marked stands: rows across the long side, facing the nearest hangar or the middle line
            box = shapely.get_coordinates(p.minimum_rotated_rectangle)
            a, b = box[1] - box[0], box[2] - box[1]
            along, across = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a)
            long, deep = np.hypot(*along), np.hypot(*across)
            u, v = along / long, across / deep
            here = seletar.contains(p.centroid)
            kind = "jet" if here else "narrow"
            if here and (deep < 40 or rng.random() < .35):
                kind = "light" if deep < 30 or rng.random() < .5 else "jet"
            if here and deep > 30 and p.centroid.distance(Point(4150, 6100)) < 220:
                kind = "prop"
            length, span = TYPES[kind][:2]
            near = lounges[buildings.nearest(p.centroid)].centroid
            face = v if (np.array(near.coords[0]) - np.array(p.centroid.coords[0])) @ v > 0 else -v
            h, o = np.arctan2(*face), np.array(p.minimum_rotated_rectangle.centroid.coords[0])
            slot = span + (4 if kind != "light" else 3)
            rows = max(1, int((deep - 2) // (length + 12)))
            for row in range(rows):
                for k in range(int((long - 6) // slot)):
                    mid = o + u * ((k + .5) * slot - int((long - 6) // slot) * slot / 2) + face * ((row + .5) * deep / rows - deep / 2)
                    body = Point(mid).buffer(max(length, span) / 2 * .8)
                    if not p.buffer(6).contains(body) or paths.intersects(Point(mid).buffer(length * .45)) or rng.random() > .58:
                        continue
                    stands += 1
                    if plane(kind, mid + face * length / 2, h, rng.random()) and kind == "narrow":
                        serve(kind, mid + face * length / 2, h, False)

    # The terminals. Walls that the base map draws round their outline go, also where a second outline lies on the first
    halls = [dict(shape=r["shape"], name=(r["names"] or {}).get("primary") or "Changi Airport Terminal 1") for r in layer("building", ["names", "level"])
             if r["shape"].area > 50000 and changi.intersects(r["shape"]) and ((r["names"] or {}).get("primary") in PARTS or r["level"] == 3)]
    jewel = shapely.union_all([r["shape"] for r in layer("building", ["names"]) if "Jewel Changi Airport" in ((r["names"] or {}).get("primary") or "") and r["shape"].area > 20000])
    area = shapely.union_all([r["shape"] for r in halls])
    roads = shapely.union_all([r["shape"].buffer(max(3.2, HALF_WIDTH.get(r["class"], 3.2) * .7), cap_style="flat") for r in layer("segment", ["class", "subtype", "level_rules"])
                               if r["subtype"] == "road" and r["class"] in (*HALF_WIDTH, "service") and not any(v["value"] for v in r["level_rules"] or []) and r["shape"].intersects(area)])
    whole = {o.wkb: o for h in halls for o in drawn(h["shape"]) if o.area > 50000 and o.intersection(h["shape"]).area > .8 * o.area}
    gone += [o.representative_point().coords[0] for o in whole.values()]
    # The base map has the roof over Terminal 4's kerb as a building of its own
    over = KERB_4
    whole |= {o.wkb: o for r in layer("building", ["names"]) if r["shape"].area > 2000 and r["shape"].intersection(over).area > .8 * r["shape"].area
              for o in drawn(r["shape"]) if o.intersection(over).area > .8 * o.area}
    gone += [o.representative_point().coords[0] for o in whole.values() if o.intersection(over).area > .8 * o.area]
    print("terminals replaced", [round(o.area) for o in whole.values()])
    built = terminals(halls, roads, shapely.union_all([shapely.make_valid(r["shape"]) for r in aprons]), jewel.buffer(4))

    a = np.array(items, float)
    names = [*TYPES, *["-"] * 3, "tug", "belt", "dollies", "catering", "fuel", "power", "stairs", "loader"]
    print({names[k]: int((a[:, 3] == k).sum()) for k in np.unique(a[:, 3]).astype(int)}, "stands", stands, "bridges", len(tunnels), "outlines removed", len(gone))
    pts = np.array([q for t, _ in tunnels for q in t])
    bridges = {"b_xy": ("i4", np.rint(pts[:, :2] * 20).ravel()), "b_z": ("u1", np.rint(pts[:, 2] * 20)), "b_n": ("u1", [len(t) for t, _ in tunnels])}
    fly, field = surfaces(air, aprons, base, changi, seletar, leads, lounges)
    publish(
        "airport", "Airports", a[:, :2], heading=a[:, 2], kind=a[:, 3].astype(int), items={"p_tone": ("u1", np.rint(a[:, 4] * 255))},
        extra={"bridges.bin": bridges, "field.bin": field, "flights.bin": fly, "terminals.bin": built}, sources=[OSM, HEIGHTS], replaces=gone,
        measured="stands, gates, aprons, runways and taxiways, most jet bridges at Changi, and the outlines of its terminals",
        estimated="the heights of most terminal buildings, from satellite data, and what their walls and roofs look like, which aircraft are parked, taxiing or flying and their colours, all ground vehicles, where the mapped stands end the exact parking spots, "
                  "and the painted lines and lights, which follow the international standard",
        checks=[dict(name=n, lat=la, lon=lo, within=w, url=u) for n, la, lo, w, u in CHECKS])


if __name__ == "__main__":
    sys.exit(main())
