"""Hedges and shrubs along the walls of condominiums and private apartment blocks, added to the files of planting.py.

    python pipeline/city/beds.py

planting.py knows only plants that the satellites could tell from trees. Beds along a wall are too narrow for that, and nobody maps
them, so these are an estimate. They stand only where
nothing else is: straight in the lawn, or on paved ground in a bed of soil with a concrete edge. Run it again after planting.py,
the tiles, streets, footpaths, fences.py, gardens.py, pools.py or plots.py. It replaces its own plants and changes nothing when run again.
"""
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from PIL import Image
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
import cover  # noqa: E402
import keepclear  # noqa: E402
from common import DEST, TILE_M, UNIT, publish  # noqa: E402
from config import OUT  # noqa: E402
from container import unpack  # noqa: E402
from gardens import chance, fronts, rectangle  # noqa: E402
from obstacles import boundaries, discs, fences as hoardings  # noqa: E402
from placement import base, files, footpaths, lots, network  # noqa: E402
from space import items as placed, polygons  # noqa: E402

BED = 6                                    # p_kind of the first bed; planting.py uses the numbers below it. bedOf() in src/city/planting/bed.ts reads the rest
RUN = 24                                   # p_kind of the first run of verges.py
SHRUB, HEDGE, FLOWER = range(3)            # what grows at the wall
HOMES = (6, 7)                             # b_style: condominium tower, low apartment block
LONG = 2.                                  # metres of hedge in one piece
SOIL = 1.2                                 # metres from the wall to the middle of the bed
SEEN = 25.                                 # metres from a road or cycling path, at the most
VERGE = 2                                  # p_kind of the streets' surfaces
SOFT = (2, 3, 4, 11, 12)                   # a_kind: park, forest, grass, wetland, golf
KEPT = (5, 6, 7, 8, 9, 10)                 # water, sand, pitch, pool, plaza, airfield: nothing is planted there


def painted(soft=SOFT):
    """What the app paints on the ground: areas where plants grow, and areas that stay free."""
    got = [], []
    wide = unpack((OUT / "overview.bin").read_bytes())[1]  # the large areas, in whole metres
    parts = [(wide, 1, np.zeros(2))] + [(unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1], 10, (np.array(t[:2]) + .5) * TILE_M)
                                        for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"])]
    for s, unit, at in parts:
        g = polygons(s["a_xy"].reshape(-1, 2) / unit, s["a_n"], s["a_rings"], at)
        for out, kinds in zip(got, (soft, KEPT)):
            out.append(g[np.isin(s["a_kind"], kinds)])
    return [STRtree(shapely.make_valid(np.concatenate(g))) for g in got]


def plants(ours=(BED, RUN)):
    """Everything in the files of planting.py but the kinds of one script, by default these beds: position, heading, kind, height."""
    out = []
    for name in json.loads((DEST / "planting" / "manifest.json").read_text())["tiles"]:
        s = unpack((DEST / "planting" / f"{name}.bin").read_bytes())[1]
        at = s["p_xy"].reshape(-1, 2) * UNIT + (np.array([int(v) for v in name.split("_")]) + .5) * TILE_M
        out.append(np.column_stack([at, s["p_dir"] / 256 * 2 * np.pi, s["p_kind"], s["p_h"]])[(s["p_kind"] < ours[0]) | (s["p_kind"] >= ours[1])])
    return np.concatenate(out)


def walls():
    """The garden walls and gates of plots.py, as lines."""
    out = []
    for at, s in files(DEST / "plots"):
        mid, v = s["p_xy"].reshape(-1, 2) * UNIT + at, np.column_stack([s["p_dx"], s["p_dy"]]) * UNIT
        out.append(np.stack([mid - v, mid + v], 1))
    return shapely.linestrings(np.concatenate(out))


