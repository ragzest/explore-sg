"""Take small buildings off the street lanes. Usage, after streets.py and nav.py: python pipeline/kerbs.py

The map holds bus shelters, guard posts and kiosks as nameless outlines, which got the height of an unknown building: brown
boxes 7 m high, some of them with a foot in the bus lane. Here
- an outline where the app draws a bus stop goes, because the stop has its own shelter;
- other small nameless ones at the kerb become low open roofs, an estimate;
- what hangs in the air with nothing below comes down first, see grounded();
- whatever still stands on a lane is cut back to the kerb, and goes if hardly anything is left or if its name says that it is temporary.
The lanes are the drawn road surface along the centre line of a public street, the strip that vehicles use, and the asphalt under
the line that a bus or a car drives, see driven(). Driveways and roads under a building do not count. Edits public/data/tiles in
place and changes nothing when run again.
"""
import collections
import json
import sys

import numpy as np
import shapely
from shapely import STRtree

import heights as H
import overlaps as O
import styles as S
from config import OUT, ROOT, TILE_M
from container import unpack
from openings import opened

sys.path.insert(0, str(ROOT / "pipeline" / "city"))
from nearroads import carriageways  # noqa: E402
from placement import BUS_HALF, CAR_HALF, asphalt, buses, lanes as car_lanes  # noqa: E402

CAR, STREET_LEVEL, BRIDGE, SMALLEST_STREET = 1, 5, 16, 5     # as in nav.py
CLEAR_M = 4            # what starts higher than this can be driven under
SMALL_M2 = 160
BAY_M = 6              # small boxes and roofs on posts keep off the road surface this far beyond the lanes too, such as bus bays
ROOF_M = 3.2           # an open roof at the kerb
STOP_M = 6             # an outline this near to the middle of a bus shelter is that shelter
LIFTED = 5             # where build.py puts the underside of what it lifts off a road
THIN_M = 5             # what hangs in the air and is no higher than this is taken for a roof or a bridge
LEAST = 1.             # square metres on the lanes that count


