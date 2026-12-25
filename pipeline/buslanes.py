"""The lane that a bus drives in, along every leg of every service.

Usage, after bus.py, nav.py, city/traffic.py and city/tunnels.py: python pipeline/buslanes.py
Buses keep to the leftmost lane that the traffic uses there, and take the rightmost one before they turn right.
Offsets count from the line in bus.bin. Where nav.py has moved a road, away from a building for example, the bus moves with it.
"""
import json

import numpy as np
import shapely
from shapely.strtree import STRtree

import placement
from config import OUT, TILE_M
from container import pack, unpack

BUS = OUT.parent / "bus"
TRAFFIC = OUT.parent / "city" / "traffic"
CAR, BIKE, FWD, BACK, BRIDGE = (1 << i for i in range(5))
STEP = 8            # metres between two values
TURN = 50           # degrees within 32 m that make a right turn
BEFORE = 72         # metres before a right turn in which the bus is in the rightmost lane
CLEAR = 1.6         # metres from the middle of a bus to the nearest wall
WHEEL = 1.2         # and to its wheels, which stay on the asphalt
SIDE = np.arange(-24, 25) / 4   # metres to the left that a bus may move over to get past a wall or back on the asphalt
NEAR = 7            # metres that a road in nav.py may lie beside the one in bus.bin
BUS_SIDE = 1.6      # metres from the middle of the bus to the kerb at a stop
FARTHEST = 9        # metres it crosses to a stop at most: beyond that the map is more likely to be wrong
AFTER_STOP = 24     # it leaves the kerb only so far after a stop


def network():
    """Every road for cars, with its lanes as rows of offsets at even steps: metres left of the middle line."""
    lines, flags, lanes, levels = [], [], [], []
    for key in json.loads((OUT / "nav" / "index.json").read_text())["tiles"]:
        _, nav = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
        _, s = unpack((TRAFFIC / f"lanes_{key}.bin").read_bytes())
        assert len(s["k"]) == len(nav["e_n"]), f"{key}: run city/traffic.py after nav.py"
        pts = nav["e_xy"].reshape(-1, 2) / 10 + (np.array([int(v) for v in key.split("_")]) + .5) * TILE_M
        off, a, c = (s["off"].astype(float) - 128) / 10, 0, 0
        for i, n in enumerate(nav["e_n"].astype(int)):
            k, ahead, back = int(s["k"][i]), int(s["n"][2 * i]), int(s["n"][2 * i + 1])
            rows = off[c:c + (ahead + back) * k].reshape(-1, k) if ahead + back else np.zeros((0, 1))
            c += (ahead + back) * k
            if nav["e_flags"][i] & CAR and ahead + back:
                lines.append(shapely.LineString(pts[a:a + n]))
                flags.append(int(nav["e_flags"][i]))
                levels.append(max(0, int(nav["e_level"][i]) - 5))
                lanes.append((rows[:ahead], rows[ahead:]))
            a += n
    return np.array(lines, object), np.array(flags), lanes, np.array(levels)


def legs():
    _, s = unpack((BUS / "bus.bin").read_bytes())
    at = 0
    for i, n in enumerate(s["leg_n"].tolist()):
        step = s["leg_step"][2 * (at - i):2 * (at - i + n - 1)].reshape(-1, 2)
        at += n
        yield np.vstack([s["leg_start"][2 * i:2 * i + 2], step]).cumsum(0) * .25, s["leg_level"][at - n:at].astype(int), s["leg_width"][at - n:at] / 10


def inside(points, tree):
    out = np.zeros(len(points), bool)
    out[tree.query(shapely.points(points), predicate="intersects")[0]] = True
    return out


def eased(count, lane):
    """A change of lane takes about 50 m."""
    out = lane.copy()
    for a, n in zip(np.cumsum(count) - count, count):
        for _ in range(2):
            v = out[a:a + n]
            c, k = np.r_[0, np.cumsum(v)], np.arange(n)
            r = np.minimum(np.minimum(2, k), n - 1 - k)
            out[a:a + n] = (c[k + r + 1] - c[k - r]) / (2 * r + 1)
    return out


