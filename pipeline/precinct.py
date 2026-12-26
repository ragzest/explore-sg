"""What small nameless buildings between HDB blocks are. Usage: python pipeline/precinct.py

Land with HDB blocks is zoned residential, so the pavilions, bin centres, substations and stores between them passed for landed
houses, with windows, front doors and garden walls. Real landed houses stand close together. A house without a name or an address
that is near an HDB block, and has no more than a few others beside it, is taken for a service building of the estate.

HDB's register also lists buildings without homes, shops or a market. They were drawn as rows of shops, as were some without a record. Those whose name says that they hold shops stay shops. Large ones that carry several
blocks are the car parks of newer precincts, with a garden on the roof. The others are service and community buildings.

build.py runs this near the end. It also works on tiles that were built before: it edits public/data/tiles in place and changes nothing
when run again. Afterwards run overlaps.py, because roofs move, and what draws around houses: city/gardens.py, city/plots.py.
"""
import json
import re

import numpy as np
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from shapely import STRtree

import heights as H
import styles as S
from config import OUT, TILE_M
from container import pack, unpack
from overlaps import read

NEAR_M = 40                 # from an HDB block
ROW_M, GROUP = 12, 4        # landed houses are nearer than this to each other, and more than this many
APART_M = .4                # nearer than this to a neighbour counts as built on to it
OPEN_M2 = 15, 160           # pavilions and shelters between blocks
GUESSED = H.SRC_NEIGHBOURS, H.SRC_TYPE, H.SRC_SATELLITE     # the satellite sees trees and blocks beside something this small
ONE_STOREY_M2 = 400
DECK_M2, DECK_YEAR = 2000, 2000     # smaller or older podiums are something else
DECK_LEVELS = 2             # taller ones are complexes with shops and a hawker centre, such as Woodleigh Village
SHOPS = re.compile(r"\b(mall|shopping|hawker|market|hub|plaza)\b", re.I)     # the register does not know every one of them
BLOCK_DM = 300              # nothing but a block of flats is this tall here
GARDEN = 7                  # in b_flat of a car park: it has a garden on its roof
DECK_FLOOR_M, PARAPET_M = 3.4, 1.1


def open_sided(area, slender, alone, luck):
    """Whether to draw it as a pavilion on posts. Nothing records it, so it is by shape, and by chance for the rest."""
    return alone & (area > OPEN_M2[0]) & (area < OPEN_M2[1]) & (slender < 2.2) & (luck < .5)