def lanes():
    """Two lists of surfaces at ground level: the lanes of public streets, and those with the bays and islands beside them."""
    line, half = [], []
    for f in sorted((OUT / "nav").glob("*_*.bin")):
        s, at = unpack(f.read_bytes())[1], (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        ok = (s["e_n"] > 1) & (s["e_level"] == STREET_LEVEL) & (s["e_flags"] & BRIDGE == 0) & (s["e_flags"] & CAR > 0) & (s["e_cls"] <= SMALLEST_STREET)
        for i, xy in enumerate(np.split(s["e_xy"].reshape(-1, 2) / 10 + at, np.cumsum(s["e_n"].astype(int))[:-1])):
            if ok[i]:
                line.append(shapely.LineString(xy))
                half.append(s["e_half"][i] / 10)
    strips = shapely.buffer(np.array(line, object), np.array(half), cap_style="flat")
    drawn = np.concatenate([g for _, g in carriageways()])
    a, b = STRtree(drawn).query(strips, predicate="intersects")
    # Vehicles follow the centre line, so the middle of the strip counts even where the drawn surface leaves a gap
    core = shapely.buffer(np.array(line, object), .8 * np.array(half), cap_style="flat")
    wide = shapely.buffer(np.array(line, object), np.array(half) + BAY_M, cap_style="flat")
    c, d = STRtree(drawn).query(wide, predicate="intersects")
    # A street that runs under a building through an opening leaves the building as it is
    return opened(np.concatenate([shapely.intersection(strips[a], drawn[b]), core])), opened(np.concatenate([shapely.intersection(wide[c], drawn[d]), core]))


def driven():
    """The asphalt under the lines that buses and cars drive, which run nearer to the kerb than the centre line tells."""
    path = np.concatenate([shapely.buffer(buses(), BUS_HALF, cap_style="flat"), shapely.buffer(car_lanes(), CAR_HALF, cap_style="flat")])
    a, b = STRtree(asphalt()).query(path, predicate="intersects")
    return opened(shapely.intersection(path[a], asphalt()[b]))


def shelters():
    """The middle of every bus shelter that the app draws."""
    stops = json.loads((ROOT / "public" / "bus" / "bus.json").read_text())["stops"]
    return shapely.points([s[5:7] for s in stops])


def grounded(solids, meta, near, lane):
    """Bring down what hangs in the air. Returns {place in the list: new solid}.

    build.py lifts whatever a road runs into to LIFTED, so small outlines at the kerb hang over the lanes. One that touches a
    building or stands on both sides of the road is a link bridge or a porch and stays up. Others start with nothing below them
    because the map has only their upper floors: those go down to what is under them, unless they are thin, a roof or a bridge."""
    tree, out = STRtree([o.g for o in solids]), {}
    for k, o in enumerate(solids):
        if o.base < 3:
            continue
        by = [solids[j] for j in tree.query(o.g, predicate="dwithin", distance=1) if j != k]
        if any(b.base < o.base - 1 and b.top >= o.base - 1 for b in by):
            continue
        if o.base == LIFTED and o.top < 9:
            off = shapely.difference(o.g, lane(k)) if k in near else o.g
            if o.g.area < SMALL_M2 and not meta[o.key].get("n") and sum(p.area > 3 for p in shapely.get_parts(off)) < 2:
                out[k] = O.Solid(o.g, 0., o.top, 0., o.look, o.key, o.order)
        elif o.top - o.base > THIN_M and not (k in near and o.g.intersection(lane(k)).area > LEAST):
            under = [b.top for b in by if b.g.intersection(o.g).area > .5 * o.g.area]
            low = max(under, default=0.)
            if low < o.base:
                out[k] = O.Solid(o.g, low, o.top, low, o.look, o.key, o.order)
    return out


def nameless(o, meta):
    return not set(meta) - {"o"} and o.look["b_cat"] in (H.OTHER, H.TRANSPORT, H.SHELTER)


def is_small(o, meta):
    return nameless(o, meta) and o.g.area < SMALL_M2 and o.top < 9


def open_roof(o):
    return O.Solid(o.g, o.base, min(o.top, ROOF_M), 0, o.look | dict(b_style=S.CANOPY, b_roof=S.ROOFS["flat"]), o.key, o.order)


def settle(o, meta, road, stop):
    """What one building part becomes: a list of solids."""
    small = is_small(o, meta)
    at_stop = lambda g: small and g.area < 90 and any(shapely.distance(g.centroid, stop) < STOP_M)
    if at_stop(o.g):
        return []
    if road is None or o.g.intersection(road).area < LEAST:
        return [o]
    if "temporary" in meta.get("n", "").lower():     # site offices of a road that has since been built
        return []
    left = O.tidy(shapely.difference(o.g, road.buffer(.3), grid_size=.1), .1)
    if nameless(o, meta) or not left:
        left = [p for p in left if p.area > 4]
        if not left:        # it stands on the lanes with all it has
            return [] if o.g.area < SMALL_M2 else [o]
    left = [p for p in left if not at_stop(p)]
    return [open_roof(o.but(p)) if small else o.but(p) for p in left]


def once(solids, meta, lanes_near, driven_near, bays_near, stops_near, count):
    """One round over the buildings of a tile. Returns what they become."""
    g = np.array([o.g for o in solids], object)
    near, beside = lanes_near(g), stops_near(g)
    for k, found in driven_near(g).items():
        if solids[k].look["b_style"] != S.CANOPY and solids[k].look["b_cat"] != H.SHELTER:     # traffic passes under a roof on posts
            near[k] = near.get(k, []) + found
    for k, found in bays_near(g).items():
        if solids[k].look["b_style"] == S.CANOPY or is_small(solids[k], meta[solids[k].key]):
            near[k] = found             # its posts would stand in the bay
    lane = lambda k: shapely.union_all(near[k])
    down, out = grounded(solids, meta, near, lane), []
    for k, was in enumerate(solids):
        o = down.get(k, was)
        count["brought down to the ground"] += k in down
        new = [o] if o.base >= CLEAR_M else settle(o, meta[o.key], lane(k) if k in near else None, beside[k])
        if len(new) == 1 and new[0].top == o.top and abs(new[0].g.area - o.g.area) < .5:
            new = [o]
        if new != [o]:
            count["bus shelters drawn twice" if not new and beside[k] else "gone" if not new else
                  "open roofs" if new[0].look["b_style"] == S.CANOPY != o.look["b_style"] else "cut back"] += 1
            count["m2"] += round(o.g.area - sum(q.g.area for q in new))
        out += new
    return out


def finder(things, **how):
    """For each outline of a list, which of these things it meets."""
    tree = STRtree(things)

    def find(g):
        near = collections.defaultdict(list)
        for a, b in tree.query(g, **how).T:
            near[a].append(things[b])
        return near
    return find


def main():
    on_lane, in_bay = (finder(g, predicate="intersects") for g in lanes())
    on_path = finder(driven(), predicate="intersects")
    at_stop, count = finder(shelters(), predicate="dwithin", distance=STOP_M), collections.Counter()
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        path, at = OUT / "tiles" / f"{i}.bin", np.array([(tx + .5) * TILE_M, (ty + .5) * TILE_M])
        s, meta = unpack(path.read_bytes())[1], json.loads((OUT / "tiles" / f"{i}.json").read_text())
        first = solids = O.read(s, 10, at, lambda k, s=s: int(s["b_id"][k]), 0, False)
        for _ in range(6 if solids else 0):         # what goes may have been all that held up its neighbour
            out = once(solids, meta, on_lane, on_path, in_bay, at_stop, count)
            if out == solids:
                break
            solids = out
        if solids != first:
            path.write_bytes(O.pack(O.write(s, solids, 10, at)))
    print(dict(count))


if __name__ == "__main__":
    main()