def free(count, pts, way, high, lane, least):
    """Lanes in metres to the left of the line, moved over where a bus would scrape a wall or leave the asphalt. `least` keeps it off the oncoming lanes."""
    left = np.column_stack([-way[:, 1], way[:, 0]])
    first = np.cumsum(count) - count
    s = unpack((OUT.parent / "city" / "tunnels" / "roads.bin").read_bytes())[1]
    halls = STRtree(shapely.buffer(shapely.linestrings(s["l_xy"].reshape(-1, 2) / 10, indices=np.repeat(np.arange(len(s["l_n"])), s["l_n"])), s["l_half"] / 10 + 2, quad_segs=2))
    ground = (high == 0) & ~inside(pts, halls)
    wall, road = STRtree(placement.walls()), STRtree(placement.asphalt())

    def cost(i, off):
        at = pts[i] + left[i] * off[:, None]
        close = np.zeros(len(i))
        close[np.unique(wall.query(shapely.points(at), predicate="dwithin", distance=CLEAR)[0])] = 60
        return close + 5. * sum(~inside(at + left[i] * w, road) for w in (-WHEEL, WHEEL))

    now = np.zeros(len(pts))
    k = np.flatnonzero(ground)
    now[k] = cost(k, lane[k])
    leg = np.repeat(np.arange(len(count)), count)
    near = now > 0
    for _ in range(4):          # some way to move over and back
        near |= (np.r_[near[1:], False] & np.r_[leg[1:] == leg[:-1], False]) | (np.r_[False, near[:-1]] & np.r_[False, leg[1:] == leg[:-1]])
    near &= ground
    i = np.flatnonzero(near)
    each = np.array([cost(i, np.maximum(lane[i] + d, np.minimum(least[i], lane[i]))) + .4 * abs(d) for d in SIDE]).T
    moved = lane.copy()
    # Along each stretch the cheapest way through, where moving over costs too
    for run in np.split(np.arange(len(i)), np.flatnonzero((np.diff(i) > 1) | (leg[i[1:]] != leg[i[:-1]])) + 1):
        if not len(run) or not now[i[run]].any():
            continue
        step, total, back = 1.5 * np.abs(SIDE[:, None] - SIDE[None]), each[run[0]] + 3 * np.abs(SIDE) * (i[run[0]] != first[leg[i[run[0]]]]), []
        for r in run[1:]:
            via = total[:, None] + step
            back.append(via.argmin(0))
            total = via.min(0) + each[r]
        end = i[run[-1]]
        pick = [int((total + 3 * np.abs(SIDE) * (end + 1 < len(pts) and leg[end + 1] == leg[end])).argmin())]
        for b in back[::-1]:
            pick.append(int(b[pick[-1]]))
        k = i[run]
        moved[k] = np.maximum(lane[k] + SIDE[pick[::-1]], np.minimum(least[k], lane[k]))
    print(f"in the way of a wall {np.mean(now[ground] >= 60):.2%}, off the asphalt {np.mean(now[ground] % 60 > 0):.1%}, moved over {np.mean(moved != lane):.1%}")
    return moved


