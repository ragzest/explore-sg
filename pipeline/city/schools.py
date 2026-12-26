"""Where a school meets the street: its gate, the wall with its name, the guard post, and the flagpoles behind them.

    python pipeline/city/schools.py

The grounds and the names of schools are on the map. The gate goes where a mapped road enters the grounds. Everything else is an
estimate, put only where buildings, roads, footpaths, trees and fences leave room. Run it again after any of these change, and
names.py after it, which puts the letters on the wall. See docs/city/schools.md.
"""
import re
import sys
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import publish, scene  # noqa: E402
from config import RAW  # noqa: E402
from decks import Ground  # noqa: E402
from fences import land  # noqa: E402
from gardens import chance, turn_rest  # noqa: E402
from mapped import OSM  # noqa: E402
from obstacles import CITY, UNIT, boundaries, discs, fences, tiles  # noqa: E402
from placement import asphalt, base, footpaths, lots, network  # noqa: E402

SIGN, GATE, HUT, FLAGS = range(4)       # p_kind
WALL = 8.4                              # metres the name wall is long
LETTERS = 36                            # longest name, as in names.py


def box(at, along, way, a, b, near, far):
    return shapely.Polygon([at + along * u + way * v for u, v in ((a, near), (b, near), (b, far), (a, far))])


def garden_walls():
    """The walls that plots.py puts along the street, as lines."""
    out = []
    for mid, s in tiles(CITY / "plots"):
        at, v = s["p_xy"].reshape(-1, 2) * UNIT + mid, np.column_stack([s["p_dx"], s["p_dy"]]) * UNIT
        out.append(np.stack([at - v, at + v], 1))
    return shapely.linestrings(np.concatenate(out))


def entrance(grounds, lane, at, half, side, stands, sign):
    """The nearest place for a gate along its lane, from the edge of the grounds inwards and square to the lane. Or None."""
    d = lane.project(shapely.Point(at))
    for step in (0, 1.5, 3, 5, 7, 9, 12, 15):
        for e in (d - step, d + step)[:1 + (step > 0)]:
            if not 1 < e < lane.length - 1:
                continue
            p, q = (np.array(lane.interpolate(e + t).coords[0]) for t in (-.8, .8))
            m, out = (p + q) / 2, (q - p) / np.hypot(*(q - p))
            if step and not grounds.contains(shapely.Point(m)):
                continue
            if grounds.contains(shapely.Point(m + out * (step + 2))):                   # out is the way to the street
                out = -out
            along = np.array([-out[1], out[0]])
            for more in (0, .5, 1, 1.5, 2):                                             # wider where the kerbs swing out
                w = half + more + .7
                leaf = sorted((-side * (w + .35), -side * (w + .35 + min(w - .3, 3.2))))
                if stands(m, along, out, w - .3, w + .3) and stands(m, along, out, -w - .3, -w + .3) and stands(m, along, out, *leaf, -.6, -.4):
                    gate = m + along * side * w, out, GATE, 2 * w - .6
                    if not frame(gate[0], out, gate[3], side).intersects(sign):
                        return gate
    return None


def frame(at, out, size, side):
    """The ground that a gate from entrance() takes up: its two posts and the open leaf."""
    w, along = size / 2 + .3, np.array([-out[1], out[0]])
    m = at - along * side * w
    leaf = sorted((-side * (w - .3), -side * (w + .35 + min(size * .5, 3.2))))
    return shapely.union_all([box(at, along, out, -.4, .4, -.4, .4), box(m, along, out, *leaf, -.7, .4)])


def words(name):
    """The name in the capitals that names.py can draw, or None."""
    t = re.sub(r"\(.*?\)", "", name.replace("’", "'")).strip().upper()
    return t if 4 <= len(t) <= LETTERS and t.isascii() else None


