"""Changi's passenger terminals: walls, roofs and what stands on them. Called by airport.py, see docs/city/airport.md.

The outlines are the mapped ones. Each terminal is cut into parts with a height of their own, laid out in a frame that is
turned like the terminals: v runs across, about east-south-east, and u along, about north-north-east.
"""
import numpy as np
import shapely
from shapely import box

from config import ROOT  # noqa: E402  common.py puts the pipeline folder on the path
from container import unpack  # noqa: E402

TURN = np.radians(23)
ALONG = np.array([np.sin(TURN), np.cos(TURN)])
ACROSS = np.array([ALONG[1], -ALONG[0]])
MIDDLE = np.array([17000., -600.])
# Wall and roof looks. Keep in step with LOOKS in src/city/airport/terminals.ts
PIER, FRONT, PANEL, FINS, FASCIA, SEAMS, SKYLIGHTS, FLAT, SOFFIT, GLASS, STEEL, PLANT, LETTERS = range(13)
UNDER, OVER = 5.6, 12.        # underside of a building over a road on the ground, and over one on a deck. Halls keep their kerb open up to the roof

# Box in the turned frame (v0, u0, v1, u1), height, wall towards the city, roof, how far the eaves reach out.
# The first box that holds a spot wins. Heights: Terminals 3 and 4 are published, the rest come from satellite heights
PARTS = {
    "Changi Airport Terminal 1": [
        ((-100, 985, 262, 1040), 16, PANEL, SEAMS, 1),        # gate lounges along the north side
        ((-90, 895, 10, 985), 23, PANEL, FLAT, .6),           # west block
        ((258, 860, 345, 985), 22, PANEL, FLAT, .6),          # east block
        ((10, 855, 258, 985), 19, FRONT, SEAMS, 1.5),         # check-in hall
        ((-20, 770, 262, 855), 0, FRONT, FLAT, 0),            # forecourt towards Jewel: roads and Jewel itself
        ((-100, 600, -40, 895), 19, PANEL, SEAMS, 1),         # link to Terminal 3
        ((300, 600, 350, 860), 20, PANEL, SEAMS, 1),          # link to Terminal 2
        ((-300, 1040, 700, 1700), 16, PANEL, SEAMS, 1.2)],    # piers C and D
    "Changi Airport Terminal 2": [
        ((205, 110, 375, 400), 20, FRONT, SEAMS, 2),          # check-in hall
        ((205, -10, 350, 110), 24, PANEL, FLAT, .6),
        ((205, 400, 308, 600), 21, PANEL, FLAT, .6),
        ((300, 400, 350, 700), 20, PANEL, SEAMS, 1),          # link to Terminal 1
        ((200, -600, 352, -10), 17, PANEL, SEAMS, 1),         # south wing
        ((340, -400, 1100, 700), 17, PANEL, SEAMS, 1.2)],     # piers E and F
    "Changi Airport Terminal 3": [
        ((-125, 36, 90, 345), 25, FRONT, SKYLIGHTS, 5),       # check-in hall
        ((-200, 345, -80, 460), 21, PANEL, SEAMS, 1.5),
        ((-200, -80, -80, 36), 21, PANEL, SEAMS, 1.5),
        ((-80, 345, 60, 520), 18, PANEL, FLAT, .6),
        ((-80, -110, 30, 36), 20, PANEL, FLAT, .6),
        ((-600, -1000, 90, 800), 17, PANEL, SEAMS, 1.2)],     # piers A and B
    "Changi Airport Terminal 4": [
        ((340, -1950, 505, -1600), 25, FINS, SEAMS, 3),       # check-in hall
        ((505, -1950, 640, -1600), 20, PANEL, SEAMS, 1.5),
        ((300, -2200, 1100, -1100), 17, PANEL, SEAMS, 1.2)],  # piers G and H
}

# Letters as strokes on a grid 4 wide and 6 high
STROKES = {"T": "0646 2620", "E": "0006 0646 0343 0040", "R": "0006 0636 3645 4544 4433 3303 2340", "M": "0006 0623 2346 4640", "I": "2026", "N": "0006 0640 4046",
           "A": "0026 2640 1232", "L": "0600 0040", "1": "2026 2615 1030", "2": "0516 1636 3645 4544 4400 0040", "3": "0646 4623 2343 4341 4130 3010 1001", "4": "3036 3602 0242"}


