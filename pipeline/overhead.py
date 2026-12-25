"""Where people walk above the ground: footbridges, their ramps and stairs, as the walkways part draws them.

Joins its short pieces into lines with a height at every point, and ties their feet to the paths on the ground."""
import collections

import numpy as np
import shapely
from shapely.strtree import STRtree

from obstacles import CITY, DECK, UNIT, tiles

STAIRS, PIER, TOWER = 2, 16, 32                    # bits of p_kind in walkways.py
MEET, FOOT, REACH = .7, .9, 6                      # metres: ends that are one place, the height at which one steps off, and how far the next path may be
RAIL = .4                                          # metres that the middle of a body stays away from the edge of the deck


def spans():
    """[(start, end)] as x, y, metres above the ground, and the width of each piece."""
    ends, wide = [], []
    for mid, s in tiles(CITY / "walkways"):
        top = np.maximum(s["p_za"], s["p_zb"])
        i = np.flatnonzero((s["p_kind"] & (PIER | TOWER) == 0) & (top > DECK))
        at, v = s["p_xy"].reshape(-1, 2)[i] * UNIT + mid, np.column_stack([s["p_dx"], s["p_dy"]])[i] * UNIT
        # Feet are on the treads, which lie a little above the slope
        up = np.where(s["p_kind"][i] & STAIRS, .08, 0)
        ends.append(np.stack([np.column_stack([at - v, s["p_za"][i] / 10 + up]), np.column_stack([at + v, s["p_zb"][i] / 10 + up])], 1))
        wide.append(s["p_w"][i] / 10)
    return np.concatenate(ends), np.concatenate(wide)


def places(ends):
    """Number of the place where each end lies. Ends at about the same spot and height are one place."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    from scipy.spatial import cKDTree
    p = ends.reshape(-1, 3)
    pair = cKDTree(p * [1, 1, .8]).query_pairs(MEET, output_type="ndarray")
    pair = pair[pair[:, 0] // 2 != pair[:, 1] // 2]
    n, lab = connected_components(coo_matrix((np.ones(len(pair)), pair.T), (len(p),) * 2), directed=False)
    at = np.stack([np.bincount(lab, p[:, k]) for k in range(3)], 1) / np.bincount(lab)[:, None]
    return at, lab.reshape(-1, 2)


def overhead(line):
    """Lines above the ground, and which paths have to be cut where one steps off them.

    Returns [(points with height, free metres to each side)] and {path: [points on it, as x and y]}."""
    if not len(line):
        return [], {}
    ends, wide = spans()
    at, lab = places(ends)
    ok = lab[:, 0] != lab[:, 1]
    lab, wide = lab[ok], wide[ok]
    near = collections.defaultdict(list)
    for i, (a, b) in enumerate(lab):
        near[a].append(i), near[b].append(i)
    # The way off: to the nearest path on the ground
    foot, cuts, ground = {}, collections.defaultdict(list), STRtree(line)
    low = np.array([n for n in near if at[n, 2] < FOOT], int)
    q, hit = ground.query_nearest(shapely.points(at[low, :2]), max_distance=REACH, all_matches=False)
    for n, l in zip(low[q], hit):
        s = line[l].project(shapely.Point(at[n, :2]))
        s = 0 if s < 1.5 else line[l].length if s > line[l].length - 1.5 else s
        p = np.rint(np.array(line[l].interpolate(s).coords[0]) * 10) / 10
        foot[n] = p
        if 0 < s < line[l].length:
            cuts[l].append(p)
    for n, p in foot.items():
        if np.hypot(*(at[n, :2] - p)) < .5:
            at[n] = [*p, 0]
    # Only what can be reached from the ground
    seen, todo = set(foot), list(foot)
    while todo:
        for i in near[todo.pop()]:
            for m in lab[i]:
                if m not in seen:
                    seen.add(m), todo.append(m)
    out, used = [], np.zeros(len(lab), bool)

    def follow(n, i):
        pts, width = [at[n]], []
        while True:
            used[i] = True
            width.append(wide[i])
            n = lab[i][0] if lab[i][1] == n else lab[i][1]
            pts.append(at[n])
            on = [k for k in near[n] if not used[k]]
            if n in foot or len(near[n]) != 2 or not on:
                return n, pts, min(width)
            i = on[0]
    for n in sorted(seen, key=lambda n: (len(near[n]) == 2 and n not in foot)):
        for i in near[n]:
            if used[i]:
                continue
            m, pts, width = follow(n, i)
            pts = np.array(pts)
            # The points between that lie on one straight slope say nothing new
            keep = straight(pts)
            pts = pts[keep]
            out.append((pts, max(.1, width / 2 - RAIL)))
    links = [(np.array([[*foot[n], 0], at[n]]), .5) for n in foot]
    return out + [l for l in links if np.hypot(*(l[0][1, :2] - l[0][0, :2])) >= .5], cuts


def straight(p, off=.15):
    """Indices of the points to keep so that no other is further than `off` from the line, in all three directions."""
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        v, w = p[b] - p[a], p[a + 1:b] - p[a]
        t = np.clip(w @ v / max(v @ v, 1e-9), 0, 1)
        d = np.linalg.norm(w - t[:, None] * v, axis=1)
        k = int(d.argmax())
        if d[k] > off:
            keep.add(a + 1 + k)
            todo += [(a, a + 1 + k), (a + 1 + k, b)]
    return sorted(keep)
