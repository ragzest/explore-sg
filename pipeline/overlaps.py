"""Trim building parts that share a wall or a roof, so that they stop flickering. Usage: python pipeline/overlaps.py

OpenStreetMap maps a podium and the tower on it as two outlines, or one building twice. Where both have a wall in the same
plane, the graphics card cannot tell which is in front and shows a changing mix of the two. Here one of them gives way: the
part that reaches higher and lower stays whole, and the other loses what lies inside it. Where one starts below the top of
another, the lower one stops where the upper begins. What the two cover together stays the same.

build.py runs this at its end. It edits public/data in place and changes nothing when run again.
A building that lies wholly inside another shrinks a little, out of sight, so that it can still be searched for by name.
"""
import collections
import json

import numpy as np
import shapely
from shapely import STRtree

import heights as H
import styles as S
from config import OUT, TILE_M
from container import pack, unpack

NEAR_M = .12      # walls closer than this flicker; the files are precise to 0.1 m
FAR_M = .6        # the same for the outlines of the whole island, which are precise to 1 m
LEVEL_M = .3      # heights closer than this count as equal
DECK_M = 3.25     # as DECK in src/engine/solids.ts: an HDB block over a void deck has no walls below this
HOMES_M = 12      # HDB buildings taller than this are blocks of flats
LEAST_M2 = 1      # smaller patches are left alone
OPEN = range(S.HDB_SLAB, S.HDB_TOWER + 1)


class Solid:
    """One footprint pulled up from `base` to `top`. `lo` is where its walls start. Heights in metres."""
    __slots__ = ("g", "base", "top", "lo", "look", "key", "order", "raw", "named")

    def __init__(self, g, base, top, lo, look, key, order, raw=None):
        self.g, self.base, self.top, self.lo, self.look, self.key, self.order, self.raw = g, base, top, lo, look, key, order, raw
        self.named = False

    def but(self, g, top=None):
        top = self.top if top is None else top
        new = Solid(g, self.base, top, min(self.lo, top), self.look, self.key, self.order)
        new.named = self.named
        return new


def edges(g):
    """Both ends of every wall, with the building on its left."""
    g = shapely.geometry.polygon.orient(g)
    rings = [np.asarray(r.coords)[:, :2] for r in (g.exterior, *g.interiors)]
    return np.concatenate([c[:-1] for c in rings]), np.concatenate([c[1:] for c in rings])


def shared_wall(p, q, reach):
    """Metres of wall that p and q have in one plane, facing the same way."""
    (a0, a1), (b0, b1) = edges(p), edges(q)
    d, e = a1 - a0, b1 - b0
    long = np.hypot(*d.T) + 1e-9
    d, e = d / long[:, None], e / (np.hypot(*e.T) + 1e-9)[:, None]
    r0, r1 = b0[None] - a0[:, None], b1[None] - a0[:, None]
    off = [np.abs(r[..., 0] * d[:, None, 1] - r[..., 1] * d[:, None, 0]) for r in (r0, r1)]
    t0, t1 = ((r * d[:, None]).sum(-1) for r in (r0, r1))
    both = np.minimum(np.maximum(t0, t1), long[:, None]) - np.maximum(np.minimum(t0, t1), 0)
    return float((both * ((d @ e.T > .99) & (off[0] < reach) & (off[1] < reach) & (both > .5))).sum())


def clash(a, b, reach, grid):
    """Do two solids that overlap on the map show two faces in one place?"""
    lap = shapely.intersection(a.g, b.g)
    inside = lap.area
    if inside < LEAST_M2 or lap.buffer(-.8 * grid).is_empty:       # tidy() keeps slivers with both
        return False
    if abs(a.top - b.top) < .15 and (a.key == b.key or inside > .5 * min(a.g.area, b.g.area)):
        return True
    deep = min(a.top, b.top) - max(a.lo, b.lo)
    return deep > .2 and shared_wall(a.g, b.g, reach) * deep > LEAST_M2


def tidy(g, grid):
    """Polygons of g without slivers thinner than the files can hold."""
    faces = lambda x: [p for p in shapely.get_parts(shapely.get_parts(shapely.make_valid(x))) if p.geom_type == "Polygon"]
    g, thin = shapely.union_all(faces(g)), .8 * grid
    g = shapely.intersection(g, g.buffer(-thin, join_style="mitre").buffer(thin * 1.05, join_style="mitre"), grid_size=grid)
    return [p for p in faces(g) if p.area > 1.5]


def rank(o, other):
    """Which of two solids of one height stays whole. HDB's own records come first. Of two buildings the smaller stays, or
    it would be gone altogether; of two parts of one building the larger."""
    one = o.key is not None and o.key == other.key
    return o.look["b_src"] == H.SRC_HDB, round(o.g.area) * (1 if one else -1), -o.order