# Boxes that belong to one terminal: middle (v, u), heading, width, length, from, to, look. Sizes of the canopy of Terminal 1
# and the gallery of Terminal 4 are published, the rest is made up
EXTRAS = {
    "Changi Airport Terminal 1": [
        (134, 940, 0, 204, 11, 20.2, 23.4, GLASS), (134, 940, 0, 207, 14, 23.4, 24, STEEL),      # glazed ridge along the hall
        *((134 + s * 60, 962, 0, 40, 5, 20.2, 22.2, GLASS) for s in (-1, 0, 1)),
        (134, 853.5, 0, 204, 16, 12.2, 12.9, STEEL),                                             # canopy over the kerb
        *((134 + k * 12, 856, 0, .5, 21, 12.9, 13.6, STEEL) for k in range(-8, 9))],
    "Changi Airport Terminal 2": [(292, 255, 0, 14, 240, 21.4, 24.2, GLASS), (292, 255, 0, 17, 243, 24.2, 24.8, STEEL)],
    "Changi Airport Terminal 4": [(440, -1785, 0, 18, 300, 26.4, 28, GLASS)],                    # skylight of the central gallery
}


def turned(shape):
    return shapely.transform(shape, lambda p: np.column_stack([(p - MIDDLE) @ ACROSS, (p - MIDDLE) @ ALONG]))


def back(shape):
    return shapely.transform(shape, lambda p: MIDDLE + p[:, :1] * ACROSS + p[:, 1:] * ALONG)


def polygons(shape, least=1.):
    return [q for q in shapely.get_parts(shape) if q.geom_type == "Polygon" and q.area > least]


def opened(shape, by):
    """Without the parts that are narrower than twice `by`."""
    return shape.buffer(-by, join_style="mitre").buffer(by, join_style="mitre").intersection(shape)


def ramps(area):
    """Road decks as the app draws them, with their ramps from where a car no longer fits under them."""
    s = unpack((ROOT / "public" / "data" / "decks.bin").read_bytes())[1]
    xy, lift, out, k = s["d_xy"].reshape(-1, 2) / 10, s["d_lift"] / 100, [], 0
    for n in s["d_n"].astype(int):
        p, up, wide = xy[k:k + n], lift[k:k + n], np.maximum(s["d_left"][k:k + n], s["d_right"][k:k + n]) / 10
        k += n
        if n > 1 and up.max() > .5 and area.distance(shapely.MultiPoint(p)) < 20:
            out += [shapely.LineString(p[i:i + 2]).buffer(max(wide[i:i + 2]) + 1) for i in range(n - 1)]
    return shapely.union_all(out)


def parts(name, outline, roads, decks, keep):
    """(shape in the turned frame, height, underside, wall, roof, eaves) of every part of a terminal."""
    rest = turned(outline)
    out = []
    lanes, bridges = turned(roads), turned(decks)
    for (v0, u0, v1, u1), high, wall, roof, eaves in PARTS[name]:
        q = shapely.make_valid(rest.intersection(box(v0, u0, v1, u1)))
        rest = shapely.make_valid(rest.difference(box(v0, u0, v1, u1)))
        if not high:
            continue
        q = opened(q.difference(turned(keep)), .8)
        kerb = opened(q.intersection(bridges), .4) if high > OVER + 2 else shapely.Polygon()
        lane = opened(q.intersection(lanes).difference(kerb), .4)
        # Of a hall only the hall itself stays. What the outline has beyond the kerb is roof
        body = opened(q.difference(shapely.union_all([bridges, lanes])), 5 if wall in (FRONT, FINS) else 1.5)
        out += [(p.simplify(.15), high, z0, wall, roof, eaves) for z0, s in ((0, body), (UNDER, lane), (high - 1.6 if wall in (FRONT, FINS) else OVER, kerb)) for p in polygons(s, 25)]
    print(name, "parts", len(out), "left over", round(rest.area))
    return out


