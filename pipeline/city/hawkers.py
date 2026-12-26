"""Hawker centres and wet markets that stand on their own. Usage: python pipeline/city/hawkers.py

NEA's register gives the place, the name and the number of stalls. The outline is the building on the base map, which this
part replaces with an open hall. Which stall stands where inside is not on record: stalls, tables and columns are laid out
here by rule, as many stalls as are registered if they fit.
"""
import csv
import json
import re

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import Point, Polygon, box

from common import data_gov, open_data, publish, scene
from config import OUT, TILE_M
from container import unpack
from mapped import OSM, layer, title
from obstacles import discs
from placement import asphalt, base, footpaths, lots
from space import Space, polygons

REGISTER, COUNTS = "d_4a086da0a5553be1d89383cd90d07ecd", "d_68a42f09f350881996d83f9cd73ab02f"
STALLS = "d_227473e811b09731e64725f140b77697"          # has stall numbers such as 02-71, read by hand for FLOORS and UPPER
STANDALONE = ("Existing", "Interim")
AREA, TOP = (380, 6500), 9.2           # square metres and metres of a building that can be one open hall
LOW = {"Maxwell Food Centre (Kim Hua Market)": 7.5}      # one floor under a tall roof, whatever the height on the map says
# What is on each floor from the ground up, where published descriptions or stall numbers (#01, #02) tell. See docs/city/hawkers.md
FLOORS = {"Tiong Bahru": ("market", "food"), "Geylang Serai": ("market", "food"), "Hougang Ave 1 Blk 105": ("market", "food", "cars", "cars"),
          "Taman Jurong": ("market", "food", "food", "cars", "cars"),
          "Amoy Street": ("food", "food"), "Berseh": ("food", "food"), "Golden Mile": ("food", "shops"), "Tekka": ("both", "shops"),
          "Holland Drive Blk 44": ("market", "food"), "Mei Chin Road": ("market", "food"), "Tanjong Pagar Plaza": ("market", "food"),
          "Toa Payoh Lorong 1 Blk 127": ("market", "food"), "Circuit Road Blk 80": ("market", "food"), "Dunman": ("food", "food"),
          "Pasir Ris Central": ("food", "food"), "Yishun Park": ("food", "cars", "cars"), "Ci Yuan": ("food", "shops"), "Bukit Panjang": ("food", "shops"),
          "Margaret Drive": ("food", "food"), "Senja": ("food", "food"), "Holland Village": ("both", "shops")}
# Centres on an upper floor of a building that stays as it is: floors below them, and the height of the first and of every other floor in facades.ts
UPPER = {"Smith Street Blk 335": (1, 3.6, 3.4), "Shunfu Road": (1, 3.6, 3.4), "Bukit Merah Central Blk 163": (1, 3.6, 3.4), "Upper Cross Street Blk 531A": (1, 3.6, 3.4), "Fernvale": (2, 3.5, 3.5),
         "Anchorvale Village": (1, 3.6, 3.4), "Kampung Admiralty": (1, 3.6, 3.4), "Market Street": (1, 5.5, 3.9), "Market Street Hawker": (2, 5.5, 3.9),
         "One Punggol": (1, 3.5, 3.5), "Punggol Coast": (1, 4.4, 3.6), "Buangkok": (1, 5.4, 5.)}
PART = ("Anchorvale Village", "Kampung Admiralty", "Market Street", "One Punggol", "Punggol Coast", "Buangkok")      # of those, the ones that share their floor with other things
# Centres on the ground floor of a larger building, which opens up along as much of the wall as the stalls need: the style of that part of the building
GROUND = {"Albert Centre": 18, "People's Park": 1, "Jalan Kukoh": 1, "Marsiling Mall": 13, "Tampines Hub": 16, "Bukit Canberra": 16, "Woodleigh Village": 18}
CLEAR = 3.55                           # metres from their floor to the top of the beam
MOST = 6                               # tables for each cooked food stall, which is 24 seats
REACH = 1.1                            # metres that their open corridor stands out from the wall
STAIRS = 3.4                           # metres that steps up to a ground floor may take
BELOW = {"Golden Mile": .5}            # share of the stalls in the basement
TALL = {"Amoy Street": 9., "Taman Jurong": 17.5, "Pasir Ris Central": 10.}      # where the height on the map does not suit the floors
HUTS = {"East Coast Lagoon": (75, 5.4)}      # centres of many small roofs: how far they reach from the registered place, and the height of a roof
STALL, DEEP, BACK = 2.7, 2.6, 5.2      # a cooked food stall is 2.7 m wide and 2.6 m deep, and two stand back to back
SLAB, SPAN = 2.3, 6.4                  # a market stall, and the distance from one double row to the next
SEAT, QUEUE = 2.55, 1.05               # from table to table, and the room kept free in front of a stall
UNIT = .025
COOKED, FRESH, TABLE, POST, TRAYS, YARD = range(6)
OPEN_AIR = ("Newton",)                 # centres that also seat people in the open, between their wings


