"""Moving aircraft: closed loops of landing, taxiing and taking off along the mapped runways and taxiways.

Which aircraft move, and when, is made up. Each loop is a timetable with one position a second, so the browser only has to
look it up. Used by airport.py.
"""
import heapq
from collections import defaultdict

import numpy as np

STEP = 4.                    # metres between points while planning
AWAY = 12000                 # metres flown before and after the runway
GLIDE = np.tan(np.radians(3))
# landing runway, take-off runway, metres to roll before leaving the runway
LOOPS = [("02L", "02C", 1500), ("02C", "02L", 1500), ("03", "03", 700)]


def graph(lanes, strips):
    """Directed pieces of taxiway and runway that meet at the same points. Runways go one way."""
    key = lambda p: (round(p[0], 1), round(p[1], 1))
    out, ends = defaultdict(list), {}
    points = {}
    for g in lanes:
        c = np.array(g.coords)
        for a, b in zip(c[:-1], c[1:]):
            if np.hypot(*(b - a)) > .2:
                points[key(a)], points[key(b)] = a, b
                out[key(a)].append((key(b), None))
                out[key(b)].append((key(a), None))
    for c, w, ref in strips:
        length = np.hypot(*(c[1] - c[0]))
        u = (c[1] - c[0]) / length
        on = [(0., key(c[0]))]
        points[key(c[0])] = c[0]
        for k, p in points.items():
            t, off = (p - c[0]) @ u, abs((p - c[0]) @ [u[1], -u[0]])
            if off < 1.5 and 1 < t < length:
                on.append((t, k))
        on.sort()
        name = ref.split("/")[0].strip()
        for (_, a), (_, b) in zip(on[:-1], on[1:]):
            out[a].append((b, name))
        ends[name] = (dict((k, t) for t, k in on), c[0], u, length)
    return out, points, ends


def route(out, points, ends, land, leave, first):
    """Shortest way from the landing runway to the start of the other one, without sharp turns."""
    where = ends[land][0]
    start, goal = ends[land][1], ends[leave]
    sharp = -.1 if land == "03" else .72      # Seletar has square corners
    begin = tuple(np.round(start, 1))
    queue, seen, n = [(0., 0, begin, None, land, (begin,), 0)], set(), 0
    while queue:
        d, _, at, came, on, path, phase = heapq.heappop(queue)
        if (at, came, phase) in seen:
            continue
        seen.add((at, came, phase))
        if phase == 1 and goal[0].get(at, 9e9) < 350:
            a = points[at] - points[came]
            if a @ goal[2] > sharp * np.hypot(*a):
                return [points[k] for k in path]
        for to, strip in out[at]:
            swing = 0
            if came is not None:
                a, b = points[at] - points[came], points[to] - points[at]
                if a @ b < sharp * np.hypot(*a) * np.hypot(*b):
                    continue
                swing = abs(np.arctan2(a[0] * b[1] - a[1] * b[0], a @ b))
            after = phase
            if phase == 0 and strip != land:
                if where.get(at, 0) < first:
                    continue
                after = 1
            if after == 1 and strip is not None:
                continue
            n += 1
            heapq.heappush(queue, (d + np.hypot(*(points[to] - points[at])) + 150 * swing, n, to, at, strip, (*path, to), after))
    return None


def resample(c, step):
    c = np.asarray(c)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    t = np.arange(0, s[-1], step)
    return np.column_stack([np.interp(t, s, c[:, 0]), np.interp(t, s, c[:, 1])])


