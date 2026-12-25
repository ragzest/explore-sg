"""Give shopping centres their shop fronts. Usage: python pipeline/malls.py, which build.py runs near its end.

OpenStreetMap files most of Orchard Road's malls as plain commercial buildings, so they were drawn as offices with empty
lobbies. A building counts as a mall if the places layer of Overture Maps has a shopping centre of the same name in it.
Edits public/data in place and changes nothing when run again.
"""
import collections
import json
import re

import numpy as np
import shapely
from shapely import STRtree

import heights as H
import styles as S
from config import OUT
from container import pack, unpack

PLAIN = re.compile(r"\b(the|shopping|centre|center|mall|singapore|plaza|building|complex|city|orchard road)\b|[^a-z0-9]+")
SAYS_SO = re.compile(r"\b(shopping|mall|arcade)\b", re.I)
SURE = .6        # least confidence of the places layer
NOT = {"tanboonliat", "bencoolen"}      # an old factory and a block of flats, each with a few shops
LOW_M = 45       # as in styleOf() in src/engine/solids.ts: what is higher over a mall is offices, rooms or flats


def key(name):
    return PLAIN.sub("", PLAIN.sub(" ", name.lower()))


def mall_style(cat, name, top):
    """The new (style, type) of one part of a mall, or None to leave it as it is."""
    if cat == H.TRANSPORT:              # a bridge of shops across a road
        return S.OFFICE_GLASS, H.RETAIL
    if (cat in (H.CONDO, H.HOTEL) and top > LOW_M) or (cat == H.HOTEL and not SAYS_SO.search(name)):
        return None
    return S.MALL, H.RETAIL


def outer(s, scale, at):
    """The outer ring of every solid of a file."""
    xy, ends = s["b_xy"].reshape(-1, 2) / scale + at, np.r_[0, np.cumsum(s["b_n"].astype(int))]
    first = np.r_[0, np.cumsum(s["b_rings"].astype(int))[:-1]]
    return [shapely.Polygon(xy[ends[k]:ends[k + 1]]) for k in first]


def save(path, s, style, cat, wall):
    new = dict(b_style=style, b_cat=cat, b_wall=wall)
    path.write_bytes(pack({k: (v.dtype.str[1:], new.get(k, v)) for k, v in s.items()}))


def main():
    from build import load, name_of
    from config import TILE_M
    t, g = load("place", ["names", "taxonomy", "confidence", "geometry"])
    places = [(key(name_of(r["names"]) or ""), p) for r, p in zip(t.to_pylist(), g)
              if (r["taxonomy"] or {}).get("primary") == "shopping_mall" and r["confidence"] > SURE]
    places = [q for q in places if q[0] not in NOT]
    tree, found = STRtree([p for _, p in places]), []
    far = unpack((OUT / "overview.bin").read_bytes())[1]
    coarse = [far[f"b_{k}"].copy() for k in ("style", "cat", "wall")]
    rough = np.array([shapely.make_valid(p) for p in outer(far, 1, (0, 0))], object)
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        path = OUT / "tiles" / f"{i}.bin"
        s, meta = unpack(path.read_bytes())[1], json.loads((OUT / "tiles" / f"{i}.json").read_text())
        rings, parts = None, collections.defaultdict(list)
        for k, b in enumerate(s["b_id"].tolist()):
            parts[b].append(k)
        style, cat, wall = (s[f"b_{k}"].copy() for k in ("style", "cat", "wall"))
        mine = np.flatnonzero(far["b_tile"] == i)
        for b, ks in parts.items():
            name = meta[b].get("n")
            if not name or "b" in meta[b] or len(key(name)) < 3 or style[ks[0]] in (S.MALL, S.HERITAGE, S.SHOPHOUSE, S.HDB_SHOPS, S.CANOPY):
                continue
            rings = rings or outer(s, 10, ((tx + .5) * TILE_M, (ty + .5) * TILE_M))
            if sum(rings[k].area for k in ks) < 800 or not any(places[j][0] == key(name) for k in ks for j in tree.query(rings[k], predicate="dwithin", distance=15)):
                continue
            changed = False
            for k in ks:
                top = s["b_top"][k] / 10
                new = mall_style(int(s["b_cat"][k]), name, top)
                if not new or s["b_cat"][k] == H.RETAIL:
                    continue
                same = [m for m in mine if far["b_top"][m] == s["b_top"][k] and far["b_cat"][m] == s["b_cat"][k]
                        and shapely.area(shapely.intersection(rough[m], shapely.make_valid(rings[k]))) > .5 * rough[m].area]
                for st, c, w, at in ((style, cat, wall, [k]), (*coarse, same)):
                    st[at], c[at] = new
                    if s["b_cat"][k] == H.TRANSPORT:
                        w[at] = 0
                changed = True
            if changed:
                found.append(name)
        if (style != s["b_style"]).any():
            save(path, s, style, cat, wall)
    if found:
        save(OUT / "overview.bin", far, *coarse)
    print(len(found), "malls that were drawn as something else:", ", ".join(sorted(found)))


if __name__ == "__main__":
    main()