def trim(a, b, grid):
    """What is left of a and of b, as two lists."""
    covers = lambda p, q: p.lo <= q.lo + LEVEL_M and p.top >= q.top - LEVEL_M
    level = abs(a.top - b.top) <= LEVEL_M and abs(a.base - b.base) <= LEVEL_M
    over, under = level or covers(a, b), level or covers(b, a)
    if over or under:
        first = over if over != under else rank(a, b) >= rank(b, a)
        keep, lose = (a, b) if first else (b, a)
        left = [lose.but(p) for p in tidy(shapely.difference(lose.g, keep.g, grid_size=grid), grid)]
        return ([a], left) if first else (left, [b])
    up, down = (a, b) if a.top > b.top else (b, a)
    left = [down.but(p) for p in tidy(shapely.difference(down.g, up.g, grid_size=grid), grid)]
    if up.lo - down.base > .5:
        left += [down.but(p, up.lo) for p in tidy(shapely.intersection(down.g, up.g, grid_size=grid), grid)]
    return ([a], left) if up is a else (left, [b])


def tuck(o, around):
    """A building that lies inside another, just clear of its walls and roof, with nothing on top that could stick out."""
    g = next((g for g in (o.g.buffer(-.3, join_style="mitre"), o.g.buffer(-.15, join_style="mitre")) if g.area > .5), None)
    if g is None:
        return []
    g = max(shapely.get_parts(g), key=lambda p: p.area)
    small = o.but(shapely.set_precision(g, .1), max(o.base + .5, min(o.top, around.top) - 1.5))
    small.look = o.look | dict(b_style=S.SHED, b_roof=S.ROOFS["flat"])
    return [small]


def settle(solids, reach, grid):
    """Trim until nothing clashes. Returns (solids, pairs found at first, pairs left, buildings tucked inside another)."""
    live, fresh, found, inside, left = list(solids), None, 0, 0, 0
    count = collections.Counter(s.key for s in live)
    for turn in range(60):
        geoms = np.array([s.g for s in live], object)
        probe = np.arange(len(live)) if fresh is None else np.array([i for i, s in enumerate(live) if s in fresh], int)
        q, hit = STRtree(geoms).query(geoms[probe], predicate="intersects")
        pairs = sorted({(min(i, j), max(i, j)) for i, j in zip(probe[q].tolist(), hit.tolist()) if i != j})
        pairs = [(i, j) for i, j in pairs if min(live[i].top, live[j].top) > max(live[i].lo, live[j].lo) - .2 and clash(live[i], live[j], reach, grid)]
        if turn == 0:
            found = len(pairs)
        left = len(pairs)
        if not pairs or turn == 59:
            break
        fresh, new, used = set(), {}, set()
        for i, j in pairs:
            if i in used or j in used:      # its shape has just changed: look again next time
                fresh.update(new.get(i, [live[i]]) + new.get(j, [live[j]]))
                continue
            used |= {i, j}
            new[i], new[j] = trim(live[i], live[j], grid)
            for x, y in ((i, j), (j, i)):
                count[live[x].key] += len(new[x]) - 1
                if not count[live[x].key]:
                    new[x] = tuck(live[x], live[y])
                    count[live[x].key], inside = len(new[x]), inside + 1
            fresh.update(o for o in new[i] + new[j] if o not in (live[i], live[j]))
        live = [t for i, s in enumerate(live) for t in new.get(i, [s])]
    return live, found, left, inside


def new_blocks(solids, grid):
    """Where one of HDB's own outlines stands across another mapped building, that is mostly the same block mapped twice, or
    what stood there before. The other one gives way: a nameless one with much of itself inside goes, the rest is cut back.
    A block that stands on a wide podium stays on it. Returns {order: what is left} for the solids that change."""
    ours = [o for o in solids if o.look["b_src"] == H.SRC_HDB and o.top > HOMES_M]
    if not ours:
        return {}
    tree, out = STRtree([o.g for o in ours]), {}
    for o in solids:
        if o.look["b_src"] == H.SRC_HDB or not o.g.is_valid or o.look["b_roof"] >= S.SHAPED["dome"]:
            continue
        over = [h for h in (ours[i] for i in tree.query(o.g, predicate="intersects")) if min(o.top, h.top) > max(o.base, h.base) + .5]
        over = [h for h in over if not (o.top < h.top and h.g.intersection(o.g).area > .8 * h.g.area and o.g.area > 1.3 * h.g.area)]
        lap = shapely.union_all([h.g for h in over]).intersection(o.g).area if over else 0
        if lap < (20 if grid == 1 else 5) or lap > .97 * o.g.area and o.top < min(h.top for h in over):      # fully inside: shops or a hall under the block
            continue
        gone = lap > .4 * o.g.area and not o.named
        out[o.order] = [] if gone else [o.but(p) for p in tidy(shapely.difference(o.g, shapely.union_all([h.g for h in over]), grid_size=grid), grid)] or [o]
    return out