def terminals(rows, roads, stands, keep):
    """Sections of terminals.bin. `rows` are mapped buildings with `shape` and `name`, `stands` is where aircraft park."""
    rng = np.random.default_rng(3)
    walls, sheets, boxes, places = [], [], [], []
    air = turned(stands)
    shapely.prepare(air)

    def wall(a, b, z0, z1, look):
        walls.append((*a, *b, z0, z1, look))

    def sheet(shape, look, height, up=1):
        """Any flat or bent surface. `height` gives metres above the ground for an array of points."""
        for t in shapely.get_parts(shapely.constrained_delaunay_triangles(shape)):
            p = shapely.get_coordinates(t)[:3]
            sheets.append((*np.column_stack([p, height(p)]).ravel(), look, up))

    for name in PARTS:
        outline = shapely.union_all([shapely.make_valid(r["shape"]) for r in rows if r["name"] == name])
        centre = turned(outline.representative_point()).coords[0]
        first = len(walls), len(sheets), len(boxes)
        near = outline.buffer(40)
        lanes, decks = roads.intersection(near), ramps(outline)
        mine = parts(name, outline, lanes, decks, keep)
        busy = turned(shapely.union_all([lanes, decks]))
        tree = shapely.STRtree([p for p, *_ in mine])
        for i, (p, high, z0, city, roof, eaves) in enumerate(mine):
            others = [(mine[j][0], mine[j][1], mine[j][2]) for j in tree.query(p, "dwithin", distance=.3) if j != i]
            lid = .9          # depth of the edge of the roof
            for ring in (p.exterior, *p.interiors):
                c = shapely.get_coordinates(ring if ring.is_ccw == (ring is p.exterior) else ring.reverse())
                for a, b in zip(c, c[1:]):
                    long = np.hypot(*(b - a))
                    if long < .05:
                        continue
                    out = np.array([b[1] - a[1], a[0] - b[0]]) / long
                    n = max(1, round(long / 45))
                    for k in range(n):
                        s, e = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
                        spot = shapely.Point((s + e) / 2 + out * .4)
                        beside = [(h, z) for q, h, z in others if q.distance(spot) < .15]
                        low = z0
                        if beside:
                            h, z = max(beside)
                            if h >= high and z <= z0:
                                continue
                            if h < high and z <= z0:
                                low = h
                        look = PIER if air.distance(spot) < 45 and city != FINS else city
                        if beside and low > z0:
                            look = PANEL
                        # Under a raised part the wall is that of the floors below, without service doors
                        wall(s, e, low, high - lid, look)
                    if z0 and not any(q.distance(shapely.Point((a + b) / 2 + out * .4)) < .15 for q, *_ in others):
                        for t in np.arange(1, long, 12):
                            at = a + (b - a) * t / long - out * .7
                            if busy.distance(shapely.Point(at)) > .8 or z0 == UNDER and air.distance(shapely.Point(at)) < 45:
                                boxes.append((*at, 0, .8, .8, 0, z0, STEEL))
            if z0:
                sheet(p, SOFFIT, lambda c: np.full(len(c), z0), -1)

        # Roofs of neighbours with the same height and look are one, so that no seam shows where a road runs under
        for key in sorted({(h, r, e) for _, h, _, _, r, e in mine}):
            high, roof, eaves = key
            whole = shapely.union_all([p.buffer(.05, join_style="mitre") for p, h, _, _, r, e in mine if (h, r, e) == key])
            taller = shapely.union_all([p for p, h, *_ in mine if h > high] or [shapely.Polygon()])
            for p in polygons(whole.buffer(eaves, join_style="mitre", mitre_limit=2).difference(taller).simplify(.1), 25):
                for ring in (p.exterior, *p.interiors):
                    c = shapely.get_coordinates(ring if ring.is_ccw == (ring is p.exterior) else ring.reverse())
                    for a, b in zip(c, c[1:]):
                        if taller.distance(shapely.Point((a + b) / 2)) > .1:
                            wall(a, b, high - .9, high + (.5 if roof == FLAT else 0), FASCIA)
                sheet(p.difference(whole.buffer(-.1)), SOFFIT, lambda c: np.full(len(c), high - .9), -1)
                if roof == SEAMS:
                    # Metal roofs rise from the edge in two gentle steps, and are level in the middle
                    ring = p
                    rise = [(0, 0), (3, .75), (7, 1.35), (12, 1.7)]
                    for (d0, z0), (d1, z1) in zip(rise, rise[1:]):
                        inner = p.buffer(-d1, join_style="mitre")
                        band = ring.difference(inner)
                        sheet(band, SEAMS, lambda c: high + z0 + (z1 - z0) * np.clip((shapely.distance(p.exterior, shapely.points(c)) - d0) / (d1 - d0), 0, 1))
                        ring = inner
                    if not ring.is_empty:
                        sheet(ring, SEAMS, lambda c: np.full(len(c), high + 1.7))
                else:
                    sheet(p, roof, lambda c: np.full(len(c), high + 0.))
                # Cooling plant, ducts and hatches: made up
                free = p.buffer(-8).difference(shapely.union_all([box(v - w / 2 - 2, u - l / 2 - 2, v + w / 2 + 2, u + l / 2 + 2) for v, u, _, w, l, *_ in EXTRAS.get(name, [])]))
                if free.is_empty or roof == SKYLIGHTS:
                    continue
                top = high + (1.6 if roof == SEAMS else 0)
                v0, u0, v1, u1 = free.bounds
                spots, tries = [], int(p.area / (420 if roof == FLAT else 1500))
                for _ in range(tries * 4):
                    if len(spots) >= tries:
                        break
                    at = np.array([round(rng.uniform(v0, v1) / 6) * 6, round(rng.uniform(u0, u1) / 9) * 9])
                    w, l, up = rng.choice([2.4, 3.6, 5]), rng.choice([3, 6, 8]), rng.uniform(1.2, 2.8)
                    if not free.contains(box(at[0] - w / 2, at[1] - l / 2, at[0] + w / 2, at[1] + l / 2)) or any(np.abs(at - s).max() < 8 for s in spots):
                        continue
                    spots.append(at)
                    boxes.append((*at, 0, w, l, top, top + up, PLANT))
        if name.endswith("1"):
            sheet(box(32, 845.5, 236, 861.5), SOFFIT, lambda c: np.full(len(c), 12.15), -1)      # under the canopy below
        # The name over the kerb, read from the city side. Its place is a guess, the wording is that of the signs
        halls = shapely.union_all([p for p, _, _, city, *_ in mine if city in (FRONT, FINS)]).bounds
        tall = max(h for _, h, _, city, *_ in mine if city in (FRONT, FINS))
        if name.endswith("1"):
            corner, right, z, size = np.array([134., 845.3]), np.array([1., 0]), 13., 3.
        elif name.endswith("3"):
            corner, right, z, size = np.array([halls[2] + 4.6, 190.]), np.array([0, 1.]), tall + .1, 4.
        else:
            corner, right, z, size = np.array([halls[0] - 1.6, (halls[1] + halls[3]) / 2]), np.array([0, -1.]), tall + .1, 4.
        word = f"TERMINAL {name[-1]}"
        for i, c in enumerate(word):
            for stroke in STROKES.get(c, "").split():
                a, b = (np.array([int(stroke[k]), int(stroke[k + 1])], float) / 6 * size for k in (0, 2))
                f = (b - a) / np.hypot(*(b - a)) * size * .07
                n = np.array([-f[1], f[0]])
                q = [np.append(corner + right * (e[0] + (i - len(word) / 2) * size * .95), z + e[1]) for e in (a - f - n, b + f - n, b + f + n, a - f + n)]
                for t in ((0, 1, 2), (0, 2, 3)):
                    sheets.append((*np.ravel([q[k] for k in t]), LETTERS, 1))
        boxes += EXTRAS.get(name, [])
        places.append((centre, len(walls) - first[0], len(sheets) - first[1], len(boxes) - first[2]))

    w, t, b = np.array(walls), np.array(sheets), np.array(boxes, float)
    origin = np.array([c for c, *_ in places])
    of = lambda k: np.repeat(np.arange(len(places)), [p[k] for p in places])
    move = lambda pts, k: np.rint((pts - origin[of(k)]) * 20)
    print("terminals: walls", len(w), "roof triangles", len(t), "boxes", len(b))
    return {"t_at": ("i4", np.rint((MIDDLE + origin[:, :1] * ACROSS + origin[:, 1:] * ALONG) * 20).ravel()),
            "t_n": ("u2", [n for p in places for n in p[1:]]),
            "w_xy": ("i2", np.hstack([move(w[:, :2], 1), move(w[:, 2:4], 1)]).ravel()), "w_z": ("u2", np.rint(w[:, 4:6] * 20).ravel()), "w_look": ("u1", w[:, 6]),
            "f_xy": ("i2", np.stack([move(t[:, i:i + 2], 2) for i in (0, 3, 6)], 1).ravel()), "f_z": ("u2", np.rint(t[:, [2, 5, 8]] * 20).ravel()),
            "f_look": ("u1", t[:, 9]), "f_up": ("u1", t[:, 10] > 0),
            "x_xy": ("i2", move(b[:, :2], 3).ravel()), "x_size": ("u2", np.rint(b[:, 3:7] * 20).ravel()), "x_look": ("u1", b[:, 7])}
