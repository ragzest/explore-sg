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
PIER, FRONT, PANEL, DARK, FASCIA, SEAMS, SKYLIGHTS, FLAT, SOFFIT, GLASS, STEEL, PLANT, LETTERS, BANDS, EDGE, GREEN, RED, TEAL, BLUE, TIMBER, CANOPY, WHITE = range(22)
UNDER, OVER = 5.6, 12.        # underside of a building over a road on the ground, and over one on a deck. Halls keep their kerb open up to the roof

# Box in the turned frame (v0, u0, v1, u1), height, wall towards the city, roof, how far the eaves reach out.
# The first box that holds a spot wins. Heights: Terminals 3 and 4 are published, the rest come from satellite heights
PARTS = {
    "Changi Airport Terminal 1": [
        ((-100, 985, 262, 1040), 16, BANDS, SEAMS, 1),        # gate lounges along the north side
        ((-90, 895, 10, 985), 16, BANDS, FLAT, 1),            # west block, as high as its neighbours on a photo
        ((258, 860, 345, 985), 22, BANDS, FLAT, 1),          # east block
        ((10, 855, 258, 985), 19, FRONT, SEAMS, 1.5),         # check-in hall
        ((-20, 770, 262, 855), 0, FRONT, FLAT, 0),            # forecourt towards Jewel: roads and Jewel itself
        ((-100, 600, -40, 895), 16, BANDS, SEAMS, 1),         # link to Terminal 3
        ((300, 600, 350, 860), 20, BANDS, SEAMS, 1),          # link to Terminal 2
        ((-300, 1040, 700, 1700), 16, BANDS, SEAMS, 1.2)],    # piers C and D
    "Changi Airport Terminal 2": [
        ((205, 110, 375, 400), 20, FRONT, SEAMS, 2),          # check-in hall
        ((205, -10, 350, 110), 24, BANDS, FLAT, 1),
        ((205, 400, 308, 600), 21, BANDS, FLAT, 1),
        ((300, 400, 350, 700), 20, BANDS, SEAMS, 1),          # link to Terminal 1
        ((200, -600, 352, -10), 17, BANDS, SEAMS, 1),         # south wing
        ((340, -400, 1100, 700), 17, BANDS, SEAMS, 1.2)],     # piers E and F
    "Changi Airport Terminal 3": [
        ((-125, 36, 90, 345), 25, FRONT, SKYLIGHTS, 1),       # check-in hall
        ((-200, 345, -80, 460), 21, PANEL, SEAMS, 1.5),
        ((-200, -80, -80, 36), 21, PANEL, SEAMS, 1.5),
        ((-80, 345, 60, 520), 18, PANEL, FLAT, .6),
        ((-80, -110, 30, 36), 20, PANEL, FLAT, .6),
        ((-600, -1000, 90, 800), 17, PANEL, SEAMS, 1.2)],     # piers A and B
    "Changi Airport Terminal 4": [
        ((340, -1950, 505, -1600), 25, FRONT, SEAMS, 1.5),       # check-in hall
        ((505, -1950, 640, -1600), 20, PANEL, SEAMS, 1.5),
        ((300, -2200, 1100, -1100), 17, PANEL, SEAMS, 1.2)],  # piers G and H
}

# Letters as strokes on a grid 4 wide and 6 high
STROKES = {"T": "0646 2620", "E": "0006 0646 0343 0040", "R": "0006 0636 3645 4544 4433 3303 2340", "M": "0006 0623 2346 4640", "I": "2026", "N": "0006 0640 4046",
           "A": "0026 2640 1232", "L": "0600 0040", "1": "2026 2615 1030", "2": "0516 1636 3645 4544 4400 0040", "3": "0646 4623 2343 4341 4130 3010 1001", "4": "3036 3602 0242",
           "S": "4536 3616 1605 0504 0413 1333 3342 4241 4130 3010 1001", "G": "4536 3616 1605 0501 0110 1030 3041 4143 4323", "C": "4536 3616 1605 0501 0110 1030 3041",
           "P": "0006 0636 3645 4544 4433 3303", "O": "0105 0516 1636 3645 4541 4130 3010 1001", "H": "0006 4046 0343",
           "e": "0232 3233 3324 2414 1403 0301 0110 1030", "r": "0004 0314 1424", "m": "0004 0424 2420 2444 4440", "i": "0003 0506", "n": "0004 0424 2433 3330", "a": "0424 2433 3330 3000 0002 0232", "l": "0006"}