def buildings():
    """Outlines the app draws: (polygons, building number, top, base, tile)."""
    index = json.loads((OUT / "index.json").read_text())["tiles"]
    G, A = [], []
    for i, t in enumerate(index):
        _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
        G.append(polygons(s["b_xy"].reshape(-1, 2) / 10, s["b_n"], s["b_rings"], (np.array(t[:2]) + .5) * TILE_M))
        A.append(np.column_stack([np.full(len(G[-1]), i), s["b_id"].astype(int), s["b_top"], s["b_base"], s["b_style"], s["b_ground"]]))
    return np.concatenate(G), np.concatenate(A)


def label(p, kind):
    """The name on the fascia."""
    name = p["NAME"]
    inner = re.search(r"\(([^()]*)\)", name)
    if inner and re.match(r".*\bBlk", name) :
        name = inner[1].split("/")[0]
    elif "Blk" in name:
        street, blk = re.match(r"(.*?) Blk ([\w/ ]+)$", name.replace(" and ", "/")).groups() if re.match(r"(.*?) Blk ([\w/ ]+)$", name.replace(" and ", "/")) else (name, "")
        name = f"Blk {blk.strip()} {street}"
    name = re.sub(r"\s*\(.*", "", re.sub(r"^(Hawker Centre) @ (.*)", r"\2 \1", name))
    if not re.search(r"market|food|hawker|centre|makan|court|square|village", name, re.I):
        name += {"HC": " Food Centre", "MK": " Market"}.get(kind, " Market & Food Centre")
    return re.sub(r"\s+", " ", re.sub(r"\band\b", "&", name)).upper().strip()


def register():
    """Centres that are open, with cooked and market stalls."""
    path, date = data_gov(REGISTER, "hawker_centres.geojson")
    table, older = data_gov(COUNTS, "hawker_list.csv")
    rows = list(csv.DictReader(table.open()))
    code = {m: r for r in rows for m in re.findall(r"\d{6}", r["location_of_centre"])}
    out = []
    for f in json.loads(path.read_text())["features"]:
        p = f["properties"]
        if not p["STATUS"].startswith(STANDALONE):
            continue
        r = code.get(p["ADDRESSPOSTALCODE"], {})
        cooked = int(p["NUMBER_OF_COOKED_FOOD_STALLS"] or r.get("no_of_cooked_food_stalls") or 0)
        fresh = int(r.get("no_of_mkt_produce_stalls") or 0)
        kind = r.get("type_of_centre") or ("MHC" if "Market" in p["NAME"] else "HC")
        out.append(dict(name=p["NAME"], sign=label(p, kind), at=scene(*f["geometry"]["coordinates"][:2])[0], cooked=cooked, fresh=fresh))
    return out, date, older


def halls():
    """Each hall with its outline, and the share of the centre's stalls that goes into it."""
    centres, date, older = register()
    G, A = buildings()
    tree = shapely.STRtree(G)
    single = lambda i: (A[:, :2] == A[i, :2]).all(1).sum() == 1
    for c in centres:
        c["key"] = next((k for k in FLOORS if k in c["name"]), None)
        c["floors"] = FLOORS.get(c["key"])
    fits = lambda i, c: A[i, 3] == 0 and AREA[0] < G[i].area < (AREA[1] if not c["floors"] else 9000) and G[i].geom_type == "Polygon" and (A[i, 2] / 10 <= TOP or c["name"] in LOW or c["floors"]) and single(i)
    used, out, lost = {}, [], []
    for c in centres:
        at = Point(c["at"])
        reach = next((v[0] for k, v in HUTS.items() if k in c["name"]), 0)
        if reach:                                         # the largest first. What the map draws inside another roof, and boxes of less than 30 square metres, go with the nearest
            huts = [i for i in tree.query(at.buffer(reach), predicate="intersects") if single(i) and A[i, 3] == 0 and A[i, 4] and G[i].area < 1500]
            c["parts"] = []
            for i in sorted(huts, key=lambda i: -G[i].area):
                if G[i].area > 30 and not any(G[i].intersection(G[k]).area > 1 for k in c["parts"]):
                    c["parts"].append(i)
                    used[i] = c
            c["inside"] = [(i, min(c["parts"], key=lambda k: G[i].distance(G[k]))) for i in huts if i not in used]
            continue
        near = [i for i in tree.query(at.buffer(6), predicate="intersects") if fits(i, c)]
        i = min(near, key=lambda i: (G[i].distance(at), -G[i].area), default=None)
        if i is None or i in used:
            lost.append(c["name"])
            continue
        used[i] = c
        c["parts"] = [i]
    # Centres with two block numbers have two halls
    for c in centres:
        if "parts" in c and not c["floors"] and re.search(r"\d[A-Z]?/\d*[A-Z]?|2 and 3", c["name"]):
            first = G[c["parts"][0]]
            for i in tree.query(first.buffer(45), predicate="intersects"):
                if i not in used and A[i, 5] == 2 and fits(i, c):
                    used[i] = c
                    c["parts"].append(i)
    for c in centres:
        cooks = lambda i, c=c: "inside" not in c or G[i].area > 400      # the small roofs of such a centre are for the tables
        area = sum(G[i].area for i in c.get("parts", []) if cooks(i))
        for i in c.get("parts", []):
            g, share = G[i], G[i].area / area * cooks(i)
            top = LOW.get(c["name"], TALL.get(c["key"], next((v[1] for k, v in HUTS.items() if k in c["name"]), A[i, 2] / 10)))
            h = dict(name=c["name"], sign=c["sign"], shape=g, top=top, inside=[G[k] for k, by in c.get("inside", []) if by == i], storeys=2 if top > 7.6 else 1, open=0, dine=0, cooked=round(c["cooked"] * share), fresh=round(c["fresh"] * share))
            if c["floors"]:                               # only the stalls of the ground floor are laid out one by one
                food = [f in ("food", "both") for f in c["floors"]]
                h.update(storeys=max(len(food), 3 if top > 10 and c["floors"][1] == "shops" else 2), open=sum(f != "shops" for f in c["floors"][1:]), dine=sum(food[1:]),
                         cooked=round(h["cooked"] * (1 - BELOW.get(c["key"], 0)) / sum(food)) if food[0] else 0, fresh=h["fresh"] if c["floors"][0] in ("market", "both") else 0)
            out.append(h)
    print(f"{len(centres)} open centres, {len(out)} halls; inside larger buildings or without an outline: {', '.join(lost)}")
    return out, date, older


