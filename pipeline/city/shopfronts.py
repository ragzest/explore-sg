"""What stands in front of the shops under HDB blocks: awnings, goods, tables of coffee shops, and the raised step on a slope.
On shophouses: signs that stick out, and blinds between the pillars.

    python pipeline/city/shopfronts.py

Run it again after the building tiles, the streets, the footpaths (people.py) or anything beside them change. The bays, the trades and
which shops are shut follow the wall shader in src/engine/facades.ts, so the goods suit the sign above them. See docs/city/shopfronts.md.
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from hawkers import fronts  # noqa: E402
from common import TILE_M, UNIT, data_gov, open_data, publish, scene  # noqa: E402
from config import OUT  # noqa: E402
from container import unpack  # noqa: E402
from obstacles import discs, fences  # noqa: E402
from mapped import OSM  # noqa: E402
from placement import CITY, asphalt, base, files, footpaths, lots  # noqa: E402
from space import polygons  # noqa: E402

OUTLINES, REGISTER = "d_16b157c52ed637edd6ba1232e026258d", "d_17f5382f26140b1fdae0ba2ef6239d2f"
BAY, TURN = 5., .3                          # metres between shops, and how much a wall bends before it counts as a new one
HDB, CARPARK, SHOPS, SHOPHOUSE = (1, 2, 3, 4), 5, 18, 10     # b_style
AWNING, GOODS, TABLES, MORE, STEP, PAVED, BLADE, BLIND = 1, 2, 4, 8, 16, 32, 64, 128     # p_kind, added up
EAT = (0, 8, 17, 18, 22, 24)                # trades with tables, in the order of pipeline/shopart.py
SELL = (2, 5, 7, 9, 14, 15, 16, 21, 23, 25, 26, 28, 30, 31)
LOT = .05                                   # metres per step in the outlines of the parts carparks and play
BODY = .45                                  # room that somebody passing needs beside the middle of a path


def trade(seed, bays, k, east, north, span, head, many=32):
    """tradeOf() in src/engine/facades.ts. East and north are where the wall faces, head is the edge it starts with."""
    bays += 7 * (east * .8 - north * .6 > 0) + 16 * (-north * .8 - east * .6 > 0) + int(span * 2 + .01) * 3 + int(head) % 256 * 37 % 61
    return (seed * 13 + bays * 5 + k * (5 + seed * 7 % 5 * 2) + many * 64) % many, ((seed * 37 + bays * 11 + k * 61 + 6464) % 101 + .5) / 101


def runs(ring):
    """runs() in src/engine/solids.ts: length, distance along the wall, length of the whole wall and the edge it starts with, for each edge."""
    v = np.roll(ring, -1, 0) - ring
    size = np.maximum(np.hypot(*v.T), 1e-3)
    way = np.arctan2(v[:, 1], v[:, 0])
    bend = way - np.roll(way, 1)
    corner = np.abs(np.arctan2(np.sin(bend), np.cos(bend))) > TURN
    n, first = len(ring), int(np.argmax(corner)) if corner.any() else 0
    u, span, head, k = np.zeros(n), np.zeros(n), np.zeros(n, int), 0
    while k < n:
        run, at = [], 0.
        while True:
            j = (first + k) % n
            run.append(j)
            u[j] = at
            at += size[j]
            k += 1
            if k >= n or corner[(first + k) % n]:
                break
        span[run], head[run] = at, run[0]
    return size, u, span, head


def named():
    """Shops with a real name, from shopnames.py: where they are and what they sell. Nothing if that part has not run."""
    found = [(s["p_xy"].reshape(-1, 2) * UNIT + mid, s["p_slot"]) for mid, s in files(CITY / "shopnames", "[-0-9]*_*.bin")] if (CITY / "shopnames").exists() else []
    return (np.concatenate([f[0] for f in found]), np.concatenate([f[1] for f in found])) if found else (np.zeros((0, 2)), np.zeros(0, int))


def city_shops(s, seed):
    """Which malls, offices, condominiums and glass buildings have shops at street level, as facades.ts has it, and how tall their ground floor is."""
    style, cat, top = s["b_style"], s["b_cat"], s["b_top"] / 10
    mall, office, homes, glass = style == 13, (style == 12) & (cat != 13) & (top < 32) & (seed / 255 > .35), (style == 6) & (cat != 4), (style == 11) & (cat == 7)
    return mall | office | homes | glass, np.select([mall, office, homes, glass & (top > 60), glass], [5.4, 4.4, 4.2, 8., 5.5], 3.6)


def bays(city=False):
    """Every shop bay that lies on one straight piece of wall: middle at the wall, way out, width, trade, own number, block, wall.
    With `city` also those of malls and offices, all with the trade of the wall shader, and the height of the ground floor as a tenth column."""
    out, block, corners = [], [], []
    gone = STRtree(base()[0]["geom"])
    for i, t in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        mid, ends = (np.array(t[:2]) + .5) * TILE_M, np.cumsum(s["b_n"].astype(int))
        first = np.cumsum(s["b_rings"].astype(int)) - s["b_rings"]
        xy = s["b_xy"].reshape(-1, 2) * .1
        ring = lambda k: xy[ends[first[k]] - s["b_n"][first[k]]:ends[first[k]]]
        style, known = s["b_style"], {}
        firsts = xy[(ends[first] - s["b_n"][first]).astype(int)]
        seeds = np.floor(np.abs(firsts[:, 0] * 12.9898 + firsts[:, 1] * 78.233) * 43.7585 % 1 * 255.99).astype(int)
        more, tall = city_shops(s, seeds)
        for k in np.flatnonzero((s["b_base"] == 0) & (more * city | (np.isin(style, HDB) & (s["b_ground"] == 1)) | ((style == CARPARK) & (s["b_ground"] > 0) & (s["b_top"] > 64)) | (style == SHOPS) | (style == SHOPHOUSE))):
            r = ring(k)
            seed, bay = int(seeds[k]), 8. if style[k] == 13 else BAY
            size, u, span, head = runs(r)
            way = (np.roll(r, -1, 0) - r) / size[:, None]
            blank = np.zeros(len(r), bool)
            if style[k] == SHOPHOUSE:              # the long sides of a narrow house are blank walls
                box = shapely.get_coordinates(shapely.oriented_envelope(shapely.Polygon(r)))
                a, c = box[1] - box[0], box[2] - box[1]
                a, c = (a, c) if np.hypot(*a) > np.hypot(*c) else (c, a)
                if np.hypot(*c) < 9.2 and np.hypot(*a) > np.hypot(*c) * 1.5:
                    blank = np.abs(way @ a) / np.hypot(*a) > .8
            for j in np.flatnonzero((size > 3.5) & ~blank):
                n = max(1, int(span[j] / bay + .5))
                w = span[j] / n
                for b in range(n):
                    at = (b + .5) * w - u[j]
                    if at - w / 2 < -.05 or at + w / 2 > size[j] + .05:
                        continue
                    if s["b_id"][k] not in known:      # all corners of the block: the app works out the level of its floor from them
                        parts = np.flatnonzero(s["b_id"] == s["b_id"][k])
                        known[s["b_id"][k]] = len(corners)
                        corners.append(np.concatenate([ring(p) for p in parts]) + mid)
                        block.append((2 if style[k] == SHOPHOUSE else 3 if more[k] else int((np.isin(style[parts], HDB) | (style[parts] == 5)).any()), s["b_top"][parts].max() / 10))
                    slot, own = trade(seed, n, b, way[j, 1], -way[j, 0], span[j], head[j], 16 if style[k] == 13 else 32)
                    slot += 32 * (style[k] == 13)
                    out.append((*(r[j] + way[j] * at + mid), way[j, 1], -way[j, 0], w, slot, own, known[s["b_id"][k]], seed * 1000 + j, min(3.8 if style[k] == SHOPHOUSE else tall[k], max(s["b_top"][k] / 10 - 1, 2.6))))
    out = np.array(out)
    # A part of the city may stand here instead of the block, such as a hawker centre
    here = np.zeros(len(out), bool)
    here[gone.query(shapely.points(out[:, :2] - out[:, 2:4] * .5), predicate="intersects")[0]] = True
    here[STRtree(fronts()).query(shapely.points(out[:, :2]), predicate="dwithin", distance=.3)[0]] = False      # stalls of a hawker centre
    if not city:
        # A real shop sells what its record says
        spot, sells = named()
        if len(spot):
            far, i = cKDTree(spot).query(out[:, :2])
            out[far < .1, 5] = sells[i[far < .1]]
        out = out[:, :9]
    return out, here, corners, block


def known():
    """Blocks that HDB's register lists with shops, at their place in HDB's own map. Only those whose number exists once on the island."""
    outlines, date = data_gov(OUTLINES, "hdb_existing.geojson")
    register, listed = data_gov(REGISTER, "hdb_property.csv")
    rows, shapes_ = {}, {}
    for r in csv.DictReader(register.open()):
        rows.setdefault(r["blk_no"].strip(), []).append(r)
    for f in json.loads(outlines.read_text())["features"]:
        shapes_.setdefault(f["properties"]["BLK_NO"].strip(), []).append(f["geometry"])
    out = []
    for blk, r in sorted(rows.items()):
        if len(r) == 1 and r[0]["commercial"] == "Y" and r[0]["residential"] == "Y" and len(shapes_.get(blk, ())) == 1:
            c = shapely.geometry.shape(shapes_[blk][0]).centroid
            out.append((f"Block {blk} {r[0]['street'].title()}", c.y, c.x))
    return out, date, listed


def play():
    """Floors of playgrounds, and courts, of the part `play`."""
    f = unpack((CITY / "play/floors.bin").read_bytes())[1]
    ends, xy, out = np.cumsum(f["f_n"].astype(int)), f["f_xy"].reshape(-1, 2) * LOT, []
    for mid, s in files(CITY / "play", "[-0-9]*_*.bin"):
        at, turn = s["p_xy"].reshape(-1, 2) * UNIT + mid, s["c_dir"] / 65536 * 2 * np.pi
        for k in np.flatnonzero(s["p_kind"] < 30):
            if s["p_kind"][k] == 0:
                i = s["c_a"][k]
                out.append(shapely.Polygon(xy[ends[i] - f["f_n"][i]:ends[i]] + at[k]))
            else:
                w, l = s["c_a"][k] * LOT / 2, s["c_b"][k] * LOT / 2
                ahead = np.array([np.sin(turn[k]), np.cos(turn[k])])
                right = np.array([ahead[1], -ahead[0]])
                out.append(shapely.Polygon([at[k] + right * a * w + ahead * b * l for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]))
    return shapely.make_valid(np.array(out))


def solid_part(g):
    """Only the areas of a shape. Cutting leaves stray lines behind, which the next cut refuses."""
    return shapely.union_all([q for q in shapely.get_parts(shapely.make_valid(g)) if q.geom_type == "Polygon"])


def main():
    b, here, corners, block = bays()
    print(len(b), "bays,", (~here).sum(), "on buildings that something else replaces")
    b = b[here]
    at, way, wide = b[:, :2], b[:, 2:4], b[:, 4]
    slot, own, ref, wall = b[:, 5].astype(int), b[:, 6], b[:, 7].astype(int), b[:, 8].astype(int)
    along = np.column_stack([-way[:, 1], way[:, 0]])
    old = np.array([block[i][0] == 2 for i in ref])       # shophouses, which have a five-foot way instead of a pavement of their own
    top = np.array([block[i][1] for i in ref])

    # ---- what has to stay clear
    solid = base()[0]
    solid = solid["geom"][solid["base"] < 3.5]
    parking = [(np.array([int(v) for v in f.stem[1:].split("_")]) + .5, unpack(f.read_bytes())[1]) for f in sorted((CITY / "carparks").glob("a*_*.bin"))]
    parking = np.concatenate([polygons(s["s_xy"].reshape(-1, 2) * LOT, s["s_n"], s["s_rings"], mid * TILE_M) for mid, s in parking])
    parking = np.concatenate([parking, play()])
    path, kind = footpaths()
    spot, radius, soft = discs()
    trees = [STRtree(g) for g in (np.concatenate([asphalt(), lots(), base()[1]]), path, shapely.buffer(shapely.points(spot), radius, quad_segs=2), np.concatenate([fences(), parking]))]
    walls = STRtree(solid)

    def room(out0, out1, half, keep=.1, wander=BODY, posts=True, side=0):
        """Is the strip in front of each bay free, from out0 to out1 metres off the wall and `half` metres to both sides of its middle, or of a line `side` metres from it?"""
        c = [at + along * (side + s * half)[:, None] + way * o for s, o in ((1, out0), (1, out1), (-1, out1), (-1, out0))]
        g = shapely.polygons(np.stack(c, 1))
        ok = np.ones(len(g), bool)
        for tree, far in zip((*trees, walls), (keep, wander, keep, keep, 0)):
            if tree is trees[1] and not wander or tree is trees[2] and not posts:
                continue
            hit = shapely.buffer(g, -.05) if tree is walls else g
            ok[tree.query(hit, predicate="dwithin", distance=far)[0]] = False
        return ok

    rest = own * 23 % 1
    open_ = (rest >= .32) & (rest <= .9)                      # neither shut at night nor with the shutter half way down
    dressed = np.array([(w * 7919) % 100 < 62 for w in wall])  # an awning over all shops of a wall, or over none
    awning = dressed & room(.08, 1.3, wide / 2 - .15, 0, 0)
    step = room(.05, 1.75, wide / 2 - .02, .25)
    paved = room(.05, 3, wide / 2 - .02, 0, 0, False)
    goods = np.isin(slot, SELL) & open_ & (own * 41 % 1 < .7) & room(.05, .8, wide / 2 - .2)
    def alone(out1, shops, reach):
        """Is that strip clear of what lies up to `reach` metres in front of the other `shops`? It is not where two walls meet in an inner corner."""
        area = lambda o0, o1, k: shapely.polygons(np.stack([at[k] + along[k] * (s * (wide[k] / 2 - .15))[:, None] + way[k] * o for s, o in ((1, o0), (1, o1), (-1, o1), (-1, o0))], 1))
        mine, whose = np.arange(len(at)), np.flatnonzero(shops)
        a, c = STRtree(area(.05, reach, whose)).query(area(.3, out1, mine), predicate="intersects")
        ok = np.ones(len(at), bool)
        ok[a[whose[c] != a]] = False
        return ok

    food = np.isin(slot, EAT)
    tables = food & open_ & paved & room(.3, 2.5, wide / 2 - .15) & alone(2.5, ~food, 2.2)
    more = tables & room(.3, 4.6, wide / 2 - .15) & alone(4.6, ~food, 2.2) & alone(4.6, tables, 2.5)
    flags = (awning * AWNING + goods * GOODS + tables * TABLES + more * MORE + step * STEP) * ~old
    # Signs stick out from the pillar at the end of a bay, on the sides of a shophouse that look onto a street
    street = np.zeros(len(at), bool)
    street[trees[0].query(shapely.linestrings(np.stack([at + way, at + way * 14], 1)), predicate="intersects")[0]] = True
    street &= old
    # A few houses stand on the asphalt of the map. One that only touches it is fine: a blind hangs between its pillars
    street[trees[0].query(shapely.points(at - way * .6), predicate="intersects")[0]] = False
    street[walls.query(shapely.points(at + way * .4), predicate="intersects")[0]] = False
    blade = street & (top > 6.9) & (own * 53 % 1 < .5) & room(.05, .95, np.full(len(at), .15), .35, 0, side=wide / 2 - .12)
    blind = street & open_ & (own * 29 % 1 < .3)
    flags = flags + blade * BLADE + blind * BLIND
    use = flags > 0
    # ---- paving around every block with shops, a little wider where tables stand
    one = np.zeros(len(at), bool)
    one[np.unique(np.where(use, ref, -1), return_index=True)[1]] = True
    one &= use & ~old
    flags = flags + one * PAVED
    firm = [solid, np.concatenate([asphalt(), base()[1], parking])]
    trees_ = [STRtree(g) for g in firm]
    pave = {}
    strip = lambda o, k: shapely.polygons(np.stack([at[k] + along[k] * (a * (wide[k] / 2 + e))[:, None] + way[k] * q for a, e, q in ((1, 0, -.1), (1, 0, o), (-1, 0, o), (-1, 0, -.1))], 1))
    for i in np.flatnonzero(one):
        k = np.flatnonzero(ref == ref[i])
        g = shapely.union_all(strip(3., k), grid_size=.01).buffer(1.6, join_style="mitre").buffer(-1.6, join_style="mitre")      # closes the corners
        m = k[more[k]]
        if len(m):
            g = shapely.union(solid_part(g), solid_part(shapely.union_all(strip(4.9, m))), grid_size=.01)
        for tree, d in zip(trees_, (0, .12)):
            near = tree.geometries[tree.query(g, predicate="dwithin", distance=.2)]
            if len(near):
                g = shapely.difference(solid_part(g), solid_part(shapely.union_all(shapely.make_valid(near)).buffer(d, join_style="mitre")), grid_size=.01)
        g = shapely.simplify(g.buffer(-.4, join_style="mitre").buffer(.4, join_style="mitre"), .1)
        t = tuple(np.floor(at[i] / TILE_M).astype(int))
        for q in shapely.get_parts(g):
            if q.geom_type == "Polygon" and q.area > 6:
                pave.setdefault(t, []).append((ref[i], shapely.segmentize(q, 12)))
    print({k: int(v.sum()) for k, v in dict(bays=here, paved=paved, awnings=awning, goods=goods, tables=tables, second_row=more, steps=step, shophouses=old, signs=blade, blinds=blind).items()})

    used, ref = np.unique(ref[use], return_inverse=True)
    ring = [corners[i] for i in used]
    low = np.array([r.mean(0) for r in ring])
    extra = {"blocks.bin": {"n": ("u2", [len(r) for r in ring]), "at": ("f4", low.astype("f4").ravel()),
                            "xy": ("i2", np.rint(np.concatenate([(r - m) * 10 for r, m in zip(ring, low)])).astype(int).ravel()),
                            "deck": ("u1", [block[i][0] for i in used]), "top": ("u2", [round(block[i][1] * 10) for i in used])}}
    blocks, date, listed = known()
    gap = np.array([np.hypot(*(at - scene(lon, lat)[0]).T).min() for _, lat, lon in blocks])
    print(f"{len(blocks)} blocks with shops in HDB's register whose number is unique: {(gap < 60).mean():.0%} have a shop bay within 60 m")
    checks = []
    for name, lat, lon in blocks:
        q = scene(lon, lat)[0]
        if len(checks) < 8 and np.hypot(*(at[use] - q).T).min() < 45 and all(np.hypot(*(q - c[1])) > 2500 for c in checks):
            checks.append((dict(name=name, lat=round(lat, 5), lon=round(lon, 5), within=50, url=f"https://data.gov.sg/datasets/{OUTLINES}/view"), q))
    new = {u: i for i, u in enumerate(used)}
    for t, polys in pave.items():
        rings = [[p.exterior, *p.interiors] for _, p in polys]
        extra[f"pave_{t[0]}_{t[1]}.bin"] = {
            "ref": ("u2", [new[r] for r, _ in polys]), "rings": ("u1", [len(r) for r in rings]), "n": ("u2", [len(q.coords) - 1 for r in rings for q in r]),
            "xy": ("i2", np.rint(np.concatenate([np.asarray(q.coords)[:-1] - np.float32(low[new[f]]) for (f, _), r in zip(polys, rings) for q in r]) * 20).astype(int).ravel())}
    print(sum(map(len, pave.values())), "pieces of paving")
    publish("shopfronts", "Shopfronts", at[use], heading=np.arctan2(way[use, 0], way[use, 1]) % (2 * np.pi), kind=flags[use],
            items={"p_slot": ("u1", slot[use]), "p_own": ("u1", np.floor(own[use] * 101).astype(int)), "p_wide": ("u1", np.rint(wide[use] * 20).astype(int)),
                   "p_wall": ("u1", wall[use] * 31 % 256), "p_ref": ("u2", ref)}, extra=extra,
            sources=[open_data("HDB Property Information", "Housing & Development Board", REGISTER, listed),
                     open_data("HDB Existing Building", "Housing & Development Board", OUTLINES, date), OSM],
            measured="which HDB blocks have shops on the ground floor, and their outlines",
            estimated="everything else: which shops have an awning, goods or tables outside, and what they sell", checks=[c for c, _ in checks])


if __name__ == "__main__":
    main()
