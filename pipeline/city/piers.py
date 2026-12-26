"""Jetties, pontoons, yachts in marinas and floating solar farms. Usage, after download.py and build.py: python pipeline/city/piers.py

Decks are polygons, so they go in one file of their own. Everything that repeats, such as piles and yachts, is an item.
See docs/city/piers.md.
"""
import sys

import numpy as np
import shapely

from common import publish
from shore import drawn
from space import Space

from build import load, name_of
from config import OVERTURE_RELEASE

# Decks and items. Keep in step with src/city/piers/index.ts
FIXED, FLOATING, SOLAR, FOUNTAIN = range(4)
PILE, RAIL, MOTOR, SAIL, GUIDE, LAMP = range(1, 7)
MARINAS = {"Republic of Singapore Yacht Club", "Pulau Keppel Marina", "Sentosa Jetty @Cove", "Raffles Marina", "SAF Yacht Club", "Marina Country Club"}
MARINA_M = 330                # piers this close to a marina belong to it
WIDTH = {FIXED: 4, FLOATING: 2.6}
RAILED = 6000                 # square metres. Larger decks are working quays and have no railing
WORKS = [shapely.box(-27000, -23000, -8600, -6900), shapely.box(-1800, 10800, 1200, 13000)]      # Jurong Island, Tuas, Sembawang yard
CHECKS = [("Bedok Jetty", 1.30662, 103.94174, "https://www.openstreetmap.org/#map=17/1.30662/103.94174"),
          ("ONE°15 Marina, Sentosa Cove", 1.2449, 103.8408, "https://www.openstreetmap.org/#map=17/1.2449/103.8408"),
          ("Changi Beach Pier", 1.38811, 104.00036, "https://www.openstreetmap.org/#map=17/1.38811/104.00036"),
          ("Marina at Keppel Bay", 1.2650, 103.8133, "https://www.openstreetmap.org/#map=17/1.2650/103.8133"),
          ("Lim Chu Kang Jetty", 1.44593, 103.70587, "https://www.openstreetmap.org/#map=17/1.44593/103.70587")]


def sides(p, step=None):
    """(middle, outward heading, length) along every straight side of a polygon, cut into steps if asked."""
    p = shapely.geometry.polygon.orient(p)
    for ring in (p.exterior, *p.interiors):
        c = shapely.get_coordinates(ring)
        for a, b in zip(c[:-1], c[1:]):
            d = np.hypot(*(b - a))
            if d < .8:
                continue
            n = max(1, round(d / step)) if step else 1
            for k in range(n):
                yield a + (b - a) * (k + .5) / n, np.arctan2(b[1] - a[1], a[0] - b[0]) % (2 * np.pi), d / n


def hull(x, y, heading, length, beam):
    f, s = np.array([np.sin(heading), np.cos(heading)]) * length / 2, np.array([np.cos(heading), -np.sin(heading)]) * beam / 2
    m = np.array([x, y])
    return shapely.Polygon([m + f + s, m + f - s, m - f - s, m - f + s])


def floats(p):
    """A beam that carries fountains as the string of floats it is, 5.4 m each with a gap, and which way each lies. The
    beam is mapped; where one float ends and the next begins is made up."""
    out, rest = [], p
    while rest.geom_type == "Polygon" and rest.area > 8:
        # One arm: whatever lies along the longest edge. Two arms may be mapped as a single outline
        c = shapely.get_coordinates(shapely.geometry.polygon.orient(rest).exterior)
        k = np.argmax(np.hypot(*(c[1:] - c[:-1]).T))
        a, u = c[k], c[k + 1] - c[k]
        u /= np.hypot(*u)
        inward, face = np.array([-u[1], u[0]]), np.arctan2(u[0], u[1]) % (2 * np.pi)
        across = (c - a) @ inward
        deep = across.max() if across.max() < 9 else 5
        arm = max(shapely.get_parts(rest.intersection(hull(*(a + inward * deep / 2), face, 400, deep + .1))), key=lambda q: q.area)
        along = (shapely.get_coordinates(arm) - a) @ u
        size, n = np.ptp(along), max(1, round(np.ptp(along) / 6))
        for m in range(n):
            q = arm if n == 1 else arm.intersection(hull(*(a + u * (along.min() + (m + .5) / n * size) + inward * deep / 2), face, size / n - .6, 40))
            if q.geom_type == "Polygon" and q.area > 4:
                out.append((q, face))
        rest = max(shapely.get_parts(rest.difference(arm.buffer(.3))), key=lambda q: q.area, default=shapely.Point())
    return out