def turn(g, angle, at):
    return affinity.rotate(affinity.translate(g, -at[0], -at[1]), -angle, origin=(0, 0), use_radians=True)


def outside(shape, blocked):
    """Places for tables in the open between the wings of a hall, clear of everything in `blocked`."""
    yard = shape.convex_hull.difference(shape.buffer(1.9)).buffer(-3).buffer(3)
    yard = max(getattr(yard, "geoms", [yard]), key=lambda g: g.area)
    r = np.array(yard.minimum_rotated_rectangle.exterior.coords)
    a, b = r[1] - r[0], r[3] - r[0]
    n, m = (int(np.hypot(*v) // 3.7) for v in (a, b))
    at = np.array([r[0] + a * (i + .5) / n + b * (j + .5) / m for i in range(n) for j in range(m) if i % 5 != 2])     # every fifth row stays free to walk
    p = shapely.points(at)
    free = shapely.contains(yard, shapely.buffer(p, 1.3))
    free[shapely.STRtree(blocked).query(p, predicate="dwithin", distance=1.35)[0]] = False
    return at[free]


def lay(h, road):
    """Fills one hall. Everything is worked out along its own axes, u along the length and v across."""
    shape = shapely.geometry.polygon.orient(shapely.simplify(h["shape"], .2))
    r = np.array(shape.minimum_rotated_rectangle.exterior.coords)[:4]
    e = max((r[1] - r[0], r[2] - r[1]), key=lambda v: np.hypot(*v))
    angle, mid = np.arctan2(e[1], e[0]), np.array(shape.centroid.coords[0])
    if turn(road, angle, mid).centroid.x < 0:             # the cooked food end is the one nearer the road
        angle += np.pi
    local = turn(shape, angle, mid)
    inner = local.buffer(-1.5, join_style="mitre")
    u0, v0, u1, v1 = local.bounds
    items = []                                            # kind, u, v, direction of its front along v or u in quarter turns
    ok = lambda b, room=inner: room.contains(b)

    # ---- columns: along the edge, and in rows down the hall
    posts = []
    edge = local.buffer(-.45, join_style="mitre")
    edge = max(edge.geoms, key=lambda g: g.area) if edge.geom_type == "MultiPolygon" else edge
    ring = np.array(edge.exterior.coords)
    for a, b in zip(ring[:-1], ring[1:]):
        n = max(1, round(np.hypot(*(b - a)) / 6.4))
        posts += [a + (b - a) * k / n for k in range(n)]
    posts = [p for i, p in enumerate(posts) if all(np.hypot(*(p - q)) > 1.6 for q in posts[:i])]

    # ---- where the market ends and the cooked food begins, by what each needs
    need = np.array([h["cooked"] * 29., h["fresh"] * 15.])
    share = need[0] / max(need.sum(), 1)
    cut = u0
    if h["fresh"]:
        cut = u1
        if h["cooked"]:
            steps = np.linspace(u0, u1, 160)
            cut = min(steps, key=lambda u: abs(local.intersection(box(u, v0, u1, v1)).area - share * local.area))
    food, wet = inner.intersection(box(cut + (.6 if h["fresh"] else 0), v0, u1, v1)), inner.intersection(box(u0, v0, cut - .6, v1))

    # ---- cooked food: islands of stalls back to back, tables between them
    def islands(k):
        """k islands: their middle lines, and the stalls on both sides, nearest to the middle of the hall first."""
        a0, b0, a1, b1 = food.bounds
        gap = (b1 - b0 - k * BACK) / (k + 1)
        rows, stalls = [b0 + gap * (i + 1) + BACK * (i + .5) for i in range(k)], []
        n = int((a1 - a0 - 5) // STALL)
        aisles = [i for i in range(n) if i % 9 == 8]
        first = (a0 + a1 - n * STALL) / 2 + STALL / 2
        for v in rows:
            for i in range(n):
                u = first + i * STALL
                if i in aisles:
                    continue
                pair = [(u, v + s * DEEP / 2, s) for s in (1, -1) if ok(box(u - STALL / 2, min(v, v + s * DEEP), u + STALL / 2, max(v, v + s * DEEP)), food)]
                stalls += pair
        return rows, gap, sorted(stalls, key=lambda s: abs(s[0] - (a0 + a1) / 2))

    seats, taken, rows = food, [], []
    if h["cooked"] and not food.is_empty and food.area > 60:
        a0, b0, a1, b1 = food.bounds
        most = max(1, int((b1 - b0 - 3.4) // (BACK + 3.4)))
        tries = [islands(k) for k in range(1, most + 1)]
        rows, gap, stalls = next((t for t in tries if len(t[2]) >= h["cooked"]), max(tries, key=lambda t: len(t[2])))
        for u, v, s in stalls[:h["cooked"]]:
            items.append((COOKED, u, v, 1 if s > 0 else 3))
            taken.append(box(u - STALL / 2, v - DEEP / 2 - (QUEUE if s < 0 else 0), u + STALL / 2, v + DEEP / 2 + (QUEUE if s > 0 else 0)))
        mine = [i for i in items if i[0] == COOKED]
        for v in rows:                                     # a place to return trays, at the end of each island
            us = [i[1] for i in mine if abs(i[2] - v) < DEEP]
            for s, end in ((1, max(us, default=None)), (-1, min(us, default=None))):
                if end is not None:
                    t = box(end + s * (STALL / 2 + .1) - .35, v - 1, end + s * (STALL / 2 + .1) + .35, v + 1)
                    if ok(t, food) :
                        items.append((TRAYS, end + s * (STALL / 2 + .4), v, 0 if s > 0 else 2))
                        taken.append(t.buffer(.9))
        blocked = shapely.union_all(taken) if taken else Polygon()
        # Columns between the islands, where the hall is wide
        mids = [b0 + gap / 2 + i * (gap + BACK) for i in range(len(rows) + 1)]
        inside = [np.array([u, v]) for v in mids if gap > 6 for u in np.arange(a0 + 5, a1 - 2, 8.)]
        inside = [p for p in inside if ok(Point(p).buffer(.4), food) and not blocked.intersects(Point(p).buffer(.4))]
        posts += inside
        stand = shapely.STRtree([Point(p) for p in posts])
        for v in mids:
            n = max(1, int((gap - 3.2) // SEAT) + 1) if gap > 3 else 0
            for j in range(n):
                w = v + (j - (n - 1) / 2) * SEAT
                for u in np.arange(a0 + 1.2, a1 - 1.1, SEAT):
                    t = Point(u, w)
                    if ok(t.buffer(1.05), food) and not blocked.intersects(t.buffer(1.05)) and stand.query(t, predicate="dwithin", distance=1.25).size == 0:
                        items.append((TABLE, u, w, 0))

        # A hall with much room and few stalls: the seats are near the stalls
        laid, stalls = [i for i in items if i[0] == TABLE], shapely.MultiPoint([i[1:3] for i in mine])
        items = [i for i in items if i[0] != TABLE] + sorted(laid, key=lambda i: stalls.distance(Point(i[1:3])))[:MOST * len(mine)]

    if not h["cooked"] and not h["fresh"]:                 # a roof with nothing but tables
        n, m = (max(1, int((b - a - 2.4) // SEAT) + 1) for a, b in ((u0, u1), (v0, v1)))
        for u, v in ((SEAT * (i - (n - 1) / 2) + (u0 + u1) / 2, SEAT * (j - (m - 1) / 2) + (v0 + v1) / 2) for i in range(n) for j in range(m)):
            t = Point(u, v)
            if local.contains(t.buffer(1.05)) and all(np.hypot(u - p[0], v - p[1]) > 1.25 for p in posts):
                items.append((TABLE, u, v, 0))

    # ---- market: double rows of tiled slabs
    if h["fresh"] and not wet.is_empty and wet.area > 60:
        found = []
        a0, b0, a1, b1 = wet.bounds
        for turned in (False, True):                       # rows along the hall or across it, whichever holds more
            p0, q0, p1, q1 = (b0, a0, b1, a1) if turned else (a0, b0, a1, b1)
            got = []
            for k in range(1, max(1, int((q1 - q0 + 1.2) // SPAN)) + 1):      # as few rows as hold them all, spread evenly
                got, gap = [], (q1 - q0) / k
                n = int((p1 - p0) // (SLAB + .25))
                for i in range(k):
                    q = q0 + gap * (i + .5)
                    for j in range(n):
                        if j % 10 == 9:
                            continue
                        p = (p0 + p1) / 2 + (j - (n - 1) / 2) * (SLAB + .25)
                        for s in (1, -1):
                            g = box(p - SLAB / 2, min(q, q + s * 2.3), p + SLAB / 2, max(q, q + s * 2.3))
                            if turned:
                                g = shapely.transform(g, lambda c: c[:, ::-1])
                            if ok(g, wet):
                                got.append((FRESH, *((q + s * 1.65, p) if turned else (p, q + s * 1.65)), (0 if s > 0 else 2) if turned else (1 if s > 0 else 3)))
                if len(got) >= h["fresh"]:
                    break
            found.append(got)
        best = max(found, key=lambda g: min(len(g), h["fresh"]))
        # Too much room leaves gaps to walk through all over the market, not one bare end. Stalls that stand back to back stay together
        for spare in (2, 1):
            left = len(best) - h["fresh"]
            if left >= spare:
                n = len(best) // 2
                drop = {2 * int(i) + k for i in np.linspace(0, n - 1, left // 2 + 2)[1:-1].round() for k in (0, 1)} if spare == 2 else {len(best) - 1 - k for k in range(left)}
                best = [b for i, b in enumerate(best) if i not in drop]
        items += best
    items += [(POST, *p, 0) for p in posts]
    count = {k: sum(i[0] == k for i in items) for k in range(5)}

    # ---- a raised strip of roof that lets the heat out, over the widest part
    ridge = [0, 0, 0, 0]
    room = local.buffer(-2.2, join_style="mitre")
    for half in (.42, .34, .26, .18):
        L = (u1 - u0) * half
        spots = [(u, v) for v in np.linspace(v0, v1, 9)[1:-1] for u in np.linspace(u0 + L, u1 - L, 5) if room.contains(box(u - L, v - 2.6, u + L, v + 2.6))]
        if spots and L > 5:
            u, v = min(spots, key=lambda s: abs(s[1] - (v0 + v1) / 2) * 3 + abs(s[0]))
            ridge = [u, v, L, 2.6]
            break

    # ---- floor, ceiling and roof in squares of 6 m, so that one picture of tiles can cover them
    tri, cell = [], []
    for x in np.arange(np.floor(u0 / 6) * 6, u1, 6):
        for y in np.arange(np.floor(v0 / 6) * 6, v1, 6):
            c = local.intersection(box(x, y, x + 6, y + 6))
            for g in getattr(c, "geoms", [c]):
                if g.geom_type == "Polygon" and g.area > .05:
                    for t in shapely.constrained_delaunay_triangles(g).geoms:
                        if t.area > .01:
                            tri.append(np.array(t.exterior.coords)[:3])

    # ---- the name, on the long sides: first the one nearest a road
    ring = np.array(local.exterior.coords)
    sides = []
    away = turn(road, angle, mid)
    for a, b in zip(ring[:-1], ring[1:]):
        d = b - a
        l = np.hypot(*d)
        if l > 9:
            sides.append((away.distance(Point((a + b) / 2)) - .5 * l, (a + b) / 2, np.arctan2(d[1], d[0]) - np.pi / 2, l))
    sides.sort(key=lambda s: s[0])
    if len(sides) > 1:
        other = max(sides[1:], key=lambda s: s[3] * (1 - np.cos(s[2] - sides[0][2])))
        sides = [sides[0], other]
    to = lambda g: np.asarray(g, float).reshape(-1, 2)
    pack = lambda p: np.rint(to(p) / UNIT).astype(int).ravel()
    yards = [np.array(q.coords)[:-1] for q in local.interiors if Polygon(q).area > 30]
    if len(h["yard"]):
        c, s = np.cos(-angle), np.sin(-angle)
        items += [(YARD, u, v, 0) for u, v in (h["yard"] - mid) @ np.array([[c, s], [-s, c]])]
    items.sort(key=lambda i: i[0])
    file = {"ring": ("i2", pack(ring[:-1])), "tri": ("i2", pack(np.concatenate(tri))),
            "at": ("i2", pack([i[1:3] for i in items])), "kind": ("u1", np.array([i[0] for i in items])), "dir": ("u1", np.array([i[3] for i in items])),
            "ridge": ("i2", np.rint(np.array(ridge) / UNIT).astype(int)), "wet": ("i2", np.array([np.clip(round(cut / UNIT), -32000, 32000) if h["fresh"] else -32000])),
            "s_xy": ("i2", pack([s[1] for s in sides])), "s_dir": ("i2", np.rint(np.array([np.remainder(s[2] + np.pi, 2 * np.pi) - np.pi for s in sides]) * 1e4).astype(int)),
            "s_len": ("u2", np.array([min(s[3], 1500) * 40 for s in sides]).astype(int)), "sign": ("u1", np.frombuffer(h["sign"].encode("ascii", "ignore"), "u1"))}
    return file, mid, angle, count, [pack(q) for q in yards]


def uppers():
    """The open corridor in front of the stalls of each centre on an upper floor, wall by wall, where nothing else stands."""
    centres, _, _ = register()
    G, A = buildings()
    tree, road, solid = shapely.STRtree(G), shapely.STRtree(asphalt()), base()[0]
    out = {k: [] for k in ("n", "mid", "corner", "deck", "top", "walls", "low", "high", "wall", "caps", "name_n", "name", "stairs", "stair", "stair_dir")}
    from names import ground                               # both read what this file writes, so not at the top
    from shopfronts import play
    height, taken = ground(), shapely.STRtree(np.concatenate([lots(), play()]))
    way_by, posts = shapely.STRtree(footpaths()[0]), shapely.STRtree(shapely.buffer(shapely.points(discs()[0]), discs()[1], quad_segs=2))
    for key, (below, first, rest) in {**UPPER, **{k: (0, 0, 4.95 if v == 13 else CLEAR) for k, v in GROUND.items()}}.items():
        c = next(c for c in centres if key in c["name"])
        near = tree.query(Point(c["at"]).buffer(12 if below else 20), predicate="intersects")
        near = near[(A[near, 3] == 0) & (A[near, 4] == GROUND.get(key, A[near, 4]))]
        i = max(near, key=lambda i: G[i].area)
        parts = [k for k in tree.query(G[i].buffer(200)) if (A[k, :2] == A[i, :2]).all()]
        mid, z0 = np.array(G[i].centroid.coords[0]), first + rest * (below - 1) if below else 0
        other = shapely.STRtree(solid["geom"][(solid["top"] > z0) & (solid["base"] < z0 + rest) & ~shapely.equals(solid["geom"], G[i])])
        ring = np.array(shapely.segmentize(shapely.geometry.polygon.orient(shapely.simplify(G[i], .08)), 6).exterior.coords)[:-1]
        n, step = len(ring), np.roll(ring, -1, 0) - ring
        size = np.hypot(*step.T)
        way = np.column_stack([step[:, 1], -step[:, 0]]) / size[:, None]
        # Nothing over a road, and nothing through a tower or a wing
        strip = shapely.polygons([np.array([ring[j] + way[j] * .15, ring[j] + way[j] * REACH, ring[(j + 1) % n] + way[j] * REACH, ring[(j + 1) % n] + way[j] * .15]) for j in range(n)])
        free = size > .4
        for t, d in ((road, .2), (other, .05)) if below else ((road, .3), (other, .05), (way_by, .3), (posts, .1), (taken, .1)):
            free[t.query(strip, predicate="dwithin", distance=d)[0]] = False
        if not below:                                      # and where the floor is no more than a few steps above the pavement, see levelOf() in upper.ts
            z = height(np.concatenate([shapely.get_coordinates(G[k].exterior)[:-1] for k in parts]))
            deck, top = np.isin(A[parts, 4], (1, 2, 3, 4, 5)).any(), A[parts, 2].max() / 10
            up = max(z.mean(), z.max() + 1.5 - top, z.max() - .3 if deck else min(z.max() - .3, z.mean() + 3)) - height(ring + step / 2 + way * REACH)
            print(f"{c['sign']}: floor {up.min():.1f} to {up.max():.1f} m above the pavement")
            free &= (up > -.15) & (up < 1.8)
        if key in GROUND or any(k in key for k in PART):           # no more wall than the stalls fill, nearest to the registered place
            order = np.argsort(np.where(free, np.hypot(*(ring + step / 2 - c["at"]).T), np.inf))
            free[order[np.cumsum(size[order] * free[order]) > c["cooked"] * STALL * 1.1]] = False
        if not below and not free.all():                  # a front of a stall or two is not worth it
            turn = np.roll(np.arange(n), -int(np.flatnonzero(~free)[0]))
            for run in np.split(turn, np.flatnonzero(np.diff(free[turn])) + 1):
                if size[run].sum() < 9:
                    free[run] = False
        walls, caps = [], []
        for j in np.flatnonzero(free):
            ends = []
            for a, corner in ((j - 1) % n, j), ((j + 1) % n, (j + 1) % n):     # the outer edge meets that of the next wall in the corner
                both = way[j] + way[a]
                turn = both @ way[j]
                ends.append(ring[corner] + (both / turn if free[a] and turn > .35 else way[j]) * REACH)
                caps.append(not (free[a] and turn > .35))
            if walls and free[j - 1] and way[j] @ way[j - 1] > .9999:           # the same wall goes on
                walls[-1][1::2] = ring[(j + 1) % n], ends[1]
                caps[-3:] = [caps[-1]]
            else:
                walls.append([ring[j], ring[(j + 1) % n], *ends])
        steps = []
        for p, q, a, b in walls if not below else ():      # ways up to a ground floor above the pavement, about every 12 m where there is room
            l = np.hypot(*(q - p))
            d = (q - p) / l
            o = np.array([d[1], -d[0]])
            for k in range(max(1, round(l / 12)) if l > 4 else 0):
                at = p + d * l * (k + .5) / max(1, round(l / 12)) + o * REACH
                g = shapely.Polygon([at - d * 1.3 + o * .05, at + d * 1.3 + o * .05, at + d * 1.3 + o * STAIRS, at - d * 1.3 + o * STAIRS])
                if not any(len(t.query(g, predicate="dwithin", distance=.2)) for t in (road, other, way_by, posts, taken)):
                    steps.append((*(at - mid), np.arctan2(*o)))
        steps = np.array(steps).reshape(-1, 3)
        out["stairs"].append(len(steps)); out["stair"].append(np.rint(steps[:, :2] / UNIT)); out["stair_dir"].append(np.rint(steps[:, 2] * 1e4))
        flat = np.concatenate([shapely.get_coordinates(G[k].exterior)[:-1] for k in parts])
        name = c["sign"].encode("ascii", "ignore")
        print(f"{c['sign']}: {size[free].sum():.0f} of {size.sum():.0f} m of wall open on floor {below + 1}")
        out["n"].append(len(flat)); out["mid"] += list(mid); out["corner"].append(np.rint((flat - mid) * 10)); out["deck"].append(np.isin(A[parts, 4], (1, 2, 3, 4, 5)).any())
        out["top"].append(A[parts, 2].max()); out["walls"].append(len(walls)); out["low"].append(round(z0 * 20)); out["high"].append(round((z0 + rest) * 20))
        out["wall"].append(np.rint((np.array(walls) - mid) / UNIT)); out["caps"] += caps; out["name_n"].append(len(name)); out["name"].append(np.frombuffer(name, "u1"))
    flat = lambda k: np.concatenate(out[k]).astype(int).ravel()
    return {"n": ("u2", out["n"]), "mid": ("f4", np.array(out["mid"], "f4")), "corner": ("i2", flat("corner")), "deck": ("u1", np.array(out["deck"]).astype(int)), "top": ("u2", out["top"]),
            "walls": ("u2", out["walls"]), "low": ("u2", out["low"]), "high": ("u2", out["high"]), "wall": ("i2", flat("wall")), "caps": ("u1", np.array(out["caps"]).astype(int)),
            "stairs": ("u1", out["stairs"]), "stair": ("i2", flat("stair")), "stair_dir": ("i2", flat("stair_dir")), "name_n": ("u1", out["name_n"]), "name": ("u1", np.concatenate(out["name"]))}


def fronts():
    """The walls that uppers() opened up on the ground floor, as lines. The shops on those walls are gone."""
    s = unpack((OUT.parent / "city/hawkers/upper.bin").read_bytes())[1]
    of = np.repeat(np.arange(len(s["walls"])), s["walls"])
    at = s["wall"].reshape(-1, 4, 2) * UNIT + s["mid"].reshape(-1, 2)[of][:, None]
    return shapely.linestrings(at[s["low"][of] == 0, :2])


def main():
    found, date, older = halls()
    space = Space(without=False)
    # What tables in the open keep clear of: other buildings, paths, trees and posts
    spot, radius, _ = discs()
    blocked = np.concatenate([[g for g in buildings()[0] if not any(g.equals(h["shape"]) for h in found if any(k in h["name"] for k in OPEN_AIR))], footpaths()[0], shapely.buffer(shapely.points(spot), radius, quad_segs=2)])
    xy, heading, replaces, extra, short, total = [], [], [], {}, [], np.zeros(5, int)
    shell = {k: [] for k in ("n", "xy", "top", "ridge", "mid", "ang", "wet", "cooked", "storeys", "open", "dine", "yards", "yard_n", "yard_xy")}
    for i, h in enumerate(found):
        c = h["shape"].centroid
        t = (int(np.floor(c.x / TILE_M)), int(np.floor(c.y / TILE_M)))
        streets = np.concatenate([space._streets((t[0] + a, t[1] + b)) for a in (-1, 0, 1) for b in (-1, 0, 1)])
        near = streets[shapely.STRtree(streets).query(h["shape"].buffer(60), predicate="intersects")]
        road = shapely.union_all(near).intersection(h["shape"].buffer(60)) if len(near) else Point(c.x + 100, c.y)
        h["yard"] = outside(h["shape"], np.concatenate([near, blocked])) if any(k in h["name"] for k in OPEN_AIR) else []
        if len(h["yard"]):
            print(h["sign"], len(h["yard"]), "tables in the open")
        file, mid, angle, count, yards = lay(h, road)
        extra[f"hall{i}.bin"] = file
        xy.append(mid)
        heading.append((np.pi / 2 - angle) % (2 * np.pi))
        replaces += [g.representative_point().coords[0] for g in (h["shape"], *h["inside"])]
        total += [count[k] for k in range(5)]
        if count[COOKED] < h["cooked"] or count[FRESH] < h["fresh"]:
            short.append(f"{h['sign']} {count[COOKED]}/{h['cooked']} cooked, {count[FRESH]}/{h['fresh']} market")
        ring = file["ring"][1]
        shell["n"].append(len(ring) // 2); shell["xy"].append(ring); shell["ridge"].append(file["ridge"][1])
        shell["top"].append(round(h["top"] * 10)); shell["mid"].append(mid); shell["ang"].append(angle)
        shell["wet"].append(count[FRESH]); shell["cooked"].append(count[COOKED]); shell["storeys"].append(h["storeys"]); shell["open"].append(h["open"]); shell["dine"].append(h["dine"])
        shell["yards"].append(len(yards)); shell["yard_n"] += [len(q) // 2 for q in yards]; shell["yard_xy"] += yards
    print("stalls that did not fit:", *short, sep="\n  ")
    print(dict(zip(("cooked", "market", "tables", "columns", "tray returns"), total.tolist())))
    extra["halls.bin"] = {"n": ("u2", shell["n"]), "xy": ("i2", np.concatenate(shell["xy"])), "ridge": ("i2", np.concatenate(shell["ridge"])), "top": ("u1", shell["top"]),
                          "mid": ("f4", np.array(shell["mid"], "f4").ravel()), "ang": ("f4", np.array(shell["ang"], "f4")), "wet": ("u2", shell["wet"]), "cooked": ("u2", shell["cooked"]), "storeys": ("u1", shell["storeys"]), "open": ("u1", shell["open"]), "dine": ("u1", shell["dine"]),
                          "yards": ("u1", shell["yards"]), "yard_n": ("u2", shell["yard_n"]), "yard_xy": ("i2", np.concatenate(shell["yard_xy"]))}
    extra["upper.bin"] = uppers()
    # Checked against names in OpenStreetMap, which nobody took from the register
    checks, at = [], np.array(xy)
    from common import _project
    from config import ORIGIN_E, ORIGIN_N
    for b in sorted(layer("building", ["names"]), key=lambda b: title(b)):
        if re.search(r"food cent|hawker cent|market", title(b), re.I) and b["shape"].area > 500:
            p = b["shape"].centroid
            d = np.hypot(*(at - [p.x, p.y]).T)
            k = d.argmin()
            words = lambda s: set(re.findall(r"[a-z]{4,}|\d+", s.lower())) - {"food", "centre", "market", "hawker", "block"}
            if d[k] < 55 and words(title(b)) & words(found[k]["name"]) and all(np.hypot(*(at[k] - q)) > 2500 for _, q in checks):
                lon, lat = _project.transform(p.x + ORIGIN_E, p.y + ORIGIN_N, direction="INVERSE")
                checks.append((dict(name=title(b), lat=round(lat, 5), lon=round(lon, 5), within=60, url=f"https://www.openstreetmap.org/#map=19/{lat:.5f}/{lon:.5f}"), at[k]))
    publish("hawkers", "Hawker centres", xy, heading=heading, items={"p_ref": ("u2", np.arange(len(xy)))}, extra=extra,
            sources=[open_data("Hawker Centres", "National Environment Agency", REGISTER, date),
                     open_data("List of Government Markets Hawker Centres", "National Environment Agency", COUNTS, older),
                     open_data("List of NEA Licensed Eating Establishments", "National Environment Agency", STALLS, data_gov(STALLS, "eating_places.csv")[1]), OSM],
            measured="where each centre is, its name, its outline, and how many cooked food and market stalls it has",
            estimated="where the stalls, tables and columns stand, what each stall sells and its sign, roof shapes and colours. Upper floors are open galleries without single stalls, and some centres inside larger buildings are not opened up yet",
            checks=[c for c, _ in checks][:14], replaces=replaces)


if __name__ == "__main__":
    main()