def kerbs(i, pts, left, lane, road, wall):
    """How far left a bus can go beside each point before its side is a hand's width from the edge of the asphalt, or it comes near a wall. Infinite where no edge is near, NaN where the bus is off the asphalt already."""
    reach = np.arange(0, 12.6, .25)
    at = pts[i][:, None] + left[i][:, None] * (lane[i][:, None] + reach)[..., None]
    on = inside(at.reshape(-1, 2), road).reshape(len(i), -1)
    # The nearest walls are few, so only ask where one is in reach
    close = np.unique(wall.query(shapely.points(pts[i]), predicate="dwithin", distance=20)[0])
    free = np.ones_like(on)
    tight = np.zeros(at[close].size // 2, bool)
    tight[wall.query(shapely.points(at[close].reshape(-1, 2) - np.repeat(left[i][close], len(reach), 0) * BUS_SIDE), predicate="dwithin", distance=CLEAR + .5)[0]] = True
    free[close] = ~tight.reshape(len(close), -1)
    on[:, 1:] &= free[:, 1:]
    edge = np.where(on.all(1), np.inf, reach[np.argmin(on, 1)] - .25)
    return np.where(on[:, 0], lane[i] + edge - BUS_SIDE, np.nan)


def pull_in(count, pts, way, high, lane):
    """At a stop the bus stands beside the kerb, or in the bay. It moves over in the 40 m before it, or more if there are lanes to cross, and back after it."""
    left = np.column_stack([-way[:, 1], way[:, 0]])
    last = np.cumsum(count) - 1
    n = np.repeat(count, count)
    after = (np.arange(len(pts)) - np.repeat(last - count + 1, count)) * STEP
    before = (n - 1) * STEP - after
    i = np.flatnonzero((high == 0) & ((before <= 100) | (after <= 80)))
    edge = np.full(len(pts), np.nan)
    road, wall = STRtree(placement.asphalt()), STRtree(placement.walls())
    edge[i] = kerbs(i, pts, left, lane, road, wall)
    # Every leg to and from a stop agrees on the place: as far left as the whole length of the bus allows
    place, spot = {}, np.round(pts / 2).astype(int)
    for k, c in zip(last, count):
        if c > 3 and np.isfinite(edge[k - 2:k + 1].min()):
            key = tuple(spot[k])
            place[key] = min(place.get(key, 99), edge[k - 2:k + 1].min())

    def bad(off, k):
        """Beside each point, or between it and the next, the bus touches a wall or its middle leaves the asphalt."""
        at = pts + left * off[:, None]
        half = np.where((before > 0)[:, None], (at + np.roll(at, -1, 0)) / 2, at)
        out = np.zeros(len(k), bool)
        for q in (at[k], half[k]):
            out |= ~inside(q, road)
            out[wall.query(shapely.points(q), predicate="dwithin", distance=1.25)[0]] = True
        return out

    for _ in range(3):
        out, stands = lane.copy(), 0
        for k, c in zip(last, count):
            a = k - c + 1
            for end, far, full in ((k, before, 18), (a, after, 6)):
                goal = place.get(tuple(spot[end]))
                if goal is None or goal - lane[end] > FARTHEST:
                    continue
                stands += end == k
                part = slice(a, k + 1)
                gone = full + max(36, 7 * (goal - lane[end]))
                # Between two points as well
                room = np.pad(edge[part], 2, constant_values=np.inf)
                room = np.lib.stride_tricks.sliding_window_view(room, 5).min(1)
                w = np.clip((gone - far[part]) / (gone - full), 0, 1)
                w = w * w * (3 - 2 * w)
                want = lane[part] + w * np.maximum(goal - lane[part], 0)
                out[part] = np.maximum(out[part], np.where(np.isnan(room), lane[part], np.minimum(want, np.maximum(room, lane[part]))))
        # Give up the stops where that goes wrong
        moved = np.flatnonzero((high == 0) & (np.abs(out - lane) + np.abs(np.roll(out - lane, -1)) > .01))
        wrong = moved[bad(out, moved)]
        if not len(wrong):
            break
        leg = np.searchsorted(last, wrong)
        for k, end in zip(wrong, np.where(after[wrong] < before[wrong], last[leg] - count[leg] + 1, last[leg])):
            place.pop(tuple(spot[end]), None)
    d = (out - lane)[last]
    print(f"beside the kerb at {stands / len(count):.1%} of stops, {np.mean(d > 1):.1%} moved over by more than 1 m, most {d.max():.1f} m")
    return out


def main():
    lines, flags, lanes, levels = network()
    tree = STRtree(lines)
    count, pts, way, right, high, wide = [], [], [], [], [], []
    for xy, level, width in legs():
        line = shapely.LineString(xy) if len(xy) > 1 else None
        n = int(np.ceil(line.length / STEP)) + 1 if line and line.length else 1
        s = np.arange(n) * STEP
        p = shapely.get_coordinates(shapely.line_interpolate_point(line, np.minimum(s, line.length))) if n > 1 else xy[:1]
        d = np.gradient(p, axis=0) if n > 1 else np.zeros((1, 2))
        turn = np.zeros(n, bool)
        if n > 5:
            h = np.unwrap(np.arctan2(d[:, 0], d[:, 1]))
            sharp = np.zeros(n, bool)
            sharp[2:-2] = np.degrees(h[4:] - h[:-4]) > TURN
            for k in np.flatnonzero(sharp):
                turn[max(int(AFTER_STOP / STEP), k - BEFORE // STEP):k + 1] = True
        along = np.r_[0, np.hypot(*np.diff(xy, axis=0).T).cumsum()]
        which = np.minimum(np.searchsorted(along, s if n > 1 else [0]), len(xy) - 1)
        high.append(level[which]), wide.append(width[which])
        count.append(n), pts.append(p), way.append(d), right.append(turn)
    pts, way, right, high = np.concatenate(pts), np.concatenate(way), np.concatenate(right), np.concatenate(high)
    wide = np.concatenate(wide)
    way /= np.maximum(np.hypot(*way.T), 1e-9)[:, None]
    i, e = tree.query(shapely.points(pts), predicate="dwithin", distance=NEAR)
    at = shapely.line_locate_point(lines[e], shapely.points(pts[i]))
    a, b = (shapely.get_coordinates(shapely.line_interpolate_point(lines[e], np.clip(at + o, 0, shapely.length(lines[e])))) for o in (-1.5, 1.5))
    t = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-9)[:, None]
    dot = (t * way[i]).sum(1)
    # Metres that the road lies to the left of the bus's line
    beside = shapely.get_coordinates(shapely.line_interpolate_point(lines[e], at)) - pts[i]
    left = beside[:, 1] * way[i][:, 0] - beside[:, 0] * way[i][:, 1]
    on = np.abs((beside * way[i]).sum(1)) < 1.5         # not past the end of a road
    far = shapely.distance(lines[e], shapely.points(pts[i])) + 3 * (levels[e] != high[i])
    good = on & (np.abs(dot) > .8) & np.where(dot > 0, flags[e] & FWD, flags[e] & BACK).astype(bool)
    # Where the lane is not known: on the left, clear of the kerb, and beside it at a stop
    ends = np.concatenate([np.minimum(np.arange(n), n - 1 - np.arange(n)) for n in count]) * STEP
    lane = np.where(ends < 24, np.maximum(0, wide / 2 - 1.6), np.minimum(wide / 4, np.maximum(0, wide / 2 - 1.6)))
    known, least = np.zeros(len(pts), bool), np.full(len(pts), -3.)
    order = np.argsort(far[good], kind="stable")[::-1]
    for j in np.flatnonzero(good)[order]:
        rows = lanes[e[j]][0 if dot[j] > 0 else 1]
        if not len(rows):
            continue
        row = rows[-1 if right[i[j]] else 0]
        f = at[j] / max(lines[e[j]].length, 1e-6) * (len(row) - 1)
        # Offsets count to the left of the way the road is mapped, here to the left of the bus
        at_lane = [np.interp(f, np.arange(len(r)), r) * (1 if dot[j] > 0 else -1) + left[j] for r in (row, rows[-1])]
        known[i[j]], lane[i[j]], least[i[j]] = True, at_lane[0], at_lane[1]
    count = np.array(count)
    lane = eased(count, lane)
    lane = free(count, pts, way, high, lane, least)
    lane = pull_in(count, pts, way, high, lane)
    out = np.clip(np.rint(lane * 10), -126, 126).astype(int) + 128
    (BUS / "lanes.bin").write_bytes(pack({"o_n": ("u2", count), "o_off": ("u1", out)}))
    print(f"{len(count)} legs, lane known on {np.mean(out > 0):.1%}, rightmost on {np.mean(right):.1%},", round((BUS / "lanes.bin").stat().st_size / 1000), "KB")


if __name__ == "__main__":
    main()