FLOORS = [(8., 10.2), (13.4, 15.6), (18.8, 21.)]      # panelled bands that stand out from the older wings, metres above the ground
EAVE = 3.2                                            # depth of their roof edge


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
        body = opened(q.difference(shapely.union_all([bridges, lanes])), 5 if wall == FRONT else 1.5)
        out += [(p.simplify(.15), high, z0, wall, roof, eaves) for z0, s in ((0, body), (UNDER, lane), (high - 1.6 if wall == FRONT else OVER, kerb)) for p in polygons(s, 25)]
    print(name, "parts", len(out), "left over", round(rest.area))
    return out


def write(sheets, word, middle, right, z, size, look=LETTERS, bold=.07):
    """Letters from strokes, standing upright. `right` is where a reader's right hand is."""
    wide = [max([int(q[k]) for q in STROKES.get(c, "00 10").split() for k in range(0, len(q), 2)]) + 1.8 for c in word]
    at = np.array(middle) - right * sum(wide) / 12 * size
    for c, w in zip(word, wide):
        for stroke in STROKES.get(c, "").split():
            a, b = (np.array([int(stroke[k]), int(stroke[k + 1])], float) / 6 * size for k in (0, 2))
            f = (b - a) / np.hypot(*(b - a)) * size * bold
            n = np.array([-f[1], f[0]])
            q = [np.append(at + right * (e[0] + .15 * size), z + e[1]) for e in (a - f - n, b + f - n, b + f + n, a - f + n)]
            sheets += [(*np.ravel([q[k] for k in t]), look, 1) for t in ((0, 1, 2), (0, 2, 3))]
        at = at + right * w / 6 * size


def red_letters(sheets, boxes):
    """The airport's name on the roof between gates C3 and B10, on a steel frame. Place, colour and size are read off a photo."""
    top = 16.5
    write(sheets, "SINGAPORE CHANGI AIRPORT", [-78.6, 926.], np.array([0, -1.]), top + .9, 2.3, RED, .1)
    boxes += [(-78.2, 926, 0, .1, 46, z, z + .1, STEEL) for z in (top + 1.1, top + 2.9)]
    boxes += [(-78.2, 926 + k * 3.8, 0, .12, .12, top, top + 3.2, STEEL) for k in range(-6, 7)]


def arches(sheets, boxes, edge):
    """Glass roofs over the kerb of Terminal 2, bent like a bow from a round column out over the drive. Seen on a photo from before the
    expansion of 2023, sizes by eye."""
    reach, half, low, rise = 21., 6.5, 13.2, 3.6
    t = np.linspace(-1, 1, 11)
    v, z = edge - 1.5 - reach * (1 - t) / 2, low + .3 + rise * (1 - t ** 2)
    for u in np.arange(138, 345, 20):
        for i in range(10):
            c = [(v[i], u - half, z[i]), (v[i + 1], u - half, z[i + 1]), (v[i + 1], u + half, z[i + 1]), (v[i], u + half, z[i])]
            sheets += [(*np.ravel([c[k] for k in q]), CANOPY, up) for q in ((0, 1, 2), (0, 2, 3)) for up in (1, -1)]
        # Straight chords below the bow, with struts
        for s in (-half, 0, half):
            boxes.append((edge - 1.5 - reach / 2, u + s, 0, reach + 2, .18, low, low + .3, STEEL))
            boxes += [(v[i], u + s, 0, .14, .14, low + .3, z[i], STEEL) for i in (2, 4, 6, 8)]
        boxes += [(x, u, 0, .3, 2 * half + .3, low, low + .3, STEEL) for x in (v[0], v[-1])]
        boxes += [(edge - 2, u, 0, 1.3, 1.3, 0, low, STEEL), (edge - .9, u, 0, 1.8, .5, low - .5, low, STEEL)]