def yachts(docks, wall):
    """A boat beside every finger of a pontoon, and rows of boats stern-to along the long ones. All made up, but each lies in
    a mapped berth: free water next to a mapped pontoon."""
    rng, out, taken = np.random.default_rng(3), [], []
    shapely.prepare(wall)
    near = lambda q: any(q.intersects(t) for t in taken if abs(t.centroid.x - q.centroid.x) + abs(t.centroid.y - q.centroid.y) < 60)

    def moor(at, face, length, along):
        beam = .24 * length + .9
        off = (beam if along else length) / 2 + .5
        x, y = at + off * np.array([np.sin(face), np.cos(face)])
        heading = (face + (rng.choice([-1, 1]) * np.pi / 2 if along else rng.choice([0, np.pi], p=[.7, .3]))) % (2 * np.pi)
        q = hull(x, y, heading, length, beam + .5)
        if q.intersects(wall) or near(q):
            return
        taken.append(q)
        if rng.random() < .86:
            out.append((x, y, heading, SAIL if length < 17 and rng.random() < .34 else MOTOR, length))

    for p in docks:
        long = []
        for at, face, size in sides(p.simplify(.6)):
            if 7 <= size <= 30:
                moor(at, face, min(size * .92, 26) * rng.uniform(.82, 1), True)
            elif size > 30:
                long.append((at, face, size))
        for at, face, size in long:
            length, u = rng.choice([9, 11, 13, 15]), np.array([np.cos(face), -np.sin(face)])
            slot = .24 * length + 2.2
            for k in range(int(size / slot)):
                moor(at + u * ((k + .5) * slot - size / 2), face, length * rng.uniform(.88, 1), False)
    return out, taken


