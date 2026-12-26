"""Ways through the void decks of HDB blocks, for people on foot. Used by city/people.py; `node tools/void-decks.mjs` has to run first.

Where OpenStreetMap has a footpath under a block, that is the way. Few are mapped, although residents cut through nearly every
void deck, so the other blocks get straight ways across, between the lifts and the furniture that the app draws. Those are a guess.
"""
import json
import multiprocessing
from contextlib import contextmanager
from functools import cache

import numpy as np
import shapely
import shapely.affinity
from shapely import STRtree

from config import RAW
from decks import Ground
from obstacles import discs, fences
from placement import SLACK, asphalt, metres_wet, opened_decks, walls
from roads import pieces

WIDE = .5            # half the width of a way
CLEAR = .3           # metres between somebody in the middle of it and what stands there
APRON = 18           # metres from the block to the nearest footpath, at most
STEP = .45           # metres from the ground up to the floor: more needs stairs, and those are not drawn
LOBBY = 1.6          # metres in front of the lift doors where a way ends
APART = 24           # metres between two guessed ways through one block


@contextmanager
def fork(work, jobs):
    """Runs a function on four processors that all see what is loaded here."""
    global TASK
    TASK = work
    with multiprocessing.get_context("fork").Pool(4) as pool:
        yield pool.imap(task, jobs, chunksize=50)


def task(n):
    return TASK(n)


@cache
def blocks():
    return json.loads((RAW / "people" / "decks.json").read_text())


def covers():
    """The blocks as roofs over their void decks."""
    g = np.array([shapely.Polygon(b["ring"]) for b in blocks()], object)
    return np.where(shapely.is_valid(g), g, shapely.buffer(g, 0))


def dense(p, ring):
    """The points of a way, with more of them at the edge of the floor and under the block, and which lie on the floor."""
    g = shapely.LineString(p)
    cut = shapely.intersection(g, ring)
    a, b = sorted(g.project(shapely.Point(c)) for c in (cut.coords[0], cut.coords[-1]))
    a = a or -1          # begins at the lifts
    # Up the kerb in one step
    inner = np.linspace(a + .1, b - .1, max(2, int((b - a) / 6) + 1))
    s = np.unique(np.r_[0, [g.project(shapely.Point(c)) for c in p], a - .25, inner, b + .25, g.length].clip(0, g.length))
    return shapely.get_coordinates(shapely.line_interpolate_point(g, s)), (s > a) & (s < b)