def read(s, scale, at, key, order, open_decks):
    """The solids of one file. `key` names the building of each."""
    xy, n, out = s["b_xy"].reshape(-1, 2) / scale + at, s["b_n"].astype(int), []
    names = [k for k in s if k.startswith("b_") and k not in ("b_xy", "b_n", "b_rings", "b_base", "b_top")]
    ends, ring = np.r_[0, np.cumsum(n)], 0
    for i, r in enumerate(s["b_rings"].tolist()):
        rings = [xy[ends[k]:ends[k + 1]] for k in range(ring, ring + r)]
        ring += r
        look = {k: s[k][i] for k in names}
        base, top, style = s["b_base"][i] / 10, s["b_top"][i] / 10, look["b_style"]
        lo = base
        if open_decks and not base:
            lo = max(2.2, top - .35) if style == S.CANOPY and top < 9 else DECK_M if style in OPEN and not look["b_ground"] and top > 12 else 0
        g = shapely.Polygon(rings[0], rings[1:])
        if not g.is_valid:              # an outline that touches itself: go by its main part
            g = max((p for p in shapely.get_parts(shapely.get_parts(shapely.make_valid(g))) if p.geom_type == "Polygon"), key=lambda p: p.area, default=g)
        out.append(Solid(g, base, top, lo, look, key(i), order + i, rings))
    return out


def write(s, solids, scale, at):
    """The sections of a file with these solids in place of the old ones."""
    xy, n, rings, attrs = [], [], [], collections.defaultdict(list)
    for o in solids:
        done = []
        for r in o.raw or rings_of(o.g):
            q = np.rint((r - at) * scale).astype(int)
            q = q[(q != np.roll(q, 1, axis=0)).any(1)]
            if len(q) > 2:
                done.append(q)
            elif not done:
                break
        if not done:
            continue
        xy += done
        n += map(len, done)
        rings.append(len(done))
        for k, v in dict(o.look, b_base=round(o.base * 10), b_top=round(o.top * 10)).items():
            attrs[k].append(v)
    put = dict(b_xy=np.concatenate(xy).ravel() if xy else [], b_n=n, b_rings=rings) | attrs
    return {k: (v.dtype.str[1:], put[k] if k in put else [] if k.startswith("b_") else v) for k, v in s.items()}


def rings_of(p):
    p = shapely.geometry.polygon.orient(p)
    return [np.asarray(p.exterior.coords)[:-1, :2]] + [np.asarray(r.coords)[:-1, :2] for r in p.interiors if shapely.Polygon(r).area > 4]


def rework(files, reach, open_decks):
    """files: [(path, scale, origin)]. Returns (pairs found, pairs left, buildings inside another)."""
    held, solids = [], []       # held: (sections, solids) of each file
    for f, (path, scale, at) in enumerate(files):
        s = unpack(path.read_bytes())[1]
        key = (lambda i, s=s, f=f: (f, int(s["b_id"][i]))) if "b_id" in s else (lambda i: None)
        mine = read(s, scale, np.array(at), key, len(solids), open_decks)
        about = path.with_suffix(".json")
        meta = json.loads(about.read_text()) if "b_id" in s else None
        for o in mine:
            o.named = meta is None and o.g.area > 3000 or meta is not None and bool(meta[o.key[1]].get("n"))
        held.append((s, mine))
        solids += mine
    # Domes and spires have their own shape inside the outline
    pieces = collections.defaultdict(list, new_blocks(solids, 1 / files[0][1]))
    double = set(pieces)
    solids = [p for o in solids for p in (pieces[o.order] if o.order in double else [o])]
    pieces.clear()
    fit = [o for o in solids if o.look["b_roof"] < S.SHAPED["dome"] and o.g.is_valid]
    live, found, left, inside = settle(fit, reach, 1 / files[0][1])
    for o in live:
        pieces[o.order].append(o)
    sorted_out = {o.order for o in fit} | double
    for (path, scale, at), (s, mine) in zip(files, held):
        out = [p for o in mine for p in (pieces[o.order] if o.order in sorted_out else [o])]
        if out != mine:
            path.write_bytes(pack(write(s, out, scale, np.array(at))))
    return found, left, inside, len(double)


def main():
    index = json.loads((OUT / "index.json").read_text())
    tiles = [(OUT / "tiles" / f"{i}.bin", 10, ((tx + .5) * TILE_M, (ty + .5) * TILE_M)) for i, (tx, ty, *_) in enumerate(index["tiles"])]
    near = rework(tiles, NEAR_M, True)
    far = rework([(OUT / "overview.bin", 1, (0, 0))], FAR_M, False)
    print(f"near: {near[0]} pairs, {near[1]} left, {near[2]} buildings inside another; far: {far[0]} pairs, {far[1]} left; "
          f"{near[3]} near and {far[3]} far gave way to HDB blocks")


if __name__ == "__main__":
    main()