def main():
    b, water = base()
    ground, ours = Ground(), land()
    shapely.prepare(ours)
    line, flags, _, level, half = network()
    drive = (level == 0) & (flags & 1 > 0)
    roads, wide = line[drive], half[drive]
    flat = level == 0
    spot, radius, soft = discs()
    solid = STRtree(b["geom"][b["base"] < 3.5])
    walk = footpaths()[0]
    paved = STRtree(np.concatenate([asphalt(), shapely.buffer(line[flat], np.maximum(half[flat], .8), cap_style="flat"), lots()]))
    posts = STRtree(np.concatenate([shapely.buffer(shapely.points(spot), radius + .1, quad_segs=2), fences(), water]))
    bare = STRtree(np.concatenate([shapely.buffer(shapely.points(spot), radius + .1, quad_segs=2), water]))
    walks, walls, streets = STRtree(walk), STRtree(np.concatenate([boundaries(), garden_walls()])), STRtree(roads)

    def free(shape, wall=.0):
        return not (solid.query(shape, predicate="dwithin", distance=.5).size or paved.query(shape, predicate="dwithin", distance=.5).size
                    or walks.query(shape, predicate="dwithin", distance=.9).size or posts.query(shape, predicate="dwithin", distance=.15).size
                    or walls.query(shape, predicate="dwithin", distance=wall).size)

    def stands(at, along, out, a, b, near=-.3, far=.3):
        """Whether a post or a leaf of a gate stands clear of buildings, asphalt, footpaths and posts. It may touch the fence it belongs to."""
        shape = box(at, along, out, a, b, near, far)
        return not any(t.query(shape, predicate="intersects").size for t in (solid, paved, walks, bare))

    rows, names, seen = [], [], {}
    for r in pq.read_table(RAW / "land_use.parquet", columns=["class", "names", "geometry"]).to_pylist():
        name = words((r["names"] or {}).get("primary") or "")
        if r["class"] not in ("school", "college") or not name:
            continue
        g = shapely.make_valid(shapely.transform(shapely.from_wkb(r["geometry"]), lambda c: scene(c[:, 0], c[:, 1])))
        parts = [p for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area > 1500]
        if not parts or not ours.contains(g.centroid) or seen.get(name, 1e9) < 300:
            continue
        g = max(parts, key=lambda p: p.area)
        ring = shapely.geometry.polygon.orient(g).exterior
        # ---- where roads come in: the widest first, then the one nearest to a through road
        ways = []
        for j in streets.query(ring, predicate="intersects"):
            for p in getattr(q := roads[j].intersection(ring), "geoms", [q]):
                if p.geom_type == "Point":
                    ways.append((float(wide[j]), p, j))
        ways.sort(key=lambda w: (-min(w[0], 3), round(w[1].x)))
        starts = [(ring.project(p), h, j) for h, p, j in ways[:4]]
        for d, h, j in starts or [(d, 0, None) for d in np.arange(0, ring.length, 12)]:
            a, z = (np.array(ring.interpolate((d + s) % ring.length).coords[0]) for s in (-3, 3))
            if np.hypot(*(z - a)) < 5.5:                                    # a corner
                continue
            along = (z - a) / np.hypot(*(z - a))
            out, at = np.array([along[1], -along[0]]), (a + z) / 2
            if j is None and not streets.query(shapely.Point(at + out * 8), predicate="dwithin", distance=8).size:
                continue
            # ---- the wall beside the gate, just inside the edge of the grounds, on whichever side has room
            place = None
            for off in (h + 1.6, h + 5, h + 9) if j is not None else (0,):
                for s in (1, -1):
                    for back in (.7, 1.8, 3.2):
                        a0, a1 = sorted((s * off, s * (off + WALL))) if off else (-WALL / 2, WALL / 2)
                        if free(box(at, along, -out, a0, a1, back, back + .5), .15) and not walls.query(box(at, along, out, a0, a1, -back, 4), predicate="intersects").size:
                            place = (at + along * (a0 + a1) / 2 - out * (back + .25), s)
                            break
                    if place:
                        break
                if place:
                    break
            if not place:
                continue
            m, s = place
            tilt = np.ptp(ground.at(np.array([m - along * WALL / 2, m, m + along * WALL / 2])))
            if tilt > .8:
                continue
            tone = int(chance(m[None], 1)[0] * 6)
            rows.append((m, out, SIGN, WALL, tone, len(names)))
            names.append(name)
            seen[name] = 0
            if j is not None and 1.4 < h < 5:
                taken = box(m, along, out, -WALL / 2 - .2, WALL / 2 + .2, -.45, .45)
                gate = entrance(g, roads[j], at, h, s, stands, taken)
                if gate:
                    taken = taken.union(frame(gate[0], gate[1], gate[3], s))
                    rows.append((*gate, tone + 8 * (s > 0), 0))
                for o in (h + 2.2, h + 5):
                    c = at - along * s * o - out * 3
                    if free(post := box(c, along, out, -1.5, 1.5, -1.5, 1.5), .1) and not post.intersects(taken):
                        rows.append((c, out, HUT, 2.4, tone, 0))
                        break
            for back in (6, 10, 15, 22, 30):
                c = m - out * back
                if g.contains(shapely.Point(c)) and free(box(c, along, out, -2.4, 2.4, -.4, .4), .5):
                    rows.append((c, out, FLAGS, 4, tone, 0))
                    break
            break
    at, face, kind, size, tone, ref = map(np.array, zip(*rows))
    print(dict(zip(("name walls", "gates", "guard posts", "flagpoles"), np.bincount(kind, minlength=4).tolist())))
    text = np.zeros((len(names), LETTERS), int)
    for i, n in enumerate(names):
        text[i, :len(n)] = np.frombuffer(n.encode("ascii"), "u1")
    signs = kind == SIGN
    publish("schools", "School gates", at, heading=np.arctan2(face[:, 0], face[:, 1]) % (2 * np.pi), kind=kind,
            items={"p_wide": ("u1", np.rint(size * 10)), "p_tone": ("u1", tone), "p_turn": ("i2", turn_rest(face))},
            extra={"signs.bin": {"s_xy": ("i4", np.rint(at[signs] * 40).ravel()), "s_way": ("i2", np.rint(face[signs] * 30000).ravel()), "s_text": ("u1", text)}},
            sources=[OSM], measured="the grounds of each school, its name, and where roads enter",
            estimated="the gates, the walls with the names, the guard posts and the flagpoles: whether they are there, where exactly, and how they look",
            checks=[dict(name=n, lat=la, lon=lo, within=150, url="https://data.gov.sg/datasets/d_a8c3546b26712e35021f3a681d0353ae/view") for n, la, lo in CHECKS])


# Middle of the plot that URA's Master Plan 2019 keeps for the school
CHECKS = [("Raffles Institution", 1.34562, 103.83984), ("Frontier Primary School", 1.33684, 103.69963),
          ("Keming Primary School", 1.34520, 103.75629), ("Bedok South Secondary School", 1.32535, 103.95098)]

if __name__ == "__main__":
    main()
