"""Plan the guided bicycle and car routes over the real network. Usage: python pipeline/tours.py, after nav.py.

Each route is a list of places in tours.json. The way between them is the cheapest legal one: one-way streets
are respected, bicycles prefer cycling paths, cars prefer bigger roads.
"""
import collections
import heapq
import json
import math

import numpy as np

from config import ROOT, TILE_M
from container import unpack
from nav import BACK, BIKE, BRIDGE, CAR, CYCLE, FWD, LINK, NAV


def load():
    ix = json.loads((NAV / "index.json").read_text())
    out = []
    for t in ix["tiles"]:
        _, s = unpack((NAV / f"{t}.bin").read_bytes())
        o = (np.array([int(v) for v in t.split("_")]) + .5) * TILE_M
        xy, c = s["e_xy"].reshape(-1, 2) / 10 + o, 0
        cols = [s[f"e_{k}"].tolist() for k in ("n", "a", "b", "cls", "half", "limit", "flags", "name", "level")]
        for n, a, b, cls, half, limit, flags, name, level in zip(*cols):
            p = xy[c:c + n]
            c += n
            out.append(dict(a=a, b=b, p=p, cls=cls, half=half / 10, limit=limit, flags=flags, level=level - 5, name=ix["names"][name],
                            len=float(np.hypot(*np.diff(p, axis=0).T).sum())))
    return out


def cost(e, bike):
    if bike:
        k = .8 if e["flags"] & CYCLE else 1 if e["cls"] == 7 else 1.25 if e["cls"] >= 5 else 1.9
        return e["len"] * k * (1.5 if e["half"] < .7 else 1)
    return e["len"] / max(4, e["limit"] / 3.6) * (2.5 if e["cls"] > 5 else 1)


def lane(e, bike):
    """Metres left of the centre line, as NetworkCourse.lane does in the app."""
    both = e["flags"] & FWD and e["flags"] & BACK
    if e["cls"] > 6:
        return min(.5, e["half"] * .3)
    if bike:
        return max(0, e["half"] - 1)
    return e["half"] * .5 if both else e["half"] * .3 if e["cls"] < 5 and e["half"] > 4 else 0


def graph(edges, bit):
    g = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if not e["flags"] & bit:
            continue
        w = cost(e, bit == BIKE)
        if bit == BIKE or e["flags"] & FWD:
            g[e["a"]].append((e["b"], w, i))
        if bit == BIKE or e["flags"] & BACK:
            g[e["b"]].append((e["a"], w, i))
    return g


def reach(g, src):
    seen, todo = {src}, [src]
    while todo:
        for m, *_ in g.get(todo.pop(), ()):
            if m not in seen:
                seen.add(m)
                todo.append(m)
    return seen


def connected(g):
    """The largest set of places that can all be reached from one another."""
    back = collections.defaultdict(list)
    for n, es in g.items():
        for m, *_ in es:
            back[m].append((n,))
    best, left = set(), set(g)
    while len(left) > len(best):
        n = next(iter(left))
        both = reach(g, n) & reach(back, n)
        best = max(best, both, key=len)
        left -= both
    return best


def search(g, src, ends, last):
    """Cheapest path to any of `ends`, as (edge, from node) steps. Turning straight back is allowed but dear."""
    dist, prev, heap = {src: 0}, {}, [(0, src)]
    while heap:
        d, n = heapq.heappop(heap)
        if n in ends:
            path = []
            while n != src:
                n, i = prev[n]
                path.append((i, n))
            return path[::-1]
        if d > dist[n]:
            continue
        for m, w, i in g[n]:
            c = d + w + (4000 if n == src and i == last else 0)
            if c < dist.get(m, 1e18):
                dist[m], prev[m] = c, (n, i)
                heapq.heappush(heap, (c, m))
    return None


def main():
    edges = load()
    out = {}
    for mode, bit in (("bicycle", BIKE), ("car", CAR)):
        g = graph(edges, bit)
        hub = connected(g)
        nodes, at, street = [], [], []
        for i, e in enumerate(edges):
            if e["flags"] & bit and (bit == BIKE or e["cls"] <= 5):
                for n, p in ((e["a"], e["p"][0]), (e["b"], e["p"][-1])):
                    if n in hub:
                        nodes.append(n)
                        at.append(p)
                        street.append(e["name"])
        at, street = np.array(at), np.array(street)
        out[mode] = []
        for r in json.loads((ROOT / "pipeline" / "tours.json").read_text())[mode]:
            stops = []
            for place in r["via"]:
                *name, x, y = place
                d = np.hypot(*(at - [x, y]).T)
                if name:
                    d[street != name[0]] = 1e9
                k = np.flatnonzero(d < d.min() + 60)   # either carriageway will do
                if d.min() > 150:
                    print(f"{r['id']}: {place} is {d.min():.0f} m from the network")
                stops.append(({nodes[i] for i in k}, nodes[int(np.argmin(d))]))
            # Start where the first leg is cheapest
            legs = [p for p in (search(g, n, stops[1][0], None) for n in list(stops[0][0])[:12]) if p]
            steps = min(legs, key=lambda p: sum(cost(edges[i], bit == BIKE) for i, _ in p), default=None)
            for goal, _ in stops[2:]:
                if steps is None:
                    break
                i, frm = steps[-1]
                here = edges[i]["b"] if edges[i]["a"] == frm else edges[i]["a"]
                part = [] if here in goal else search(g, here, goal, i)
                steps = None if part is None else steps + part
            if not steps:
                print(f"{r['id']}: no way through")
                continue
            pts, limits, names, levels, side = [], [], [], [], []
            for i, frm in steps:
                e = edges[i]
                p = e["p"] if e["a"] == frm else e["p"][::-1]
                keep = np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .05]
                p = p[keep]
                if len(p) < 2:
                    continue
                d = np.diff(p, axis=0)
                d /= np.hypot(*d.T)[:, None]
                n = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]])
                n /= np.maximum(np.hypot(*n.T), .3)[:, None]
                off = round(lane(e, bit == BIKE), 1)
                q = p + np.column_stack([-n[:, 1], n[:, 0]]) * off
                name = e["name"] or ("Service road" if e["cls"] < 7 else "Cycling path" if e["flags"] & CYCLE else "Shared path")
                if e["name"] == "" and e["flags"] & LINK and names:
                    name = names[-1][1]
                if not names or names[-1][1] != name:
                    names.append([len(pts), name])
                level = max(1, e["level"]) if e["flags"] & BRIDGE else max(0, e["level"])
                levels += [level] * len(q)
                side += [off] * len(q)
                pts += np.round(q, 1).tolist()
                limits += [e["limit"]] * len(q)
            length = sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
            share = sum(edges[i]["len"] for i, _ in steps if edges[i]["cls"] == 7) / max(1, sum(edges[i]["len"] for i, _ in steps))
            print(f"{mode:8} {r['id']:12} {length / 1000:5.1f} km, {share:.0%} off the road:", ", ".join(dict.fromkeys(n for _, n in names))[:260])
            out[mode].append(dict(id=r["id"], name=r["name"], note=r["note"], loop=r["via"][0] == r["via"][-1],
                                  points=[v for p in pts for v in p], limits=limits if mode == "car" else [], names=names, levels=levels, side=side))
    (NAV / "tours.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))


if __name__ == "__main__":
    main()
