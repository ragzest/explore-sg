"""Take water that runs underground off the map. Usage: python pipeline/buried.py, which build.py runs near its end.

OpenStreetMap also maps where a canal or drain goes through a pipe below a road, a lawn or a building. Those stretches are
not open water. Also straightens ground outlines that cross themselves since they were rounded, because the browser fills
such an outline far beyond its edge. Edits the ground outlines in public/data in place and changes nothing when run again.
"""
import json

import numpy as np
import shapely
from shapely import STRtree

from config import OUT, TILE_M
from container import pack, unpack

WATER = 5                                    # keep in step with A_WATER in build.py
WIDTH = {"river": 14, "canal": 9, "stream": 4, "drain": 3.5}
OPEN = {"no", "canal", None}                 # values of the tunnel tag that leave the water in the open


def buried(row):
    """Whether a mapped waterway runs in a pipe or under a cover. A level below 0 alone says nothing: many open canals have
    it, because roads cross them."""
    tags = dict(row["source_tags"] or [])
    return tags.get("tunnel") not in OPEN or tags.get("covered") == "yes"


def outlines(s, scale, o):
    xy, n, out, c, r = s["a_xy"].reshape(-1, 2) * scale + o, s["a_n"].tolist(), [], 0, 0
    for rings in s["a_rings"].tolist():
        q = []
        for _ in range(rings):
            q.append(xy[c:c + n[r]])
            c, r = c + n[r], r + 1
        out.append(q)
    return out


def polygons(g):
    return [p for p in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if p.geom_type == "Polygon"]


def sound(rings):
    """The same ground as one or more outlines that do not cross themselves on a grid of one unit."""
    p = shapely.Polygon(rings[0], rings[1:])
    if p.is_valid:
        return None
    # Snapping to the grid adds a corner wherever two edges meet, so what comes out holds after rounding
    return [q for q in polygons(shapely.set_precision(shapely.make_valid(p), 1)) if q.area > 1]


def rings_of(p):
    p = shapely.geometry.polygon.orient(p)
    return [np.asarray(r.coords)[:-1, :2] for r in (p.exterior, *p.interiors)]


def small_water():
    """Ponds, drains and short canals that only the tiles hold, as outlines in scene metres."""
    out = []
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        out += [shapely.make_valid(shapely.Polygon(r[0], r[1:])) for k, r in zip(s["a_kind"].tolist(), outlines(s, .1, np.array([tx + .5, ty + .5]) * TILE_M)) if k == WATER]
    return out


def rework(path, scale, o, tree, pipes, count):
    """Rewrites one file. Everything but the ground outlines stays as it is."""
    meta, s = unpack(path.read_bytes())
    kinds, out, kept, touched = s["a_kind"].tolist(), [], [], False
    for kind, rings in zip(kinds, outlines(s, scale, o)):
        new = None
        if kind == WATER:
            p = shapely.make_valid(shapely.Polygon(rings[0], rings[1:]))
            hit = tree.query(p, predicate="intersects")
            if len(hit):
                left = p.difference(shapely.union_all(pipes[hit]))
                if left.area < p.area - max(20, .01 * p.area) or left.is_empty:
                    # Slivers beside a pipe come from rounding, not from open water
                    new = [q for q in polygons(left.buffer(-.8, join_style="mitre").buffer(.8, join_style="mitre").intersection(left)) if q.area > 25]
                    new = [r for q in new for r in polygons(shapely.set_precision(q, scale)) if r.area > 25]
                    gone = p.area - sum(q.area for q in new)
                    if gone < max(8, .002 * p.area) and new:     # only the rounding of an earlier run
                        new = None
                    else:
                        count["water"] += gone
        if new is None and scale == 1:
            new = sound(rings)
            count["crossed"] += new is not None
        touched |= new is not None
        for q in [rings] if new is None else map(rings_of, new):
            out.append([np.rint((np.asarray(r) - o) / scale) for r in q])
            kept.append(kind)
    if touched:
        flat = [r for q in out for r in q]
        s |= {"a_xy": np.concatenate(flat).ravel(), "a_n": np.array([len(r) for r in flat]), "a_rings": np.array([len(q) for q in out]), "a_kind": np.array(kept)} \
            if flat else {k: np.array([]) for k in ("a_xy", "a_n", "a_rings", "a_kind")}
        old = unpack(path.read_bytes())[1]
        if all(np.array_equal(old[k], v) for k, v in s.items()):
            return
        path.write_bytes(pack({k: (old[k].dtype.str[1:], v) for k, v in s.items()}, meta))
        count["files"] += 1


def main():
    from build import load
    t, g = load("water", ["class", "subtype", "source_tags", "geometry"])
    rows = t.to_pylist()
    line = np.array([q.geom_type.endswith("LineString") and r["class"] in WIDTH for r, q in zip(rows, g)])
    pipe = line & np.array([buried(r) for r in rows])
    wide = np.array([WIDTH.get(r["class"], 0) / 2 for r in rows])
    clear = np.concatenate([shapely.buffer(g[line & ~pipe], wide[line & ~pipe], cap_style="flat"),
                            np.array([q for r, q in zip(rows, g) if "Polygon" in q.geom_type and r["subtype"] not in ("ocean", "physical")], object)])
    pipes = shapely.buffer(g[pipe], wide[pipe] + 1.2, cap_style="flat")
    a, b = STRtree(clear).query(pipes, predicate="intersects")
    pipes = np.array([p.difference(shapely.union_all(clear[b[a == i]])) for i, p in enumerate(pipes)], object)
    print(f"{shapely.length(g[pipe]).sum() / 1000:.0f} km underground")
    tree, count = STRtree(pipes), dict(water=0, crossed=0, files=0)
    for _ in range(2):                       # rounding to whole metres can leave a strip along a pipe
        rework(OUT / "overview.bin", 1, np.zeros(2), tree, pipes, count)
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        rework(OUT / "tiles" / f"{i}.bin", .1, np.array([tx + .5, ty + .5]) * TILE_M, tree, pipes, count)
    print(f"{count['water'] / 1e4:.1f} ha of water taken away, {count['crossed']} crossed outlines, {count['files']} files changed")


if __name__ == "__main__":
    main()