def grille(halls, high, boxes):
    """Terminal 3's roof ends in an open grille of louvres on steel beams. How far it reaches is read off a photo. Returns its outer edge."""
    v0, u0, v1, u1 = halls.bounds
    out, side = 12., 7.
    z = high - .5
    for v in np.arange(v1 + 1.6, v1 + out, 1.3):
        boxes.append((v, (u0 + u1) / 2, 0, .4, u1 - u0 + 2 * side, z, z + .14, STEEL))
    for u in (*np.arange(u1 + 1.6, u1 + side, 1.3), *np.arange(u0 - 1.6, u0 - side, -1.3)):
        boxes.append(((v0 + v1) / 2 + 20, u, 0, v1 - v0 - 40, .4, z, z + .14, STEEL))
    for v in (v1 + out, v1 + out * .5):
        boxes.append((v, (u0 + u1) / 2, 0, .5, u1 - u0 + 2 * side, z - .45, z + .3, STEEL))
    for u in (u1 + side, u0 - side):
        boxes.append(((v0 + v1) / 2 + 20 + out / 2, u, 0, v1 - v0 - 40 + out, .5, z - .45, z + .3, STEEL))
    for u in np.arange(u0 + 3, u1, 9):
        boxes.append((v1 + out / 2, u, 0, out, .25, z - .3, z, STEEL))
    # Trusses from the glass out over the drive
    for u in np.arange(u0 + 12, u1, 18):
        boxes += [(v1 - .5, u, 0, 17, .5, z - 3.4, z - 2.9, STEEL), (v1 + 8, u, 0, .5, .5, z - 3.4, z - .3, STEEL), (v1 + .5, u, 0, .5, .5, z - 3.4, z - .3, STEEL)]
    return v1 + out + .25


# Terminal 4's roof over the kerb: the mapped outline in the turned frame, and its top. The top is read off an artist's impression
CANOPY_4 = box(349, -1928, 370, -1656), 16.
KERB_4 = back(CANOPY_4[0])


