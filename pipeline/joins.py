"""Join paths that stop just short of the next one, in public/data/nav.

Usage: python pipeline/joins.py, after footing.py and before tours.py. Then routing.py and `city/trees.py clear`. Running it
twice adds nothing.

On the map many paths end a few metres before the path or service road that they lead to: where nobody drew the last
piece, or where nav.py cut it at a wall. A rider would be stranded there. Such an end gets a short link when the ground
in between is free: no building, wall, fence, water, stairs or carriageway. These links are estimates:
the map has the two ends, not the piece between them. Roads keep their number in the files, because the lanes point at them.
"""
import collections
import json
import math

import numpy as np
import shapely
from shapely import STRtree

import footing
import obstacles
from config import OUT
from container import pack, unpack
from nav import BACK, BIKE, FWD, GUESS, NAV
from tours import TILE_M, load

REACH = 12                  # metres of ground that a link may cross
SHORT = 4                   # up to here it may leave the path at any angle, further only straight on
DETOUR = 150                # metres that a rider would have to go otherwise
FLAT = .1                   # metres above the ground
TOUCH = .3                  # closer than this the two simply meet
ROOM = .9                   # half the width of a link, as of a footpath


def rides(e):
    return bool(e["flags"] & BIKE) and not e["leap"] and not e["deep"]


def low(e):
    """On the ground all along, and small enough to be cut in two: public roads keep their lanes."""
    return e["cls"] >= 6 and e["level"] == 0 and e["up"].max() < FLAT


def reached(edges, meet, i, node):
    """Edges that can be reached from the end of a path within DETOUR metres."""
    e = edges[i]
    best = {e["b"] if e["a"] == node else e["a"]: e["len"]}
    seen, todo = {i}, list(best.items())
    while todo:
        n, d = todo.pop()
        if d > best[n]:
            continue
        for j in meet[n]:
            seen.add(j)
            o, f = edges[j]["b"] if edges[j]["a"] == n else edges[j]["a"], d + edges[j]["len"]
            if f < DETOUR and f < best.get(o, math.inf):
                best[o] = f
                todo.append((o, f))
    return seen


def wanted(edges):
    """(edge, 1 at its last point or 0 at its first, edge to join, metres along that) for every path that ends just short of another."""
    meet = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if rides(e):
            meet[e["a"]].append(i)
            meet[e["b"]].append(i)
    # Ends of bridges, where storeys() made a place of its own, have stairs
    ends = [(l[0], int(edges[l[0]]["b"] == n)) for n, l in meet.items() if len(l) == 1 and isinstance(n, np.integer) and edges[l[0]]["cls"] == 7 and low(edges[l[0]])]
    line = shapely.linestrings(np.concatenate([e["p"] for e in edges]), indices=np.repeat(np.arange(len(edges)), [len(e["p"]) for e in edges]))
    tip = np.array([edges[i]["p"][-1 if b else 0] for i, b in ends])
    q, w = STRtree(line).query(shapely.points(tip), "dwithin", REACH)
    far = shapely.distance(line[w], shapely.points(tip[q]))
    near = collections.defaultdict(list)
    for a, j, d in zip(q.tolist(), w.tolist(), far.tolist()):
        if j != ends[a][0] and rides(edges[j]) and low(edges[j]):
            near[a].append((d, j))
    out = []
    for k, choice in near.items():
        i, b = ends[k]
        e = edges[i]
        seen = reached(edges, meet, i, e["b" if b else "a"])
        p = e["p"] if b else e["p"][::-1]
        on = p[-1] - p[-2]
        for d, j in sorted(choice):
            if j in seen:
                continue
            s = shapely.line_locate_point(line[j], shapely.Point(p[-1]))
            to = shapely.get_coordinates(shapely.line_interpolate_point(line[j], s))[0] - p[-1]
            if d <= SHORT or on @ to >= .5 * np.hypot(*on) * d:
                out.append((i, b, j, float(s), shapely.LineString([p[-1], p[-1] + to]) if d > TOUCH else None))
                break
    return out, line


def free(links, edges, line):
    """Which links have nothing in the way."""
    ok = np.ones(len(links), bool)
    for tree in (STRtree(footing.walls()), STRtree(obstacles.boundaries()), STRtree(obstacles.fences())):
        ok[np.unique(tree.query(links, "dwithin", .35)[0])] = False
    road = [i for i, e in enumerate(edges) if e["cls"] <= 5 and e["level"] <= 0]
    q, w = STRtree(line[road]).query(links, "dwithin", 9)
    half = np.array([edges[i]["half"] for i in road])
    ok[q[shapely.distance(links[q], line[road][w]) < half[w]]] = False
    n = np.ceil(shapely.length(links) / .5).astype(int) + 1
    of = np.repeat(np.arange(len(links)), n)
    t = np.concatenate([np.linspace(0, 1, k) for k in n])
    xy = shapely.get_coordinates(shapely.line_interpolate_point(links[of], t, normalized=True))
    # The ends lie on paths already
    inside = (t > 0) & (t < 1)
    ok[of[inside][~footing.under_wheel(xy[inside], np.zeros(inside.sum()))]] = False
    return ok


