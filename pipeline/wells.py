"""The ways into the ground at MRT exits: from the nearest footpath through the door of a glass entrance and down its escalators.

The doors come from the exits part. Where the escalators lie behind them follows src/city/exits/index.ts, which draws them:
keep the two in step."""
import collections

import numpy as np
import shapely
from shapely.strtree import STRtree

from container import unpack
from obstacles import CITY
from placement import SLACK, asphalt, metres_wet, walls

# Metres: how far a footpath may be from a door, from the door to the first step, and the slope of an escalator (30 degrees)
REACH, STEP, SLOPE = 25, 1.6, .577
# Length and half the width of the way down, largest first
SIZES = ((6.4, 2.1), (6.4, 1.6), (5, 2.1), (5, 1.6), (4, 1.3), (3, 1))


def outlines():
    """The glass houses over the escalators, and for each its first door: x, y, the way out of it and half its width."""
    s = unpack((CITY / "exits" / "entrances.bin").read_bytes())[1]
    n = s["e_n"].astype(int)
    ring = shapely.polygons([shapely.linearrings(p) for p in np.split(s["e_xy"].reshape(-1, 2) / 100, np.cumsum(n)[:-1])])
    of, first = np.unique(s["o_ring"], return_index=True)
    out = s["o_out"].reshape(-1, 2)[first].astype(float)
    return ring, of, s["o_xy"].reshape(-1, 2)[first] / 100, out / np.hypot(*out.T)[:, None], s["o_half"][first] / 10


def wells(line):
    """Lines from the paths down into the entrances, in the form that overhead() has."""
    ring, of, door, out, half = outlines()
    ground, solid, road = STRtree(line), STRtree(np.concatenate([walls(), ring])), STRtree(asphalt())
    down, cuts = [], collections.defaultdict(list)
    for r, at, o, h in zip(of, door, out, half):
        side = np.array([o[1], -o[0]])
        c = lambda a, b: at - o * a + side * b
        fits = lambda l, w: shapely.contains_xy(ring[r], *np.array([c(a, b * 1.12) for a in (STEP, STEP + l) for b in (w, -w)]).T).all()
        size = next(((l, w) for l, w in SIZES if w <= h + .8 and fits(l, w)), None)
        if not size:
            continue
        near = c(-1.2, 0)
        for l in sorted(ground.query(shapely.Point(near), predicate="dwithin", distance=REACH), key=lambda l: line[l].distance(shapely.Point(near)))[:6]:
            s = line[l].project(shapely.Point(near))
            s = 0 if s < 1.5 else line[l].length if s > line[l].length - 1.5 else s
            p = np.rint(np.array(line[l].interpolate(s).coords[0]) * 10) / 10
            way = shapely.LineString([p, near])
            free = way.length < .1 or not any(way.intersection(solid.geometries[k]).length > .05 for k in solid.query(way, predicate="intersects"))
            if free and not any(way.intersection(road.geometries[k]).length > SLACK for k in road.query(way, predicate="intersects")) and metres_wet(np.array([way]))[0] == 0:
                break
        else:
            continue
        if 0 < s < line[l].length:
            cuts[l].append(p)
        # Down the middle. The width given is the way to the middle of the escalators at both sides: crowd.ts keeps people to their left
        deep = max(size[0] * SLOPE, 2.1)
        down.append((np.array([[*p, 0], [*near, 0], [*c(.4, 0), .06], [*c(STEP, 0), .06], [*c(STEP + size[0], 0), -deep]]), size[1] * .68))
    print(f"{len(down)} ways into MRT entrances, of {len(of)} with a door", flush=True)
    return down, cuts