def rows(b):
    """A hedge along each long wall, in some places with shrubs in front, and gaps where people may come out."""
    ours = np.flatnonzero(np.isin(b["style"], HOMES) & (b["base"] == 0) & (b["top"] > 5) & (shapely.get_type_id(b["geom"]) == 3) & (shapely.area(b["geom"]) > 120))
    k, way, along, mid, size = fronts(b["geom"][ours], None, None, None, 5., False)
    n = ((size - 1) // LONG).astype(int)
    e = np.repeat(np.arange(len(n)), n)
    slot = np.arange(len(e)) - np.repeat(np.cumsum(n) - n, n)
    foot = mid[e] + along[e] * ((slot - (n[e] - 1) / 2) * LONG)[:, None]
    # The same planting around one building; a gap is always 4 m or more
    yard = shapely.get_coordinates(shapely.centroid(b["geom"][ours[k[e]]]))
    look, group = chance(yard, 1), slot // 3
    gap = chance(mid[e] + group[:, None], 2) < .22
    first = np.where(look < .7, HEDGE, np.where(look < .85, SHRUB, FLOWER))
    front = np.where(chance(mid[e] + (slot // 5)[:, None], 4) < .35, np.where(chance(yard, 3) < .5, 2, 1), 0)      # nothing, shrubs, flowering shrubs
    turn = np.arctan2(way[e][:, 0], way[e][:, 1]) % (2 * np.pi)
    high = 8 + 2 * (chance(yard, 5) * 2.99).astype(int)                    # tenths of a metre
    return np.column_stack([foot + way[e] * SOIL, turn, first + 3 * front, high])[~gap]


def main():
    b, water = base()
    b = {k: v[b["base"] < 3.5] for k, v in b.items()}
    c = rows(b)
    at = c[:, :2]
    P = shapely.points(at)
    print(len(at), "places along the walls")
    line, flags, _, level, half = network()
    # Only where a rider can see it: no building or garden wall between the bed and the nearest road
    way = np.column_stack([np.sin(c[:, 2]), np.cos(c[:, 2])])
    ok = np.zeros(len(at), bool)
    i = STRtree(line).query_nearest(P, max_distance=SEEN, all_matches=False)
    look = shapely.shortest_line(P[i[0]], line[i[1]])
    hidden = np.unique(np.concatenate([STRtree(v).query(look, predicate="intersects")[0] for v in (b["geom"], boundaries(), walls())]))
    ok[np.delete(i[0], hidden)] = True
    soft, kept = painted()
    # ---- lawn: verges and parks, or plain land that the satellites saw green
    street = [(polygons(s["p_xy"].reshape(-1, 2) / 40, s["p_n"], s["p_rings"], at), s["p_kind"], polygons(s["a_xy"].reshape(-1, 2) / 40, s["a_n"], s["a_rings"], at)) for at, s in files(OUT / "streets")]
    paving, kind, tarmac = (np.concatenate(v) for v in zip(*street))
    grass = np.asarray(Image.open(DEST / "cover" / "cover.webp").convert("RGB"))[..., 0] / 255
    x, y = ((at - [cover.X0, cover.Y1]) / [cover.CELL, -cover.CELL]).astype(int).T
    lawn = grass[np.clip(y, 0, cover.H - 1), np.clip(x, 0, cover.W - 1)] > .45
    for tree in (soft, STRtree(paving[kind == VERGE])):
        lawn[np.unique(tree.query(P, predicate="intersects")[0])] = True
    ok[np.unique(kept.query(P, predicate="dwithin", distance=1.5)[0])] = False
    old = plants()
    spot, radius, leaves = discs()
    ride = shapely.buffer(line[level == 0], np.maximum(half[level == 0], .8), cap_style="flat")
    paths = [keepclear.ground(tuple(int(v) for v in f.stem.split("_"))) for f in (OUT / "streets").glob("*_*.bin")]
    for what, gap in ((np.concatenate(paths), 1.3), (tarmac, 1.3), (paving[kind != VERGE], 1.3), (ride, 1.3), (footpaths()[0], 1.7), (lots(), 1.3), (water, 1.3),
                      (np.concatenate([hoardings(), boundaries()]), 1.3), (shapely.points(old[(old[:, 3] > 0) & (old[:, 3] < RUN), :2]), 1.6), (shapely.points(old[old[:, 3] >= RUN, :2]), 3.2),
                      (shapely.buffer(shapely.points(spot[~leaves]), radius[~leaves], quad_segs=2), 1.1),
                      (shapely.points(np.concatenate([placed(p)[0] for p in ("utilities", "tanks", "petrol", "chargers", "sites", "gardens", "pools", "exits")])), 4.)):
        ok[np.unique(STRtree(what).query(P, predicate="dwithin", distance=gap)[0])] = False
    # The whole bed keeps clear of every building but the one it lies along, and lies on the land
    side = np.column_stack([-way[:, 1], way[:, 0]])
    bed = rectangle(at, side, way, np.full(len(at), -LONG / 2), np.full(len(at), LONG / 2), np.full(len(at), -.9), np.full(len(at), 1.))
    ok[np.unique(STRtree(b["geom"]).query(bed, predicate="intersects")[0])] = False
    print(int(ok.sum()), "beds,", int((ok & lawn).sum()), "of them in a lawn")
    c[:, 3] += BED + 9 * ~lawn                                             # on paved ground with soil and an edge
    c = c[ok]
    c = np.concatenate([old, c])
    m = json.loads((DEST / "planting" / "manifest.json").read_text())
    more = "the beds along the walls of condominiums and private apartment blocks"
    publish("planting", m["name"], c[:, :2], heading=c[:, 2], kind=c[:, 3].astype(int), items={"p_h": ("u1", c[:, 4].astype(int))}, sources=m["sources"], checks=m["checks"],
            measured=m["measured"], estimated=m["estimated"] if more in m["estimated"] else f"{m['estimated']}, and {more}")


if __name__ == "__main__":
    main()