def kerb_4(walls, sheets, boxes):
    """The roof over the kerb of Terminal 4 and the wall of living plants that stands before it."""
    (v0, u0, v1, u1), top = CANOPY_4[0].bounds, CANOPY_4[1]
    low, thin = top - 3.4, top - .5
    def face(look, up, *c):
        sheets.extend((*np.ravel([c[k] for k in q]), look, up) for q in ((0, 1, 2), (0, 2, 3)))
    face(SEAMS, 1, (v0, u0, top), (v1, u0, top), (v1, u1, top), (v0, u1, top))
    face(SOFFIT, -1, (v0, u0, thin), (v1, u0, low), (v1, u1, low), (v0, u1, thin))
    face(FASCIA, 1, (v0, u0, thin), (v1, u0, low), (v1, u0, top), (v0, u0, top))
    face(FASCIA, 1, (v1, u1, low), (v0, u1, thin), (v0, u1, top), (v1, u1, top))
    walls.append((v0, u1, v0, u0, thin, top, FASCIA))
    # Plants in a silver frame, up to the corner of the hall, with timber beside them
    end, high = -1627.5, 19.
    boxes += [(v1 - 1.7, (u1 + end) / 2, 0, 3.4, end - u1, 0, high, STEEL)]
    walls.append((v1 - 3.5, end - 1.2, v1 - 3.5, u1 + 1.2, 6.8, high - 1.2, GREEN))
    write(sheets, "Terminal 4", [v1 - 3.75, (u1 + end) / 2], np.array([0, -1.]), 11.4, 4., WHITE)
    walls.append((v1 - .7, u1, v1 - .7, u1 - 14, 6, low + .2, TIMBER))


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
            lid = EAVE if city == BANDS else .9          # depth of the edge of the roof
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
                        look = PIER if air.distance(spot) < 45 and city != BANDS else city
                        if beside and low > z0:
                            look = PANEL
                        if beside and low > z0 and city == BANDS:
                            look = BANDS
                        if look == FRONT and name.endswith("3") and abs(out[0]) < .5:
                            look = DARK       # its ends are dark, finned glass
                        if look == FRONT and name.endswith("4"):
                            wall(s, e, CANOPY_4[1], high - lid, PANEL)
                            wall(s, e, low, CANOPY_4[1], FRONT)
                            continue
                        # Under a raised part the wall is that of the floors below, without service doors
                        if high - lid > low + .1:
                            wall(s, e, low, high - lid, look)
                    if z0 and not any(q.distance(shapely.Point((a + b) / 2 + out * .4)) < .15 for q, *_ in others):
                        for t in np.arange(1, long, 12):
                            at = a + (b - a) * t / long - out * .7
                            if busy.distance(shapely.Point(at)) > .8 or z0 == UNDER and air.distance(shapely.Point(at)) < 45:
                                boxes.append((*at, 0, .8, .8, 0, z0, STEEL))
            if z0:
                sheet(p, SOFFIT, lambda c: np.full(len(c), z0), -1)

        # Bands of panels between the rows of windows. They stand out .8 m, so each has an underside and a top
        every = shapely.union_all([p for p, *_ in mine])
        for high in sorted({h for _, h, _, city, *_ in mine if city == BANDS}):
            whole = shapely.union_all([p.buffer(.05, join_style="mitre") for p, h, _, city, *_ in mine if h == high and city == BANDS])
            for z0, z1 in FLOORS:
                if z1 > high - EAVE:
                    break
                for p in polygons(whole.buffer(.8, join_style="mitre", mitre_limit=2).simplify(.1), 25):
                    for ring in (p.exterior, *p.interiors):
                        c = shapely.get_coordinates(ring if ring.is_ccw == (ring is p.exterior) else ring.reverse())
                        for a, b in zip(c, c[1:]):
                            if every.distance(shapely.Point((a + b) / 2)) > .3:
                                wall(a, b, z0, z1, EDGE)
                    rim = shapely.union_all(polygons(p.difference(every), .1))
                    sheet(rim, STEEL, lambda c: np.full(len(c), z0), -1)
                    sheet(rim, STEEL, lambda c: np.full(len(c), z1))

        # Roofs of neighbours with the same height and look are one, so that no seam shows where a road runs under
        for key in sorted({(h, r, e, w == BANDS) for _, h, _, w, r, e in mine}):
            high, roof, eaves, old = key
            lid = EAVE if old else .9
            whole = shapely.union_all([p.buffer(.05, join_style="mitre") for p, h, _, w, r, e in mine if (h, r, e, w == BANDS) == key])
            taller = shapely.union_all([p for p, h, *_ in mine if h > high] or [shapely.Polygon()])
            for p in polygons(whole.buffer(eaves, join_style="mitre", mitre_limit=2).difference(taller).simplify(.1), 25):
                for ring in (p.exterior, *p.interiors):
                    c = shapely.get_coordinates(ring if ring.is_ccw == (ring is p.exterior) else ring.reverse())
                    for a, b in zip(c, c[1:]):
                        if taller.distance(shapely.Point((a + b) / 2)) > .1:
                            top = high + (.5 if roof == FLAT else 0)
                            if old:
                                # Panels with a stripe under the coping: green towards the aircraft, blue on the other side
                                stripe = TEAL if air.distance(shapely.Point((a + b) / 2)) < 60 or name.endswith("2") else BLUE
                                wall(a, b, high - lid, top - .8, EDGE)
                                wall(a, b, top - .8, top - .45, stripe)
                                wall(a, b, top - .45, top, FASCIA)
                            else:
                                wall(a, b, high - lid, top, FASCIA)
                sheet(p.difference(whole.buffer(-.1)), SOFFIT, lambda c: np.full(len(c), high - lid), -1)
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
        # The name over the kerb, read from the city side. Its place is a guess but at Terminal 4, the wording is that of the signs
        halls = shapely.union_all([p for p, _, _, city, *_ in mine if city == FRONT])
        tall = max(h for _, h, _, city, *_ in mine if city == FRONT)
        north, south = np.array([0, 1.]), np.array([0, -1.])
        word = f"TERMINAL {name[-1]}"
        if name.endswith("1"):
            write(sheets, word, [134., 845.3], np.array([1., 0]), 13., 3.)
            red_letters(sheets, boxes)
        elif name.endswith("2"):
            write(sheets, word, [halls.bounds[0] - 1.6, (halls.bounds[1] + halls.bounds[3]) / 2], south, tall + .1, 4.)
            arches(sheets, boxes, halls.bounds[0])
        elif name.endswith("3"):
            edge = grille(halls, tall, boxes)
            write(sheets, word, [edge + .1, 190.], north, tall + .1, 4.)
        else:
            kerb_4(walls, sheets, boxes)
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
