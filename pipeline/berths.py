"""Berths in the bus interchanges inside a building. Usage: python pipeline/berths.py, after city/tunnels.py and buslanes.py

Buses there drive through halls (the tunnels part). A berth is a raised platform between the left side of the bus and the
wall of the hall. Nobody publishes where berths are, so they go wherever the hall has the room and no bus passes.
"""
import json

import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

from placement import BUS_HALF, CITY, PUBLIC, buses, lines, unpack

LONG, PITCH = 12.4, 12.8        # metres of platform at one berth, and from berth to berth
EDGE = BUS_HALF + .35           # from the middle of the bus to the platform
DEEP = np.arange(4.4, 2, -.2)   # metres from the platform's edge to the wall
CLEAR = BUS_HALF + .25          # around the line of any bus
YARD = 260                      # metres at either end of a service within which it looks for a berth, as in src/travel/busroute.ts
AROUND = 260
MOST = 30


def box(x, y, way, a, b, near, far):
    """A rectangle beside a bus: from a to b metres ahead of its middle, and from near to far metres to its left."""
    s, c = np.sin(way), np.cos(way)
    at = lambda f, l: np.stack([x + s * f - c * l, y + c * f + s * l], -1)
    return shapely.polygons(np.stack([at(a, near), at(b, near), at(b, far), at(a, far)], -2))


def yard_lines(bus, code):
    """The first and the last stretch, in the yard, of every service that begins or ends at a stop."""
    ends = np.cumsum(bus["leg_n"].astype(int))
    step = bus["leg_step"].reshape(-1, 2).astype(int)
    first = np.r_[0, np.cumsum(bus["trip_n"].astype(int))]
    for t, n in enumerate(bus["trip_n"].astype(int)):
        for k, out in ((0, True), (n - 1, False)):
            if bus["trip_stops"][first[t] + k] != code:
                continue
            leg = bus["trip_legs"][first[t] - t + (0 if out else n - 2)]
            at, m = ends[leg], bus["leg_n"][leg]
            xy = (bus["leg_start"][leg * 2:leg * 2 + 2] + np.r_[np.zeros((1, 2), int), step[at - m - leg:at - leg - 1]].cumsum(0)) / 4
            xy = xy[np.r_[True, np.any(np.diff(xy, axis=0), axis=1)]]
            along = np.r_[0, np.hypot(*np.diff(xy, axis=0).T).cumsum()]
            s = np.arange(6, min(YARD, along[-1]) - 6, 2)
            yield np.column_stack([np.interp(s if out else along[-1] - s, along, xy[:, i]) for i in (0, 1)]), np.column_stack([np.interp((s if out else along[-1] - s) + 1, along, xy[:, i]) for i in (0, 1)])


def berths(line, hall, services):
    """Berths (x, y, heading, depth) along the lines of buses inside a hall. x and y are the middle of a waiting bus."""
    p = shapely.get_coordinates(line).reshape(-1, 2, 2)
    a, d = p[:, 0], p[:, 1] - p[:, 0]
    at = np.arange(0, 1, .125)
    c = (a[:, None] + d[:, None] * at[:, None]).reshape(-1, 2)
    way = np.repeat(np.arctan2(d[:, 0], d[:, 1]) % (2 * np.pi), len(at))
    passing = shapely.union_all(shapely.buffer(line, CLEAR))
    shapely.prepare([passing, hall])
    deep = np.zeros(len(c))
    for far in DEEP:
        g = box(*c.T, way, -LONG / 2, LONG / 2, EDGE, EDGE + far)
        ok = (deep == 0) & shapely.contains(hall, g) & ~shapely.intersects(passing, g)
        deep[ok] = far
    ok = deep > 0
    c, way, deep = c[ok], way[ok], deep[ok]
    got = []
    # Which services pass each place on their way out or in
    passes = np.zeros((len(c), len(services)), bool)
    for k, (p, q) in enumerate(services):
        if len(p):
            d, i = cKDTree(p).query(c)
            w = np.arctan2(*(q - p)[i].T)
            passes[:, k] = (d < 4) & (np.cos(w - way) > .97)
    room = box(*c.T, way, -PITCH / 2 + .05, PITCH / 2 - .05, -BUS_HALF, EDGE + deep)
    free = np.ones(len(c), bool)
    while free.any() and len(got) < MOST:
        # First so that every service has one, then beside those that are there, so that rows have no odd gaps
        new = passes[:, ~passes[got].any(0)].sum(1) * free
        near = np.min([np.hypot(*(c - c[g]).T) + 9 * (np.cos(way - way[g]) < .9) for g in got], axis=0) if got else np.zeros(len(c))
        k = np.argmax(new - near / 1e4) if new.any() else np.flatnonzero(free)[np.argmin(near[free])]
        got.append(k)
        free &= shapely.area(shapely.intersection(room, room[k])) < .3
    # Numbered from one end to the other
    rest, order = list(got), []
    if rest:
        order.append(rest.pop(int(np.argmax(np.hypot(*(c[rest] - c[rest].mean(0)).T)))))
    while rest:
        order.append(rest.pop(int(np.argmin(np.hypot(*(c[rest] - c[order[-1]]).T)))))
    return [[round(float(v), 3 if i == 2 else 2) for i, v in enumerate((*c[k], way[k], deep[k]))] for k in order]


def main():
    s = unpack((CITY / "tunnels" / "roads.bin").read_bytes())[1]
    cover = s["l_cover"] == 2
    road = np.array(lines(s["l_xy"].reshape(-1, 2) / 10, s["l_n"].astype(int)))[cover]
    halls = shapely.get_parts(shapely.union_all(shapely.buffer(road, s["l_half"][cover] / 10, cap_style="flat")))
    bus = unpack((PUBLIC / "bus/bus.bin").read_bytes())[1]
    all_lines = buses(halls=True)
    tree, out = STRtree(all_lines), {}
    known = json.loads((PUBLIC / "bus/bus.json").read_text())["stops"]
    stops = [r for r in known if r[1].endswith(" Int")]
    for code, name, _, x, y, *_ in stops:
        mine = [h for h in halls if min(stops, key=lambda r: h.distance(shapely.Point(r[3], r[4])))[0] == code and h.distance(shapely.Point(x, y)) < AROUND]
        hall = shapely.union_all(mine)
        if hall.is_empty:
            continue
        line = all_lines[tree.query(hall, predicate="dwithin", distance=8)]
        got = berths(line, shapely.buffer(hall, .05), list(yard_lines(bus, next(i for i, r in enumerate(known) if r[0] == code))))
        if len(got) > 1:
            out[code] = got
        print(f"{len(got):3} berths  {name}")
    (PUBLIC / "bus/berths.json").write_text(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    main()