def main():
    t, g = load("division_area", ["country", "subtype", "geometry"])
    home = shapely.union_all([q for r, q in zip(t.to_pylist(), g) if r["country"] == "SG" and r["subtype"] == "country"])
    shapely.prepare(home)
    ground = drawn()
    land = ground[0].difference(ground[5])
    shapely.prepare(land)
    t, g = load("land_use", ["class", "names", "geometry"])
    marinas = shapely.union_all([q for r, q in zip(t.to_pylist(), g) if name_of(r["names"]) in MARINAS]).buffer(MARINA_M)
    works = shapely.union_all(WORKS)
    t, g = load("infrastructure", ["class", "names", "source_tags", "geometry"])
    jets = shapely.STRtree([q for r, q in zip(t.to_pylist(), g) if r["class"] == "fountain"])
    decks, docks, items = [], [], []
    for r, q in zip(t.to_pylist(), g):
        tags = dict(r["source_tags"] or [])
        if not home.intersects(q):
            continue
        if r["class"] == "generator" and tags.get("floating") == "yes" or r["class"] == "plant" and tags.get("floating") == "yes" and q.area < 60000 and "Testbed" not in (name_of(r["names"]) or ""):
            for p in shapely.get_parts(shapely.make_valid(q)):
                if p.geom_type == "Polygon" and p.area > 60:
                    decks.append((SOLAR, p.simplify(.5)))
        if r["class"] != "pier" or q.geom_type == "Point":
            continue
        inside = marinas.intersects(q)
        kind = FLOATING if tags.get("floating") == "yes" or inside and tags.get("floating") != "no" else FIXED
        # Floats that carry the jets of a light show are no walkway
        if tags.get("floating") == "yes" and len(jets.query(q.buffer(20 if q.area < 40 else 3), predicate="intersects")):
            kind = FOUNTAIN
        if "Line" in q.geom_type:
            q = q.buffer(float(tags.get("width") or WIDTH[kind]) / 2, cap_style="flat", join_style="mitre")
        # keep a little on the land, so that the deck joins it
        dry = shapely.clip_by_rect(land, *q.buffer(30).bounds).buffer(-3, quad_segs=1)
        for p in shapely.get_parts(shapely.make_valid(q).difference(dry)):
            if p.geom_type == "Polygon" and p.area > 6:
                p = p.simplify(.15)
                decks.append((kind, p))
                if inside and kind == FLOATING:
                    docks.append(p)
    # a generator and its plant are often the same outline
    solar = [p for k, p in decks if k == SOLAR]
    decks = [(k, p) for k, p in decks if k != SOLAR] + [(SOLAR, p) for p in shapely.get_parts(shapely.union_all(solar)) if p.area > 60]

    beams = [p for k, p in decks if k == FOUNTAIN]
    decks = [(k, p) for k, p in decks if k != FOUNTAIN]
    for p in beams:
        for q, face in floats(p):
            decks.append((FOUNTAIN, q))
            items.append((q.centroid.x, q.centroid.y, face, LAMP, 1))

    everything = shapely.union_all([p for _, p in decks])
    around = shapely.union_all([shapely.clip_by_rect(land, *p.buffer(60).bounds) for p in docks])
    boats, taken = yachts(docks, shapely.union_all([everything, shapely.make_valid(around)]))
    items += boats
    wet = lambda x, y: not land.contains(shapely.Point(x, y))
    for k, p in decks:
        if k in (SOLAR, FOUNTAIN):
            continue
        inner = p.buffer(-.35)
        for at, face, size in sides(p, 7 if k == FIXED else 18):
            x, y = at - .45 * np.array([np.sin(face), np.cos(face)]) * (1 if k == FIXED else -1)
            if size > 2.5 and wet(x, y):
                items.append((x, y, face, PILE if k == FIXED else GUIDE, 1))
        if k == FIXED and p.area < RAILED and not works.contains(p.centroid) and not inner.is_empty:
            for at, face, size in sides(p, 3):
                x, y = at - .15 * np.array([np.sin(face), np.cos(face)])
                if size > 1.2 and wet(x, y) and everything.contains(shapely.Point(x, y)):
                    items.append((x, y, face, RAIL, size))
    a = np.array(items, float)
    # Nothing stands in a building or on a road. Only the outer edge of a deck keeps its piles and railing beside the road it carries
    space, boat, at = Space(), np.isin(a[:, 3], (MOTOR, SAIL)), shapely.points(a[:, :2])
    edge = np.isin(a[:, 3], (PILE, RAIL)) & (shapely.distance(shapely.boundary(shapely.union_all([p for q, p in decks if q != SOLAR], grid_size=.1)), at) < .7)
    a = a[~(space.built(a[:, :2]) | space.road(a[:, :2]) & ~edge | boat & space.built(a[:, :2], 2))]
    print({n: int((a[:, 3] == k).sum()) for n, k in dict(piles=PILE, rails=RAIL, motor=MOTOR, sail=SAIL, guides=GUIDE, lamps=LAMP).items()}, "decks", np.bincount([k for k, _ in decks]))

    xy, n, rings, kinds, turn = [], [], [], [], []
    for k, p in decks:
        parts = [shapely.get_coordinates(q)[:-1] for q in (p.exterior, *p.interiors)]
        c = shapely.get_coordinates(p.minimum_rotated_rectangle)
        e = max((c[1] - c[0], c[2] - c[1]), key=lambda v: np.hypot(*v)) if len(c) > 2 else np.array([1, 0])
        xy += parts
        n += [len(q) for q in parts]
        rings.append(len(parts))
        kinds.append(k)
        turn.append(round((np.arctan2(e[1], e[0]) % np.pi) / np.pi * 255))
    shape = {"d_xy": ("i4", np.rint(np.concatenate(xy) * 10).ravel()), "d_n": ("u2", n), "d_rings": ("u1", rings), "d_kind": ("u1", kinds), "d_turn": ("u1", turn)}
    # Outlines that boats must stay clear of, read by pipeline/waters.py
    solid = [p for p in shapely.get_parts(shapely.union_all([q.buffer(.5) for q in taken] + [p for k, p in decks if k == SOLAR])) if p.geom_type == "Polygon"]
    keep = [shapely.get_coordinates(p.exterior.simplify(.5))[:-1] for p in solid]
    publish(
        "piers", "Jetties and marinas", a[:, :2], heading=a[:, 2], kind=a[:, 3].astype(int), items={"p_len": ("u1", np.rint(a[:, 4] * 8).clip(1, 255))},
        extra={"decks.bin": shape, "keep.bin": {"k_xy": ("i4", np.rint(np.concatenate(keep) * 10).ravel()), "k_n": ("u2", [len(k) for k in keep])}},
        sources=[dict(name="Piers, pontoons, marinas and floating solar", publisher="OpenStreetMap contributors, through Overture Maps", url="https://overturemaps.org",
                      licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])],
        measured="where every jetty, pontoon and floating solar array is, and its outline",
        estimated="deck heights, piles and railings, the solar panel pattern, which boats are moored, and how the floats of the light show are divided and fitted out",
        stands="any",
        checks=[dict(name=n, lat=a, lon=o, within=150, url=u) for n, a, o, u in CHECKS])


if __name__ == "__main__":
    sys.exit(main())