def cut(v, s):
    """Points of an edge (x, y, room, up) before and after `s` metres."""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(v[:, :2], axis=0).T))]
    at = np.array([np.interp(s, d, c) for c in v.T])
    return np.vstack([v[d < s - .05], at]), np.vstack([at, v[d > s + .05]])


def main():
    edges = load()
    joins, line = wanted(edges)
    links = np.array([j[4] for j in joins], object)
    real = np.flatnonzero([l is not None for l in links])
    ok = np.ones(len(joins), bool)
    ok[real] = free(links[real], edges, line)
    joins = [j for j, good in zip(joins, ok) if good]

    # What each file holds, in its order, with the number of each edge in `edges`
    files, first, k = {}, {}, 0
    for t in json.loads((NAV / "index.json").read_text())["tiles"]:
        s = unpack((NAV / f"{t}.bin").read_bytes())[1]
        first[t], k = k, k + len(s["e_n"])
        files[t] = s
    node = max(max(int(s["e_a"].max()), int(s["e_b"].max())) for s in files.values()) + 1
    splits, added, meets = collections.defaultdict(list), collections.defaultdict(list), {}
    pairs = set()
    for i, b, j, s, link in joins:
        # Two ends that look at each other need one link
        if (j, i) in pairs:
            continue
        pairs.add((i, j))
        own = files[edges[i]["tile"]]["e_b" if b else "e_a"][i - first[edges[i]["tile"]]]
        # At a junction, or close to one, the link goes there
        far = edges[j]["len"]
        sec, at = files[edges[j]["tile"]], j - first[edges[j]["tile"]]
        if min(s, far - s) < 1:
            to, p = int(sec["e_b" if s > 1 else "e_a"][at]), edges[j]["p"][-1 if s > 1 else 0]
        else:
            same = [n for q, n in splits[j] if abs(q - s) < 1]
            to, p = same[0] if same else node, shapely.get_coordinates(line[j].interpolate(s))[0]
            if not same:
                splits[j].append((s, node))
                node += 1
            else:
                p = shapely.get_coordinates(line[j].interpolate(next(q for q, n in splits[j] if n == to)))[0]
        if link is None:
            meets[i, b] = to
        else:
            added[edges[i]["tile"]].append((np.array([[*edges[i]["p"][-1 if b else 0], ROOM, 0], [*p, ROOM, 0]]), int(own), to))

    kind = {"uint8": "u1", "uint16": "u2", "int16": "i2", "uint32": "u4"}
    for t in {edges[i]["tile"] for i in splits} | set(added) | {edges[i]["tile"] for i, _ in meets}:
        s, o = files[t], (np.array([int(v) for v in t.split("_")]) + .5) * TILE_M
        cols = {k: s[k].tolist() for k in s if k.startswith("e_") and k not in ("e_xy", "e_room", "e_up", "e_n")}
        cuts = np.cumsum(s["e_n"].astype(int))[:-1]
        shape = np.split(np.column_stack([s["e_xy"].reshape(-1, 2) / 10 + o, s["e_room"] / 10, s["e_up"] / 10]), cuts)
        for (i, b), n in meets.items():
            if edges[i]["tile"] == t:
                cols["e_b" if b else "e_a"][i - first[t]] = n
        for j, at in splits.items():
            if edges[j]["tile"] != t:
                continue
            k = j - first[t]
            # From the far end, so that the first piece keeps the number
            for q, n in sorted(at, reverse=True):
                shape[k], rest = cut(shape[k], q)
                shape.append(rest)
                for c in cols:
                    cols[c].append(cols[c][k])
                cols["e_a"][-1] = cols["e_b"][k] = n
        for v, a, b in added[t]:
            shape.append(v)
            for c, value in dict(e_a=a, e_b=b, e_cls=7, e_half=round(ROOM * 10), e_limit=10, e_flags=BIKE | FWD | BACK | GUESS, e_level=5, e_name=0).items():
                cols[c].append(value)
        v = np.concatenate(shape)
        new = dict(e_xy=("i2", np.rint((v[:, :2] - o) * 10).astype(int).ravel()), e_n=("u2", [len(g) for g in shape]), e_room=("u1", np.rint(v[:, 2] * 10).astype(int)), e_up=("u1", np.rint(v[:, 3] * 10).astype(int)))
        (NAV / f"{t}.bin").write_bytes(pack({k: new.get(k) or (kind[str(s[k].dtype)], cols.get(k, s[k])) for k in s}))
        # The lanes are kept in the order of the roads. What is new here has none
        lanes = OUT.parent / "city" / "traffic" / f"lanes_{t}.bin"
        if lanes.exists():
            _, l = unpack(lanes.read_bytes())
            more = len(shape) - len(l["k"])
            if 0 < more <= len(shape) - len(s["e_n"]):
                l = {**l, "n": np.r_[l["n"], np.zeros(2 * more, l["n"].dtype)], "k": np.r_[l["k"], np.zeros(more, l["k"].dtype)]}
                lanes.write_bytes(pack({q: (kind[str(v.dtype)], v) for q, v in l.items()}))
    print(json.dumps(dict(short_ends=len(ok), blocked=int((~ok).sum()), touching=len(meets), links=sum(map(len, added.values())), metres=round(sum(float(np.hypot(*(v[1] - v[0])[:2])) for l in added.values() for v, *_ in l)))))


if __name__ == "__main__":
    main()
