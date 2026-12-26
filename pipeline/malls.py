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
# Malls that the places layer files as something else, by their name on the map
ALSO = {"Ngee Ann City", "Jurong Point", "313@Somerset", "Bugis Junction", "Cathay Cineleisure Orchard", "Compass One", "Eastpoint Mall", "Funan",
        "Lot One, Shoppers' Mall", "Suntec City", "Tiong Bahru Plaza", "Thomson Plaza", "The Paragon"}
# Closed malls that were drawn as a row of shops under flats, because HDB built them or nothing says more than "shops". Markets and open rows of shops stay as they are
INDOOR = {"The Clementi Mall", "Bugis Cube Shopping Mall", "The Flow Mall", "Pioneer Mall", "Choa Chu Kang Centre", "Punggol Plaza", "Vista Point", "Rivervale Plaza", "Heartland Mall", "Loyang Point",
          "Canberra Plaza", "Northshore Plaza I", "Northshore Plaza II", "Parc Point", "Plantation Plaza", "Toa Payoh Mall", "Gek Poh Shopping Centre", "Elias Mall", "Greenridge Shopping Centre", "HDB Hub"}
# Walls known from photographs: the design, as kin() in src/engine/solids.ts numbers them (51 for each), and the colour. First what is up to LOW_M high, then the towers
STONE, GLASS, SMALL_WINDOWS, ALL_GLASS = 180, 128, 26, 180
LOOKS = {"Ngee Ann City": ((S.MALL, H.RETAIL, STONE, (134, 92, 84)), (S.OFFICE_GRID, H.OFFICE, SMALL_WINDOWS, (146, 108, 98))),
         "ION Orchard": ((S.MALL, H.RETAIL, GLASS, (84, 90, 97)), (S.CONDO_TOWER, H.CONDO, ALL_GLASS, (118, 127, 134)))}
TOWER_M = 20      # what is filed as offices, rooms or flats and is higher than this is no shed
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


def tower_style(style, cat, top):
    """The style of an office, hotel or apartment tower that was drawn as a shed with blank walls, or None."""
    if style != S.SHED or top <= TOWER_M or cat not in (H.CONDO, H.OFFICE, H.HOTEL):
        return None
    return S.CONDO_TOWER if cat == H.CONDO else S.OFFICE_GLASS


def rgb565(c):
    return (c[0] >> 3) << 11 | (c[1] >> 2) << 5 | c[2] >> 3


def outer(s, scale, at):
    """The outer ring of every solid of a file."""
    xy, ends = s["b_xy"].reshape(-1, 2) / scale + at, np.r_[0, np.cumsum(s["b_n"].astype(int))]
    first = np.r_[0, np.cumsum(s["b_rings"].astype(int))[:-1]]
    return [shapely.Polygon(xy[ends[k]:ends[k + 1]]) for k in first]


def save(path, s, style, cat, wall, ground):
    new = dict(b_style=style, b_cat=cat, b_wall=wall, b_ground=ground)
    path.write_bytes(pack({k: (v.dtype.str[1:], new.get(k, v)) for k, v in s.items()}))


def main():
    from build import load, name_of
    from config import TILE_M
    t, g = load("place", ["names", "taxonomy", "confidence", "geometry"])
    places = [(key(name_of(r["names"]) or ""), p) for r, p in zip(t.to_pylist(), g)
              if (r["taxonomy"] or {}).get("primary") == "shopping_mall" and r["confidence"] > SURE]
    places = [q for q in places if q[0] not in NOT]
    tree, found, towers = STRtree([p for _, p in places]), [], 0
    far = unpack((OUT / "overview.bin").read_bytes())[1]
    coarse = [far[f"b_{k}"].copy() for k in ("style", "cat", "wall", "ground")]
    rough = np.array([shapely.make_valid(p) for p in outer(far, 1, (0, 0))], object)
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        path = OUT / "tiles" / f"{i}.bin"
        s, meta = unpack(path.read_bytes())[1], json.loads((OUT / "tiles" / f"{i}.json").read_text())
        rings, parts = None, collections.defaultdict(list)
        for k, b in enumerate(s["b_id"].tolist()):
            parts[b].append(k)
        style, cat, wall, ground = (s[f"b_{k}"].copy() for k in ("style", "cat", "wall", "ground"))
        mine = np.flatnonzero(far["b_tile"] == i)
        for k in range(len(style)):
            if new := tower_style(style[k], cat[k], s["b_top"][k] / 10):
                style[k] = new
                towers += 1
                rings = rings or outer(s, 10, ((tx + .5) * TILE_M, (ty + .5) * TILE_M))
                for m in mine:
                    if far["b_top"][m] == s["b_top"][k] and far["b_cat"][m] == cat[k] and rough[m].intersects(shapely.make_valid(rings[k])):
                        coarse[0][m] = new
        for b, ks in parts.items():
            name = meta[b].get("n")
            look, indoor = LOOKS.get(name), name in INDOOR and style[ks[0]] == S.HDB_SHOPS
            if not name or not look and not indoor and ("b" in meta[b] or len(key(name)) < 3 or style[ks[0]] in (S.MALL, S.HERITAGE, S.SHOPHOUSE, S.HDB_SHOPS, S.CANOPY)):
                continue
            rings = rings or outer(s, 10, ((tx + .5) * TILE_M, (ty + .5) * TILE_M))
            if not look and not indoor and (sum(rings[k].area for k in ks) < 800 or name not in ALSO and not any(places[j][0] == key(name) for k in ks for j in tree.query(rings[k], predicate="dwithin", distance=15))):
                continue
            changed = False
            for k in ks:
                top = s["b_top"][k] / 10
                if look:
                    *new, design, colour = look[int(top > LOW_M)]
                    new += [rgb565(colour), design]
                    if new == [style[k], cat[k], wall[k], ground[k]]:
                        continue
                elif indoor:
                    # HDB's own head office is a tower
                    new = [*((S.OFFICE_GLASS, H.OFFICE) if top > LOW_M else (S.MALL, H.RETAIL)), wall[k], 0]
                else:
                    new = mall_style(int(s["b_cat"][k]), name, top)
                    if not new or s["b_cat"][k] == H.RETAIL:
                        continue
                    new = [*new, 0 if s["b_cat"][k] == H.TRANSPORT else wall[k], ground[k]]
                same = [m for m in mine if far["b_top"][m] == s["b_top"][k] and far["b_cat"][m] == s["b_cat"][k]
                        and shapely.area(shapely.intersection(rough[m], shapely.make_valid(rings[k]))) > .5 * rough[m].area]
                for sections, at in (((style, cat, wall, ground), [k]), (coarse, same)):
                    for section, v in zip(sections, new):
                        section[at] = v
                changed = True
            if changed:
                found.append(name)
        if any((v != s[f"b_{k}"]).any() for k, v in dict(style=style, cat=cat, wall=wall, ground=ground).items()):
            save(path, s, style, cat, wall, ground)
    if found or towers:
        save(OUT / "overview.bin", far, *coarse)
    print(towers, "towers that were drawn as sheds")
    print(len(found), "malls that were drawn as something else:", ", ".join(sorted(found)))


if __name__ == "__main__":
    main()