def sort(write=True):
    """Gives them their new kind, and returns how many there were."""
    named = set()
    files, solids, kind, bare, year, parts, empty, built, levels = [], [], [], [], [], [], [], [], []
    for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        path = OUT / "tiles" / f"{i}.bin"
        meta, s = unpack(path.read_bytes())
        names = json.loads(path.with_suffix(".json").read_text())
        files.append((path, meta, s, len(solids)))
        solids += [o.g for o in read(s, 10, (np.array(t[:2]) + .5) * TILE_M, lambda k: k, 0, False)]
        year += np.where(s["b_cat"] == H.HDB_HOME, s["b_year"], 0).tolist()
        called = np.array([bool(SHOPS.search(n.get("n", ""))) for n in names], bool)[s["b_id"]]
        # What an earlier run got wrong: shopping centres that HDB sold, and a block of flats without a record
        odd = (s["b_cat"] == H.HDB_OTHER) & (s["b_style"] == S.PLAIN) & (s["b_base"] == 0)
        style = np.select([odd & (s["b_top"] > BLOCK_DM), odd & called], [S.HDB_BLOCK, S.HDB_SHOPS], s["b_style"].astype(int))
        tall = (s["b_style"] == S.CARPARK) & (s["b_flat"] == GARDEN) & (s["b_levels"] > DECK_LEVELS)
        style[tall] = S.HDB_SHOPS
        if (style != s["b_style"]).any():
            s["b_style"], s["b_flat"] = style.astype(s["b_style"].dtype), np.where(tall, 0, s["b_flat"]).astype(s["b_flat"].dtype)
            named.add(path)
        kind += s["b_style"].tolist()
        empty += ((s["b_cat"] == H.HDB_OTHER) & (s["b_style"] == S.HDB_SHOPS) & ~called & (s["b_top"] <= BLOCK_DM) & (s["b_ground"] == S.VOID_DECK) & (s["b_base"] == 0)).tolist()
        built += s["b_year"].tolist()
        levels += s["b_levels"].tolist()
        bare += [not set(names[k]) - {"o"} for k in s["b_id"]]
        parts += np.bincount(s["b_id"], minlength=1)[s["b_id"]].tolist()
    g, kind, bare, year, parts = np.array(solids, object), np.array(kind), np.array(bare), np.array(year), np.array(parts)
    house, blocks = np.flatnonzero(np.isin(kind, (S.HOUSE, S.HOUSE_ROW))), np.flatnonzero(year)
    a, b = STRtree(g[house]).query(g[house], predicate="dwithin", distance=ROW_M)
    group = connected_components(coo_matrix((np.ones(len(a)), (a, b)), shape=(len(house),) * 2))[1]
    few = house[(np.bincount(group)[group] <= GROUP) & bare[house]]
    (a, b), far = STRtree(g[blocks]).query_nearest(g[few], max_distance=NEAR_M, all_matches=False, return_distance=True)
    found, block = few[a], blocks[b]
    a, b = STRtree(g).query(g[found], predicate="dwithin", distance=APART_M)
    alone = (np.bincount(a, minlength=len(found)) == 1) & (parts[found] == 1)
    sides = shapely.get_coordinates(shapely.oriented_envelope(g[found])).reshape(-1, 5, 2)
    w, d = np.hypot(*(sides[:, 1] - sides[:, 0]).T), np.hypot(*(sides[:, 2] - sides[:, 1]).T)
    area, mid = shapely.area(g[found]), shapely.get_coordinates(shapely.centroid(g[found]))
    luck = np.abs(np.sin(mid[:, 0] * 12.9898 + mid[:, 1] * 78.233) * 43758.5453) % 1
    pavilion = open_sided(area, np.maximum(w, d) / np.maximum(np.minimum(w, d), .1), alone, luck)

    empty = np.flatnonzero(empty)
    a, b = STRtree(g[blocks]).query(g[empty], predicate="dwithin", distance=1)
    deck = (np.bincount(np.unique(a * len(g) + b) // len(g), minlength=len(empty)) >= 2) & (shapely.area(g[empty]) > DECK_M2) & (np.array(built)[empty] > DECK_YEAR - 1900)

    stay = (shapely.area(g[empty]) > DECK_M2) & (np.array(levels)[empty] > DECK_LEVELS)
    empty, deck = empty[~stay], deck[~stay]

    for path, meta, s, first in files:
        here = (empty >= first) & (empty < first + len(s["b_id"]))
        if here.any():
            s = {name: v.copy() for name, v in s.items()}
            k, on = empty[here] - first, deck[here]
            s["b_style"][k] = np.where(on, S.CARPARK, S.PLAIN)
            s["b_flat"][k] = np.where(on, GARDEN, s["b_flat"][k])
            s["b_top"][k] = np.where(on, np.rint((np.maximum(s["b_levels"][k], 1) * DECK_FLOOR_M + PARAPET_M) * 10), s["b_top"][k])
        mine = (found >= first) & (found < first + len(s["b_id"]))
        if not mine.any() and not here.any() and path not in named:
            continue
        k, on, size = found[mine] - first, pavilion[mine], area[mine]
        s = {name: v.copy() for name, v in s.items()}
        s["b_style"][k] = np.where(on, S.CANOPY, S.PLAIN)
        s["b_cat"][k] = H.OTHER
        s["b_year"][k] = np.where(on, year[block[mine]], s["b_year"][k])         # a pavilion is as old as its block
        low = (size < ONE_STOREY_M2) & (parts[found[mine]] == 1) & np.isin(s["b_src"][k], GUESSED) & (s["b_base"][k] == 0)
        top = [round(H.hut_height(min(v, 150)) * 10) for v in size]
        s["b_top"][k] = np.where(low, np.minimum(s["b_top"][k], top), s["b_top"][k])
        s["b_levels"][k] = np.where(low, 1, s["b_levels"][k])
        if write:
            path.write_bytes(pack({name: (v.dtype.str[1:], v) for name, v in s.items()}, meta))
    print(len(found), "nameless houses between HDB blocks are service buildings,", int(pavilion.sum()), "of them pavilions on posts")
    print(len(empty), "HDB buildings without shops on record,", int(deck.sum()), "of them car parks with a garden on the roof")
    return len(found)


if __name__ == "__main__":
    sort()