def passages(line):
    """Lines with their height above the ground and half width, as with_bridges() of people.py wants them, and where they meet the paths."""
    found, land = blocks(), Ground()
    rings = np.array([shapely.Polygon(b["ring"]) for b in found], object)
    lifts = [shapely.affinity.rotate(shapely.box(x - b["core"][0], y - b["core"][1], x + b["core"][0], y + b["core"][1]), b["angle"], use_radians=True) for b in found for x, y in b["cores"]]
    rings = np.where(shapely.is_valid(rings), rings, shapely.buffer(rings, 0))
    net, solid, road, decks = STRtree(line), STRtree(np.concatenate([opened_decks(walls()), shapely.buffer(fences(), .05), lifts])), STRtree(asphalt()), STRtree(rings)
    spot, radius, soft = discs()
    things = STRtree(shapely.points(spot[~soft]))
    wide = radius[~soft]
    mapped = np.array([p["geom"] for p in pieces() if p["cls"] == 7 and p["kind"] != "steps" and not p["bridge"] and p["level"] <= 0], object)
    q, hit = decks.query(mapped, predicate="intersects")
    real = {}
    for a, b in zip(q, hit):
        real.setdefault(b, []).append(a)

    def meet(end, back):
        """Where a way that leaves the block here comes to a path: straight ahead if there is one, or else the nearest."""
        u = (end - back) / max(np.hypot(*(end - back)), 1e-6)
        ray, tip, best = shapely.LineString([end, end + u * APRON]), shapely.Point(end + u), None
        for k in net.query(ray, predicate="intersects"):
            for c in shapely.get_coordinates(shapely.intersection(ray, line[k])):
                d = np.hypot(*(c - end))
                if best is None or d < best[0]:
                    best = d, k, c
        if best is None:
            near = net.query(tip, predicate="dwithin", distance=APRON)
            if not len(near):
                return None
            k = near[np.argmin(shapely.distance(line[near], tip))]
            best = 0, k, np.array(shapely.shortest_line(tip, line[k]).coords[1])
        return best[1], np.rint(best[2] * 10) / 10

    def tied(p, b, ring, lift):
        """The way from the path on one side to the path on the other, or with `lift` from there to the path. Nothing if there is none."""
        ends = [None if lift else meet(p[0], p[1]), meet(p[-1], p[-2])]
        if ends[1] is None or not (lift or ends[0]):
            return None
        whole = np.concatenate([p if lift else [ends[0][1], *p], [ends[1][1]]])
        whole = whole[np.r_[True, np.hypot(*np.diff(whole, axis=0).T) > .05]]
        g = shapely.LineString(whole)
        if not lift and np.hypot(*(ends[0][1] - ends[1][1])) < .6 * g.length or not g.is_simple:
            return None
        inside = shapely.intersection(g, ring)
        if inside.geom_type != "LineString" or inside.length < 3 or g.length > 90:
            return None
        if len(solid.query(g, predicate="dwithin", distance=WIDE)) or sum(g.intersection(road.geometries[k]).length for k in road.query(g, predicate="intersects")) > SLACK:
            return None
        if len(b["posts"]) and (shapely.distance(shapely.points([c[:2] for c in b["posts"]]), g) < np.array([c[2] for c in b["posts"]]) + CLEAR).any():
            return None
        near = things.query(g, predicate="dwithin", distance=2)
        if (shapely.distance(things.geometries[near], g) < wide[near] + CLEAR).any():
            return None
        # Other blocks have their own ways
        if len(decks.query(g, predicate="intersects")) > 1 or metres_wet(np.array([g]))[0]:
            return None
        at, on = dense(whole, ring)
        up = np.where(on, b["floor"] - land.at(at), 0)
        if up.max() > STEP or up.min() < -.05:
            return None
        return np.column_stack([at, np.maximum(up, 0)]), [e for e in ends if e], g

    def through(n):
        """The ways of one block: how each was found, its points and its ends."""
        b, ring, out = found[n], rings[n], []
        c, s = np.cos(b["angle"]), np.sin(b["angle"])
        along, across, mid = np.array([c, s]), np.array([-s, c]), np.array([b["x"], b["y"]])
        tries = []
        for k in real.get(n, []):
            part = shapely.intersection(mapped[k], shapely.buffer(ring, .6))
            if part.geom_type == "LineString" and part.length > 4:
                p = shapely.get_coordinates(shapely.simplify(part, .1))
                u = p[-1] - p[0]
                side = np.array([-u[1], u[0]]) / max(np.hypot(*u), 1e-6)
                # Maps disagree by a metre or two, and the columns are ours
                tries += [(0, k, p + side * o) for o in sorted(np.arange(-3.5, 3.6, .5), key=abs)]
        for o in sorted(np.arange(-b["w"] + 1.5, b["w"] - 1.4, .7), key=lambda o: min([abs(o)] if not b["cores"] else [-min(np.abs((np.array(b["cores"]) - mid) @ along - o))])):
            tries.append((1, None, np.array([mid + along * o - across * (b["d"] + .6), mid + along * o + across * (b["d"] + .6)])))
        # And from the lifts to the path, where only one side has one
        for x, y in b["cores"]:
            for side in (1, -1):
                for o in (0, .9, -.9, 1.8, -1.8):
                    p = np.array([x, y]) + across * side * (b["core"][1] + LOBBY) + along * o
                    tries.append((2, (x, y), np.array([p, p + across * side * max(b["d"] + .6 - b["core"][1] - LOBBY, .5)])))
        have, used = [], set()
        for guess, k, p in tries:
            if guess and len(have) > b["w"] * 2 / 30 or k in used or guess == 2 and any(h.distance(shapely.Point(p[0])) < APART / 2 for h in have):
                continue
            if guess == 1 and any(h.distance(shapely.LineString(p)) < APART for h in have):
                continue
            got = tied(p, b, ring, guess == 2)
            if not got:
                continue
            way, ends, g = got
            if any(h.distance(g) < 2 for h in have):
                continue
            have.append(g)
            used |= {k} - {None}
            out.append((guess, way, ends))
        return out

    out, cuts, count = [], {}, [0, 0, 0]
    with fork(through, range(len(found))) as done:
        for guess, way, ends in (w for ways in done for w in ways):
            count[guess] += 1
            out.append((way, WIDE))
            for l, at in ends:
                cuts.setdefault(l, []).append(tuple(at))
    print(f"{sum(count)} ways through void decks, {count[0]} of them mapped, {count[1]} guessed and {count[2]} only to the lifts", flush=True)
    return out, cuts