def smooth(c, n):
    """Rounds off the corners between drawn segments."""
    k = np.ones(n) / n
    pad = np.vstack([np.repeat(c[:1], n // 2, 0), c, np.repeat(c[-1:], n // 2, 0)])
    return np.column_stack([np.convolve(pad[:, i], k, "valid") for i in (0, 1)])[:len(c)]


def loop(ground, ends, land, leave, hold):
    """(x, y, height, heading, pitch) for every second of one round."""
    small = land == "03"
    touch, lift, climb = (55., 58., .1) if small else (71., 80., .13)
    _, p0, u0, _ = ends[land]
    _, p1, u1, length = ends[leave]
    aim = 300. if small else 400.
    way = smooth(resample(ground, STEP), 7)
    way = np.vstack([p0 + u0 * aim, way[((way - p0) @ u0 > aim) | (np.abs((way - p0) @ [u0[1], -u0[0]]) > 5)]])
    # the last part runs along the runway to its end
    along = (way[-1] - p1) @ u1
    way = np.vstack([way, p1 + np.outer(np.arange(along + STEP, length + AWAY, STEP), u1)])
    gap = np.r_[0, np.cumsum(np.hypot(*np.diff(way, axis=0).T))]
    head = np.unwrap(np.arctan2(*np.gradient(way, axis=0).T))
    bend = np.abs(np.gradient(head, gap + np.arange(len(gap)) * 1e-6))
    side0, side1 = np.abs((way - p0) @ [u0[1], -u0[0]]), np.abs((way - p1) @ [u1[1], -u1[0]])
    last_in = np.argmax(side0 > 2)
    lined = len(way) - np.argmax((side1 > 2)[::-1])
    wait = np.argmax((side1 < 92) & (np.arange(len(way)) > last_in + 120))
    top = np.minimum(np.sqrt(.7 / np.maximum(bend, 1e-5)), 11.)
    top[:last_in - 20] = touch
    top[last_in:last_in + 60] = np.minimum(np.sqrt(1.4 / np.maximum(bend[last_in:last_in + 60], 1e-5)), 17)
    top[lined:] = 105.
    top[wait] = .3
    v = top.copy()
    v[0] = touch
    for i in range(len(v) - 2, -1, -1):
        v[i] = min(v[i], np.sqrt(v[i + 1] ** 2 + 2 * (1.9 if i < last_in + 60 else .7) * (gap[i + 1] - gap[i])))
    for i in range(1, len(v)):
        v[i] = min(v[i], np.sqrt(v[i - 1] ** 2 + 2 * ((2. if v[i - 1] < lift + 10 else .5) if i > lined else .45) * (gap[i] - gap[i - 1])))
    v = np.maximum(v, .3)
    t = np.r_[0, np.cumsum(2 * np.diff(gap) / (v[1:] + v[:-1]))]
    t[wait + 1:] += hold
    off = lined + np.argmax(v[lined:] >= lift)
    rise = np.maximum(gap - gap[off], 0)
    z = climb * np.where(rise < 400, rise ** 2 / 800, rise - 200)
    pitch = np.interp(gap, [0, 250, 500, gap[off] - 200, gap[off], gap[off] + 500], [5, 1, 0, 0, 7, 12])
    # The approach, before the wheels touch
    back = np.arange(AWAY, 0, -20.)
    t0 = -back / touch
    pre = p0 + u0 * aim - np.outer(back, u0)
    height = np.maximum(back * GLIDE - 6 * np.minimum(1, back / 150), .6 * back / 150)
    lean = np.interp(back, [0, 250, 600], [5, 4, 2.5])
    T = np.r_[t0, t] - t0[0]
    X = np.vstack([pre, way])
    every = np.arange(0, T[-1], 1.)
    look = lambda a: np.interp(every, T, a)
    h0 = np.arctan2(*u0)
    turn = np.r_[np.full(len(back), h0 + round((head[0] - h0) / (2 * np.pi)) * 2 * np.pi), head]
    return np.column_stack([look(X[:, 0]), look(X[:, 1]), look(np.r_[height, z]), look(turn), look(np.r_[lean, pitch])])


def at(track, count, second):
    """Positions of all aircraft on a loop. They are spread evenly over it."""
    n = len(track)
    return track[[int(second + k * n / count) % n for k in range(count)]]


def flights(lanes, strips):
    """One (timetable, number of aircraft, start second) per loop."""
    out, points, ends = graph(lanes, strips)
    ways = []
    for land, leave, first in LOOPS:
        w = route(out, points, ends, land, leave, first)
        if w is None:
            raise RuntimeError(f"no way from {land} to {leave}")
        ways.append(w)
    # Both Changi loops use both runways, so aircraft follow each other at one interval. Look for the interval, and the start of
    # the second loop, that keep everyone farthest apart without a long wait at the runway
    names = LOOPS[0][:2], LOOPS[1][:2]
    least = [len(loop(ways[i], ends, *names[i], 0)) for i in (0, 1)]
    best = None
    for every in range(150, 216, 5):
        count = [int(np.ceil(n / every)) for n in least]
        wait = [c * every - n for c, n in zip(count, least)]
        if max(wait) > 110:
            continue
        a, b = (loop(ways[i], ends, *names[i], wait[i])[:count[i] * every] for i in (0, 1))
        if len(a) != count[0] * every or len(b) != count[1] * every:
            continue
        for shift in range(0, every, 5):
            near = min(apart(np.vstack([at(a, count[0], s), at(b, count[1], s + shift)])) for s in range(0, every, 3))
            if best is None or near > best[0]:
                best = near, every, [(a, count[0], 0), (b, count[1], shift)]
    print(f"flights: one landing every {best[1]} s on each runway, {[c for _, c, _ in best[2]]} aircraft, closest {best[0]:.0f} m")
    return [*best[2], (loop(ways[2], ends, "03", "03", 30), 1, 0)]


def apart(p):
    """Metres between the closest two aircraft. Height counts more, because aircraft pass over each other."""
    d = np.hypot(p[:, None, 0] - p[None, :, 0], p[:, None, 1] - p[None, :, 1]) + 3 * np.abs(p[:, None, 2] - p[None, :, 2])
    return d[np.triu_indices(len(p), 1)].min()
