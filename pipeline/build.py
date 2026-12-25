"""Turn data/raw into browser assets in public/data. Usage: python pipeline/build.py"""
import collections
import csv
import datetime
import heapq
import json
import math
import re
import shutil

import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq
import pyproj
import rasterio
import shapely
from shapely.ops import substring
from shapely.strtree import STRtree

import heights as H
import styles as S
from config import (CRS_SG, CRS_WGS84, HDB_DATE, ORIGIN_E, ORIGIN_N, OUT, OVERTURE_RELEASE, RAW, ROOT,
                    SATELLITE_BOX, SATELLITE_M, SATELLITE_TRUST, TILE_M)
from container import pack
from roads import ranges

TO_SG = pyproj.Transformer.from_crs(CRS_WGS84, CRS_SG, always_xy=True)
report = collections.OrderedDict()
rng = np.random.default_rng(65)


# ---------------------------------------------------------------- helpers
def project(geoms):
    """lon/lat degrees to scene metres: +x east, +y north, origin at ORIGIN."""
    def f(xy):
        e, n = TO_SG.transform(xy[:, 0], xy[:, 1])
        return np.column_stack([e - ORIGIN_E, n - ORIGIN_N])
    return shapely.transform(geoms, f)


def load(name, cols=None):
    t = pq.read_table(RAW / f"{name}.parquet", columns=cols)
    g = project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    return t.drop(["geometry"]), g


def name_of(n):
    """English name where one exists, else the primary name."""
    if not n:
        return None
    for lang, v in n.get("common") or []:
        if lang == "en":
            return v
    return n.get("primary")


def polygons(g):
    g = shapely.make_valid(g) if not g.is_valid else g
    return [p for p in shapely.get_parts(shapely.get_parts(g))
            if p.geom_type == "Polygon" and p.area > 0.5]


def rings_of(poly, min_hole=4.0):
    """Open rings, outer counter-clockwise, holes clockwise."""
    poly = shapely.geometry.polygon.orient(poly)
    out = [np.asarray(poly.exterior.coords)[:-1, :2]]
    out += [np.asarray(r.coords)[:-1, :2] for r in poly.interiors
            if shapely.Polygon(r).area > min_hole]
    return out


class Shapes:
    """Accumulates polygons or lines for one asset file."""

    def __init__(self, origin, scale):
        self.o, self.s = np.asarray(origin, float), scale
        self.xy, self.counts, self.nrings, self.attrs = [], [], [], collections.defaultdict(list)

    def quant(self, c):
        q = np.rint((c - self.o) * self.s).astype(int)
        keep = np.ones(len(q), bool)
        keep[1:] = (np.diff(q, axis=0) != 0).any(axis=1)
        return q[keep]

    def add(self, rings, **attrs):
        done = []
        for i, r in enumerate(rings):
            q = self.quant(r)
            if len(q) > 1 and (q[0] == q[-1]).all():
                q = q[:-1]
            if len(q) < 3:
                if i == 0:
                    return False
                continue
            if np.abs(q).max() > 32767:
                return False
            done.append(q)
        for q in done:
            self.xy.append(q)
            self.counts.append(len(q))
        self.nrings.append(len(done))
        for k, v in attrs.items():
            self.attrs[k].append(v)
        return True

    def add_line(self, c, **attrs):
        q = self.quant(c)
        if len(q) < 2:
            return
        self.xy.append(np.clip(q, -32767, 32767))
        self.counts.append(len(q))
        for k, v in attrs.items():
            self.attrs[k].append(v)

    def sections(self, p, types, lines=False):
        s = {f"{p}_xy": ("i2", np.concatenate(self.xy).ravel() if self.xy else []),
             f"{p}_n": ("u2", self.counts)}
        if not lines:
            s[f"{p}_rings"] = ("u1", np.minimum(self.nrings, 255))
        for k, t in types.items():
            s[f"{p}_{k}"] = (t, self.attrs[k])
        return s


def tile_of(x, y):
    return math.floor(x / TILE_M), math.floor(y / TILE_M)


def tile_origin(t):
    return (t[0] + 0.5) * TILE_M, (t[1] + 0.5) * TILE_M


# ---------------------------------------------------------------- land
def build_land():
    t, g = load("land", ["subtype", "class", "names", "geometry"])
    d, dg = load("division_area", ["country", "subtype", "class", "names", "geometry"])
    rows = d.to_pylist()
    sg = next(g_ for r, g_ in zip(rows, dg)
              if r["country"] == "SG" and r["subtype"] == "country" and r["class"] == "maritime")
    border = shapely.union_all([g_ for r, g_ in zip(rows, dg)
                                if r["country"] == "SG" and r["subtype"] == "country"])
    is_land = np.array([r["subtype"] == "land" for r in t.to_pylist()])
    everything = shapely.union_all(shapely.make_valid(g[is_land]))
    land = shapely.intersection(everything, border)
    frame = shapely.box(-32700, -24000, 32700, 24000)   # int16 range at 1 m
    other = shapely.difference(shapely.intersection(everything, frame), border)
    areas = [(name_of(r["names"]), g_) for r, g_ in zip(rows, dg)
             if r["country"] == "SG" and r["subtype"] == "county"]
    hoods = [(name_of(r["names"]), g_) for r, g_ in zip(rows, dg)
             if r["country"] == "SG" and r["subtype"] == "neighborhood"]
    report["land_km2"] = round(land.area / 1e6, 1)
    return land, other, areas, hoods, t, g


# ---------------------------------------------------------------- buildings
def nus_records():
    """HDB attributes and footprint per OSM id from the NUS UAL model (2019)."""
    d = json.loads((RAW / "nus_hdb.json").read_text())
    V = np.asarray(d["vertices"], float)
    out = {}
    for k, o in d["CityObjects"].items():
        a = o["attributes"]
        if not a.get("hdb_blk_no"):
            continue
        ring = max((f[0] for f in o["geometry"][0]["boundaries"][0]), key=len)
        out[k.replace("way/", "w").replace("relation/", "r")] = {
            "block": a["hdb_blk_no"], "street": title(a["hdb_street"]),
            "levels": int(a["hdb_max_floor_lvl"] or 0), "year": int(a["hdb_year_completed"] or 0),
            "units": int(a["hdb_total_dwelling_units"] or 0),
            "home": a["hdb_residential"] == "Y", "carpark": a["hdb_multistorey_carpark"] == "Y",
            "postcode": a.get("osm_addr:postcode") or "",
            "geom": shapely.Polygon(V[ring][:, :2] - [ORIGIN_E, ORIGIN_N]).buffer(0),
        }
    return out


SHORT = {"Ave": "Avenue", "Rd": "Road", "St": "Street", "Dr": "Drive", "Cres": "Crescent",
         "Cl": "Close", "Nth": "North", "Sth": "South", "Ctrl": "Central", "Pl": "Place",
         "Ter": "Terrace", "Bt": "Bukit", "Jln": "Jalan", "Lor": "Lorong", "Upp": "Upper",
         "Tg": "Tanjong", "Kg": "Kampong", "Pk": "Park", "Gdns": "Gardens", "Gdn": "Garden", "Sq": "Square", "Ind": "Industrial", "Hts": "Heights",
         "Ctr": "Centre", "C'wealth": "Commonwealth", "Macpherson": "MacPherson", "St.": "Saint", "Mkt": "Market"}


def title(s):
    words = [w.capitalize() for w in s.split()]
    out = [SHORT.get(w, w) for w in words]
    if out and words[0] == "St.":
        out[0] = "St."
    return " ".join(out)


def street_codes(footprints, table, votes):
    """Work out which street each HDB street code stands for.

    The footprints carry a code, the property table a name. Blocks known from the 2019 model vote
    first; the rest are matched by comparing the sets of block numbers on each side.
    """
    on_code, on_street = collections.defaultdict(set), collections.defaultdict(set)
    for block, code in footprints:
        on_code[code].add(block)
    for block, street in table:
        on_street[street].add(block)
    out = {}
    for code, c in votes.items():
        street, n = c.most_common(1)[0]
        if n / sum(c.values()) >= 0.6 and len(on_code[code] & on_street[street]) >= 0.5 * len(on_code[code]):
            out[code] = street
    taken = set(out.values())
    ranked = []
    for code in on_code.keys() - out.keys():
        for street in on_street.keys() - taken:
            both = len(on_code[code] & on_street[street])
            if both:
                ranked.append((both / len(on_code[code] | on_street[street]), both, code, street))
    ranked.sort(reverse=True)
    for i, (score, both, code, street) in enumerate(ranked):
        rival = max([r[0] for r in ranked if r[2] == code and r[3] != street and r[3] not in taken], default=0)
        if code not in out and street not in taken and score >= 0.5 and score - rival >= 0.2:
            out[code] = street
            taken.add(street)
    return out


def flat_models():
    """The commonest HDB flat model per block, from every resale since 1990."""
    seen = collections.defaultdict(collections.Counter)
    for f in sorted(RAW.glob("resale_*.csv")):
        for r in csv.DictReader(f.open()):
            seen[r["block"], title(r["street_name"])][r["flat_model"].title()] += 1
    return {k: c.most_common(1)[0][0] for k, c in seen.items()}


def official_blocks():
    """HDB footprints joined to HDB Property Information, both from data.gov.sg."""
    features = json.loads((RAW / "hdb_existing.geojson").read_text())["features"]
    geoms = project(shapely.force_2d(np.array([shapely.geometry.shape(f["geometry"]) for f in features], object)))
    keys = [(f["properties"]["BLK_NO"].strip(), f["properties"]["ST_COD"]) for f in features]
    table = {(r["blk_no"].strip(), title(r["street"])): r for r in csv.DictReader((RAW / "hdb_property.csv").open())}
    old = list(nus_records().values())
    models = flat_models()
    votes = collections.defaultdict(collections.Counter)
    q, hit = STRtree(geoms).query(np.array([r["geom"].representative_point() for r in old], object), predicate="within")
    for a, b in zip(q, hit):
        if old[a]["block"] == keys[b][0]:
            votes[keys[b][1]][old[a]["street"]] += 1
    streets = street_codes(keys, table.keys(), votes)
    out = []
    for (block, code), g, f in zip(keys, geoms, features):
        street = streets.get(code)
        r = table.get((block, street)) or {}
        num = lambda k: int(r[k]) if (r.get(k) or "").isdigit() else 0
        code_ = str(f["properties"]["POSTAL_COD"] or "")
        out.append({"block": block, "street": street or "", "levels": num("max_floor_lvl"), "year": num("year_completed"),
                    "units": num("total_dwelling_units"), "home": r.get("residential") == "Y",
                    "carpark": r.get("multistorey_carpark") == "Y", "postcode": code_ if re.fullmatch(r"\d{6}", code_) else "",
                    "model": models.get((block, street), ""),
                    "ground": S.MARKET if r.get("market_hawker") == "Y" else S.SHOPS if r.get("commercial") == "Y" else S.VOID_DECK,
                    "pavilion": r.get("precinct_pavilion") == "Y" and num("max_floor_lvl") == 1,
                    "mix": S.flat_mix(r), "known": bool(r), "geom": g if g.is_valid else shapely.buffer(g, 0)})
    report["hdb_footprints"] = len(out)
    report["hdb_with_record"] = sum(r["known"] for r in out)
    report["hdb_table_rows"] = len(table)
    report["hdb_street_codes"] = f"{len(streets)}/{len({k[1] for k in keys})}"
    return out


LOOKS = ("facade_color", "facade_material", "roof_shape", "roof_color", "roof_material")


def neighbour_levels(xy, cats, known, need):
    """Median storeys of up to 8 same-category buildings within 250 m."""
    out = {}
    for c in np.unique(cats[need]):
        src = np.flatnonzero((cats == c) & (known > 0))
        dst = np.flatnonzero(need & (cats == c))
        if len(src) < 3:
            continue
        tree = STRtree(shapely.points(xy[src]))
        q, hit = tree.query(shapely.points(xy[dst]), predicate="dwithin", distance=250)
        order = np.argsort(q, kind="stable")
        q, hit = q[order], hit[order]
        for grp in np.split(np.arange(len(q)), np.flatnonzero(np.diff(q)) + 1):
            if len(grp) < 3:
                continue
            i = dst[q[grp[0]]]
            s = src[hit[grp]]
            near = s[np.argsort(((xy[s] - xy[i]) ** 2).sum(1))[:8]]
            out[i] = float(np.median(known[near]))
    return out


def hdb_category(h, area, levels):
    """Blocks with no table row are recent flats when tall, and service buildings otherwise."""
    if h["home"]:
        return H.HDB_HOME
    if h["carpark"]:
        return H.HDB_CARPARK
    if not h["known"] and area > 250 and (levels or 0) > 6:
        return H.HDB_HOME
    return H.HDB_OTHER


def planning_layers():
    """URA Master Plan 2025 layers that say what a building is: (properties, geometry) per layer."""
    out = {}
    for k in ("landuse", "landed", "conserved", "monuments"):
        f = json.loads((RAW / f"ura_{k}.geojson").read_text())["features"]
        g = project(shapely.force_2d(shapely.from_geojson([json.dumps(x["geometry"]) for x in f])))
        out[k] = [x["properties"] for x in f], np.where(shapely.is_valid(g), g, shapely.buffer(g, 0))
    return out


def inside_of(layer, points):
    """Index of a polygon that holds each point, or -1."""
    out = np.full(len(points), -1)
    q, hit = STRtree(layer[1]).query(points, predicate="within")
    out[q] = hit
    return out


def satellite_heights(geoms):
    """Median satellite height inside each outline, or 0 where the satellite does not see a building."""
    with rasterio.open(RAW / "satellite_heights.tif") as s:
        high, seen = s.read()
    m, (x0, _, _, y1) = SATELLITE_M, SATELLITE_BOX
    out = np.zeros(len(geoms))
    for i, g in enumerate(geoms):
        a, b, c, d = shapely.bounds(g)
        j0, j1, i0, i1 = int((a - x0) // m), int((c - x0) // m) + 1, int((y1 - d) // m), int((y1 - b) // m) + 1
        if j0 < 0 or i0 < 0 or j1 > high.shape[1] or i1 > high.shape[0]:
            continue
        x, y = np.meshgrid(x0 + m * (np.arange(j0, j1) + .5), y1 - m * (np.arange(i0, i1) + .5))
        k = shapely.contains_xy(g, x, y)
        if k.sum() >= 2 and seen[i0:i1, j0:j1][k].mean() / 200 > SATELLITE_TRUST:
            out[i] = np.median(high[i0:i1, j0:j1][k]) / 2
    return out


def below_ground(rows, geoms, others):
    """Which outlines are basements. OSM gives them a level below zero, but also gives one to stations, shops and blocks that
    plainly stand in the open. So a level counts only under another building, or where the satellite sees none."""
    flagged = np.array([(r["level"] or 0) < 0 for r in rows])
    out = np.array([bool(r["is_underground"]) for r in rows])
    above = np.concatenate([geoms[~flagged], others])
    tree, at = STRtree(above), np.flatnonzero(flagged)
    seen = satellite_heights(geoms[at])
    for i, h in zip(at, seen):
        cover = shapely.union_all(shapely.intersection(above[tree.query(geoms[i], predicate="intersects")], geoms[i])).area
        out[i] |= cover > .5 * geoms[i].area or (h < H.MIN_HEIGHT_M and (rows[i]["num_floors"] or 0) < 2)
    return out


def build_buildings(land, landuse):
    t, g = load("building", ["id", "names", "sources", "height", "num_floors", "class", "subtype", "facade_color",
                             "facade_material", "roof_shape", "roof_height", "roof_color", "roof_material",
                             "is_underground", "level", "has_parts", "geometry"])
    prepared = land.buffer(60)
    shapely.prepare(prepared)
    cen = shapely.centroid(g)
    inside = shapely.contains(prepared, cen)
    report["buildings_in_window"] = len(g)
    report["buildings_outside_singapore"] = int((~inside).sum())
    t, g, cen = t.filter(inside), g[inside], cen[inside]
    bad = ~shapely.is_valid(g)
    report["buildings_invalid_repaired"] = int(bad.sum())
    g[bad] = shapely.buffer(g[bad], 0)
    rows = t.to_pylist()
    area = shapely.area(g)
    osm = np.array([r["sources"][0]["dataset"] == "OpenStreetMap" for r in rows])
    ref = [(r["sources"][0]["record_id"] or "").split("@")[0] if o else None for r, o in zip(rows, osm)]

    blocks = official_blocks()
    bg = np.array([r["geom"] for r in blocks], object)
    below = below_ground(rows, g, bg)
    keep = (area > 12) & ~below
    report["buildings_tiny_or_underground"] = int((~keep).sum())
    report["buildings_below_ground"] = int(below.sum())
    # Machine-detected outlines that repeat an OSM building
    tree = STRtree(g[osm])
    q, hit = tree.query(g[~osm], predicate="intersects")
    a = np.flatnonzero(~osm)
    share = shapely.area(shapely.intersection(g[a[q]], g[np.flatnonzero(osm)[hit]])) / np.maximum(area[a[q]], 1)
    cover = np.zeros(len(g))
    np.add.at(cover, a[q], share)
    dup = cover > 0.3
    report["buildings_duplicate_of_osm"] = int((dup & keep).sum())
    keep &= ~dup

    # ---- HDB: official footprints replace whatever was mapped underneath
    q, hit = STRtree(g).query(bg, predicate="intersects")
    ok = keep[hit]
    q, hit = q[ok], hit[ok]
    inter = shapely.area(shapely.intersection(bg[q], g[hit]))
    under = np.zeros(len(g))
    np.add.at(under, hit, inter)
    replaced = keep & (under > 0.5 * area)
    twin, gaps = {}, collections.Counter()
    for a_, b_, share in zip(q, hit, inter):
        if replaced[b_] and osm[b_] and share > twin.get(a_, (0,))[0]:
            twin[a_] = (share, b_)
    for a_, (share, b_) in twin.items():
        n = rows[b_]["num_floors"]
        if n and blocks[a_]["levels"] and share > 0.6 * max(area[b_], bg[a_].area):
            gaps["same" if n == blocks[a_]["levels"] else "within_2" if abs(n - blocks[a_]["levels"]) <= 2 else "further"] += 1
    keep &= ~replaced
    report["mapped_outlines_replaced_by_hdb"] = int(replaced.sum())
    report["hdb_storeys_versus_osm"] = dict(gaps)
    first = len(rows)
    for a_, r in enumerate(blocks):
        o = rows[twin[a_][1]] if a_ in twin else {}
        rows.append({"id": f"hdb{a_}", "names": o.get("names"), "height": None, "num_floors": o.get("num_floors"),
                     "class": None, "subtype": None, **{k: o.get(k) for k in LOOKS}})
        ref.append(ref[twin[a_][1]] if a_ in twin else None)
    g = np.concatenate([g, bg])
    cen, area = shapely.centroid(g), shapely.area(g)
    keep = np.concatenate([keep, area[first:] > 12])
    hdb = {first + a_: r for a_, r in enumerate(blocks)}

    # ---- category
    lu_geom, lu_class = landuse
    lt = STRtree(lu_geom)
    q, hit = lt.query(cen, predicate="within")
    in_use = {}
    for a_, b_ in zip(q, hit):
        if a_ not in in_use or lu_geom[b_].area < lu_geom[in_use[a_]].area:
            in_use[a_] = b_
    plan = planning_layers()
    zone = [plan["landuse"][0][j] if j >= 0 else {} for j in inside_of(plan["landuse"], cen)]
    landed, conserved, monument = (inside_of(plan[k], cen) >= 0 for k in ("landed", "conserved", "monuments"))
    settled = collections.Counter()
    cats = np.zeros(len(g), int)
    for i, r in enumerate(rows):
        h = hdb.get(i)
        if h:
            cats[i] = hdb_category(h, area[i], r["num_floors"])
        else:
            cats[i] = H.categorise(r["class"], r["subtype"], lu_class[in_use[i]] if i in in_use else None,
                                   r["num_floors"], area[i])
            if r["class"] not in H.CLASS_TO_CATEGORY and r["subtype"] not in H.SUBTYPE_TO_CATEGORY:
                c = S.zone_category(zone[i].get("LU_DESC"), landed[i] or zone[i].get("GPR") == "LND", r["num_floors"], area[i])
                if cats[i] == H.RETAIL and zone[i].get("LU_DESC") in S.SHOP_ZONES:
                    continue
                if c != H.OTHER and c != cats[i]:
                    settled[keep[i], cats[i] == H.OTHER] += 1
                    cats[i] = c
    report["types_from_master_plan"] = {"was_unknown": settled[True, True], "corrected": settled[True, False]}
    # ---- height
    known = np.array([(hdb[i]["levels"] if i in hdb else 0) or r["num_floors"] or (r["height"] or 0) / 3.3 for i, r in enumerate(rows)])
    need = keep & (known <= 0) & np.array([i not in hdb or not hdb[i]["levels"] for i in range(len(g))])
    xy = shapely.get_coordinates(cen)
    seen = np.zeros(len(g))
    seen[need] = satellite_heights(g[need])
    need &= seen < H.MIN_HEIGHT_M
    near = neighbour_levels(xy, cats, np.where(keep, known, 0), need)
    parts, pg = load("building_part", ["building_id", "height", "min_height", "num_floors",
                                       "min_floor", "is_underground", "level", "roof_shape", "roof_height", "roof_color", "geometry"])
    by_parent = collections.defaultdict(list)
    for r, p in zip(parts.to_pylist(), pg):
        if not r["is_underground"] and (r["level"] or 0) >= 0 and (r["height"] or r["num_floors"]):
            by_parent[r["building_id"]].append((r, p))

    # Walls shared with a neighbour separate terraces and shophouses from detached houses
    small = np.flatnonzero(keep & (area < 450))
    q, hit = STRtree(g[small]).query(g[small], predicate="dwithin", distance=.4)
    attached = np.zeros(len(g), bool)
    attached[small[q[q != hit]]] = True

    out, src_count, cat_count, style_count = [], collections.Counter(), collections.Counter(), collections.Counter()
    for i in np.flatnonzero(keep):
        r, h = rows[i], hdb.get(i)
        height, levels, src = H.choose_height(cats[i], h and h["levels"], r["height"], r["num_floors"], near.get(i), seen[i])
        if src >= H.SRC_NEIGHBOURS and area[i] < 300:   # kiosks and lift shafts borrow a tower's height otherwise
            height = min(height, 3 + math.sqrt(area[i]))
            levels = min(levels, max(1, round(height / 3.3)))
        src_count[["hdb", "osm_height", "osm_levels", "neighbours", "type_default", "satellite"][src]] += 1
        cat_count[int(cats[i])] += 1
        name = name_of(r["names"])
        solids = []
        ps = by_parent.get(r["id"], [])
        if ps:
            for p, geom in ps:
                whole = r["height"] if geom.area > .9 * area[i] else 0
                top = p["height"] or whole or H.height_from_levels(cats[i], p["num_floors"])
                base = p["min_height"] or (p["min_floor"] or 0) * 3.3
                if top - base > 0.5:
                    solids += roofed(geom, max(base, 0), min(top, 320), p["roof_shape"], p["roof_height"], p["roof_color"])
            covered = shapely.union_all([s[0] for s in solids]).area / area[i] if solids else 0
            own = height
            if solids:
                height = max(s[2] for s in solids)
                levels = max([levels] + [int(p["num_floors"]) for p, _ in ps if p["num_floors"]])
                src = min(src, H.SRC_OSM_LEVELS) if src > H.SRC_OSM_LEVELS else src
            if covered < 0.7:
                # Parts are usually towers on a podium: the outline keeps its own, lower height
                solids.append((g[i], 0, min(own, height) if r["num_floors"] or r["height"] else min(own, height, 12), 0, 0))
        else:
            solids = roofed(g[i], 0, height, r["roof_shape"], r.get("roof_height"), r["roof_color"])
        if h:
            style = S.CANOPY if h["pavilion"] else S.hdb_style(cats[i], levels, h["year"], h["model"])
        else:
            style = S.other_style(cats[i], r["class"], levels, area[i], zone[i].get("LU_DESC"),
                                  conserved[i], monument[i], r["facade_material"], attached[i])
        style_count[style] += 1
        roof = S.ROOFS.get(r["roof_shape"], 0) or (S.ROOFS["hipped"] if r["roof_material"] == "roof_tiles" else 0)
        out.append(dict(style=style, wall=S.rgb565(r["facade_color"]), roofc=S.rgb565(r["roof_color"]), roof=roof,
                        ground=h["ground"] if h else 0, flat=S.main_flat(h["mix"]) if h else 0,
                        floor=S.homes_per_floor(h["units"], h["levels"]) if h else 0, ref=ref[i], name=name, xy=xy[i], area=area[i], cat=int(cats[i]), solids=solids,
                        height=height, levels=int(levels), src=src, hdb=h))
    marks, hide = build_landmarks(rows[:first], g[:first], {b["ref"]: b for b in out})
    out = [b for b in out if b["ref"] not in hide]
    report["buildings_kept"] = len(out)
    report["height_sources"] = dict(src_count)
    report["styles"] = {str(k): v for k, v in sorted(style_count.items())}
    report["categories"] = {str(k): v for k, v in sorted(cat_count.items())}
    return out, marks


def roofed(g, base, top, shape, rise, colour):
    """Split a mapped dome, onion or spire off its walls. A solid is (footprint, base, top, roof id, roof colour)."""
    kind, tint = S.SHAPED.get(shape, 0), S.rgb565(colour)
    if not kind:
        return [(g, base, top, 0, tint)]
    wide = math.sqrt(g.area / math.pi)
    rise = min(rise or wide * {S.DOME: .8, S.ONION: 2.2, S.SPIRE: 1.2}[kind], top - base)
    eave = top - rise
    return ([(g, base, eave, 1, tint)] if eave - base > .5 else []) + [(g, eave, top, kind, tint)]


PASSAGE_M = 5.5   # clear height where a public road runs under a building


def open_passages(buildings, roads):
    """Lift buildings off the public roads that run through them: link bridges, canopies, blocks over a street."""
    public = [(g, w) for cls, w, _, g, _ in roads if cls <= 5]
    tree = STRtree([g for g, _ in public])
    strips = [g.buffer(w / 2, cap_style="flat") for g, w in public]
    lanes = STRtree(strips)
    opened = 0
    for b in buildings:
        out = []
        for g, base, top, *look in b["solids"]:
            hit = tree.query(g, predicate="crosses") if base < 3.5 else []
            # Bits of footbridge can stand inside a carriageway without touching its centre line
            inside = not len(hit) and base < 3.5 and g.area < 150 and any(
                g.intersection(strips[i]).area > .5 * g.area for i in lanes.query(g, predicate="intersects"))
            if not len(hit) and not inside:
                out.append((g, base, top, *look))
                continue
            opened += 1
            if top < PASSAGE_M + 1.5 or inside:
                out.append((g, 5, max(top, 6), *look))
                b["height"] = max(b["height"], 6)
                continue
            lower = g.difference(shapely.union_all([public[i][0].buffer(public[i][1] / 2 + 1.5) for i in hit]))
            out += [(p, base, PASSAGE_M, *look) for p in polygons(lower) if p.area > 3]
            out.append((g, PASSAGE_M, top, *look))
        b["solids"] = out
    report["buildings_over_roads"] = opened


# ---------------------------------------------------------------- ground
# Area kinds. Keep in step with src/data/schema.ts
A_LAND, A_FAR, A_PARK, A_FOREST, A_GRASS, A_WATER, A_SAND, A_PITCH, A_POOL, A_PLAZA, A_APRON, \
    A_WETLAND, A_GOLF, A_BUILT = range(14)
A_ESTATE = 17


def ground_areas(land, land_t, land_g):
    """(kind, polygon) pairs, clipped to Singapore."""
    shapely.prepare(land)
    items = []

    def take(rows, geoms, rule):
        for r, g in zip(rows, geoms):
            k = rule(r)
            if k is None or g.geom_type not in ("Polygon", "MultiPolygon"):
                continue
            if not g.is_valid:
                g = shapely.make_valid(g)
            if not land.intersects(g):
                continue
            if k != A_WATER and not shapely.contains_properly(land, g):
                g = g.intersection(land)
            items.extend((k, p) for p in polygons(g))

    land_rule = {"forest": A_FOREST, "shrub": A_FOREST, "wetland": A_WETLAND, "grass": A_GRASS, "sand": A_SAND}
    take(land_t.to_pylist(), land_g, lambda r: land_rule.get(r["subtype"]))
    t, g = load("land_use", ["class", "subtype", "names", "geometry"])
    lu = {"park": A_PARK, "garden": A_PARK, "golf_course": A_GOLF, "fairway": A_GRASS, "green": A_GRASS,
          "grass": A_GRASS, "meadow": A_GRASS, "recreation_ground": A_GRASS, "cemetery": A_GRASS,
          "nature_reserve": A_FOREST, "orchard": A_PARK, "farmland": A_GRASS, "plant_nursery": A_GRASS,
          "pitch": A_PITCH, "track": A_PITCH, "bunker": A_SAND, "plaza": A_PLAZA, "pedestrian": A_PLAZA,
          "residential": A_ESTATE, "industrial": A_BUILT, "commercial": A_BUILT, "retail": A_BUILT, "allotments": A_PARK}
    rows = t.to_pylist()
    take(rows, g, lambda r: lu.get(r["class"]))
    use = [(g_, r["class"]) for r, g_ in zip(rows, g)
           if g_.geom_type in ("Polygon", "MultiPolygon") and r["subtype"] in
           ("residential", "developed", "education", "medical", "religious")]
    schools = [(name_of(r["names"]), g_) for r, g_ in zip(rows, g) if r["class"] == "school" and r["names"]]
    parks = [(name_of(r["names"]), g_) for r, g_ in zip(rows, g)
             if r["class"] in ("park", "garden", "nature_reserve", "golf_course") and r["names"]]
    wt, wg = load("water", ["class", "subtype", "names", "geometry"])
    wrows = wt.to_pylist()
    take(wrows, wg, lambda r: None if r["subtype"] in ("ocean", "physical") else
         A_POOL if r["class"] in ("swimming_pool", "reflecting_pool", "wastewater") else A_WATER)
    width = {"river": 14, "canal": 9, "stream": 4, "drain": 3.5}
    for r, g_ in zip(wrows, wg):
        if g_.geom_type.endswith("LineString") and r["class"] in width and land.intersects(g_):
            items.extend((A_WATER, p) for p in polygons(
                g_.simplify(1).buffer(width[r["class"]] / 2, quad_segs=1, cap_style="flat").intersection(land)))
    lakes = [(name_of(r["names"]), g_) for r, g_ in zip(wrows, wg)
             if r["names"] and r["subtype"] in ("reservoir", "lake", "water") and g_.area > 60000]
    it, ig = load("infrastructure", ["class", "geometry"])
    take(it.to_pylist(), ig, lambda r: A_APRON if r["class"] in ("apron", "runway", "taxiway", "helipad") else None)
    for r, g_ in zip(it.to_pylist(), ig):
        if r["class"] in ("runway", "taxiway") and g_.geom_type == "LineString" and land.contains(g_):
            items.extend((A_APRON, p) for p in polygons(g_.buffer(28 if r["class"] == "runway" else 11, cap_style="flat")))
    report["ground_polygons"] = len(items)
    use_arr = np.empty(len(use), object)
    use_arr[:] = [u[0] for u in use]
    return items, (use_arr, [u[1] for u in use]), schools, parks, lakes


# ---------------------------------------------------------------- roads and rail
# (road class) -> (class id, width in metres)
ROADS = {"motorway": (0, 17), "trunk": (1, 14), "primary": (2, 12), "secondary": (3, 10.5),
         "tertiary": (4, 9), "residential": (5, 6.5), "unclassified": (5, 6.5), "living_street": (5, 5),
         "service": (6, 4), "cycleway": (7, 2.4), "footway": (7, 1.8), "pedestrian": (7, 4), "path": (7, 1.6)}
LINES = {"NS": "#d42e12", "EW": "#009645", "CG": "#009645", "NE": "#9016b2", "CC": "#fa9e0d", "CE": "#fa9e0d",
         "DT": "#005ec4", "TE": "#9d5b25", "BP": "#748477", "SE": "#748477", "SW": "#748477",
         "PE": "#748477", "PW": "#748477", "ST": "#748477", "PT": "#748477"}
LINE_IDS = ["", "NS", "EW", "NE", "CC", "DT", "TE", "LRT", "SENTOSA", "FUTURE"]
LINE_OF = {"NS": 1, "EW": 2, "CG": 2, "NE": 3, "CC": 4, "CE": 4, "DT": 5, "TE": 6, "BP": 7, "SE": 7, "SW": 7,
           "PE": 7, "PW": 7}


# Built on operating track but not serving passengers. OSM does not say so; review when refreshing.
NOT_OPEN = {"CC18", "TE10", "TE21", "TE22A"}


def flagged(flags, names):
    return any(v in names for r in flags or [] for v in r["values"])


def build_transport(land):
    t, g = load("segment", ["subtype", "class", "names", "road_flags", "rail_flags", "geometry"])
    rows = t.to_pylist()
    zone = land.buffer(400)
    shapely.prepare(zone)
    ok = shapely.intersects(zone, g)
    roads, rails = [], []
    for r, g_, o in zip(rows, g, ok):
        if not o:
            continue
        if r["subtype"] == "road" and r["class"] in ROADS and not flagged(r["road_flags"], ("is_tunnel", "is_under_construction", "is_abandoned")):
            roads.append((*ROADS[r["class"]], flagged(r["road_flags"], ("is_bridge",)), g_, name_of(r["names"])))
        elif r["subtype"] == "rail" and not flagged(r["rail_flags"], ("is_abandoned", "is_disused")) and r["class"] != "standard_gauge":
            rails += rail_pieces(r, g_)
    report["road_segments"] = len(roads)
    return roads, rails


def rail_pieces(r, g):
    """[(record, line, on a bridge, being built)]. Overture joins ways and marks which part of the joined line is a bridge:
    one North South Line piece is 13 km long and only its first 56 m are, so each part is judged on its own."""
    flags = [(a, b, f["values"]) for a, b, f in ranges(r["rail_flags"])]
    cuts = sorted({0, 1, *(v for a, b, _ in flags for v in (a, b))})
    for a, b in zip(cuts[:-1], cuts[1:]):
        on = {v for s, e, vs in flags if s <= (a + b) / 2 <= e for v in vs}
        yield r, g if (a, b) == (0, 1) else substring(g, a, b, normalized=True), "is_bridge" in on, "is_under_construction" in on


def build_rail(rails, land):
    """Colour the track by routing between consecutive station codes on the real rail graph."""
    t, g = load("infrastructure", ["class", "names", "source_tags", "geometry"])
    stations = []
    for r, p in zip(t.to_pylist(), g):
        tags = dict(r["source_tags"] or [])
        if tags.get("railway") != "station" and "station" not in r["class"]:
            continue
        p = p if p.geom_type == "Point" else shapely.Point(p.representative_point())
        name = name_of(r["names"])
        if name and tags.get("ref") and land.distance(p) < 300 and re.match(r"[A-Z]{2}\d|S\d", tags["ref"]):
            stations.append((name, tags["ref"].split(";"), p))
    graph, geo = collections.defaultdict(list), []
    key = lambda c: (round(c[0]), round(c[1]))
    future = []
    for r, g_, up, building in rails:
        name = name_of(r["names"]) or ""
        if r["class"] == "unknown" or building:
            if "KTM" not in name and "Corridor" not in name:
                future.append(g_)
            continue
        c = np.asarray(g_.coords)
        for a, b in zip(c[:-1], c[1:]):
            d = math.dist(a, b)
            if d == 0:
                continue
            e = len(geo)
            geo.append((a, b, up, "Sentosa" in name))
            graph[key(a)].append((key(b), d, e))
            graph[key(b)].append((key(a), d, e))
    nodes = list(graph)
    tree = STRtree(shapely.points(nodes))

    points = shapely.points(nodes)

    def snap(p):
        """Track nodes near a station. Moving off the track costs triple, so routes run right through."""
        return {nodes[i]: 3 * p.distance(points[i]) for i in tree.query(p, predicate="dwithin", distance=260)}

    def route(p, q, limit):
        dist, goal, prev = snap(p), snap(q), {}
        heap = [(d, n) for n, d in dist.items()]
        heapq.heapify(heap)
        best, end = limit, None
        while heap:
            d, n = heapq.heappop(heap)
            if d >= best:
                break
            if d > dist[n]:
                continue
            if n in goal and d + goal[n] < best:
                best, end = d + goal[n], n
            for m, w, e in graph[n]:
                if d + w < dist.get(m, 1e18):
                    dist[m], prev[m] = d + w, (n, e)
                    heapq.heappush(heap, (d + w, m))
        if end is None:
            return None
        path = []
        while end in prev:
            end, e = prev[end]
            path.append(e)
        return path

    codes = {}
    for name, refs, p in stations:
        for c in refs:
            m = re.fullmatch(r"([A-Z]{2})(\d+)", c)
            if m:
                k = m[1], int(m[2])   # interchanges can be mapped as several nodes
                codes[k] = shapely.union(codes[k], p) if k in codes else p
    byname = {n: p for n, _, p in stations}
    pairs = []
    for pre in LINE_OF:
        nums = sorted(n for q, n in codes if q == pre)
        pairs += [(LINE_OF[pre], codes[pre, a], codes[pre, b]) for a, b in zip(nums, nums[1:]) if b - a <= 3]
    link = lambda line, a, b: pairs.append((line, a, b)) if a is not None and b is not None else None
    link(2, codes.get(("EW", 4)), codes.get(("CG", 1)))
    link(4, codes.get(("CC", 4)), codes.get(("CC", 34)))
    link(4, codes.get(("CC", 34)), codes.get(("CC", 33)))
    link(4, codes.get(("CC", 32)), codes.get(("CC", 33)))
    link(6, codes.get(("TE", 6)), codes.get(("TE", 8)))   # the Bright Hill node sits on future track
    link(7, codes.get(("BP", 13)), codes.get(("BP", 6)))
    for hub, ends in (("Sengkang", [("SE", 1), ("SE", 5), ("SW", 1), ("SW", 8)]),
                      ("Punggol", [("PE", 1), ("PE", 7), ("PW", 1), ("PW", 7)])):
        for e in ends:
            link(7, byname.get(hub), codes.get(e))
    owner, failed = {}, []
    for line, a, b in pairs:
        path = route(a, b, a.distance(b) * 2.2 + 800)
        if path is None:
            failed.append(f"{LINE_IDS[line]} {a.centroid.x:.0f},{a.centroid.y:.0f} to {b.centroid.x:.0f},{b.centroid.y:.0f}")
            continue
        for e in path:
            owner.setdefault(e, line)
    report["rail_links_routed"] = f"{len(pairs) - len(failed)}/{len(pairs)}"
    report["rail_links_failed"] = failed
    groups = collections.defaultdict(list)
    for e, line in owner.items():
        a, b, up, _ = geo[e]
        groups[line, up].append(shapely.LineString([a, b]))
    groups[8, True] = [shapely.LineString([a, b]) for a, b, _, s in geo if s]
    groups[9, False] = future
    lines = []
    for (line, up), segs in groups.items():
        if segs:
            m = shapely.line_merge(shapely.union_all(segs))
            lines += [(line, up, p) for p in shapely.get_parts(m)]
    # A station counts as open when it sits on routed, operating track
    active = shapely.union_all([l for n, _, l in lines if n != 9])
    out = [dict(name=n, codes=c, x=p.x, y=p.y, open=bool(active.distance(p) < 120) and not NOT_OPEN & set(c)) for n, c, p in stations]
    # Interchanges still being extended are mapped twice; keep the open one
    out = sorted({s["name"]: s for s in sorted(out, key=lambda s: s["open"])}.values(), key=lambda s: s["name"])
    report["stations"] = {"open": sum(s["open"] for s in out), "future": sum(not s["open"] for s in out)}
    return lines, out


# ---------------------------------------------------------------- trees
def build_trees(items, buildings, roads, land_t, land_g):
    """Real mapped trees, plus stylised scatter inside mapped green areas and along main roads."""
    pts = [np.asarray(g.coords)[0, :2] for r, g in zip(land_t.to_pylist(), land_g)
           if r["class"] == "tree" and g.geom_type == "Point"]
    report["trees_mapped"] = len(pts)
    every = {A_FOREST: 17, A_PARK: 21, A_WETLAND: 22, A_GRASS: 34, A_GOLF: 42}
    chunks = [np.array(pts)]
    for kind, p in items:
        if kind not in every or p.area < 150:
            continue
        s = every[kind]
        x0, y0, x1, y1 = p.bounds
        gx, gy = np.meshgrid(np.arange(x0, x1, s), np.arange(y0, y1, s))
        c = np.column_stack([gx.ravel(), gy.ravel()]) + rng.uniform(-.48, .48, (gx.size, 2)) * s
        shapely.prepare(p)
        chunks.append(c[shapely.contains_xy(p, c[:, 0], c[:, 1])])
    for cls, w, bridge, g, _ in roads:
        if cls > 5 or bridge or g.length < 30:
            continue
        n = int(g.length // 19)
        d = (np.arange(n) + .5) * 19
        a = shapely.get_coordinates(shapely.line_interpolate_point(g, d))
        b = shapely.get_coordinates(shapely.line_interpolate_point(g, np.minimum(d + 1, g.length)))
        t = b - a
        t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        side = np.where(np.arange(n) % 2, 1, -1)[:, None] * (w / 2 + 3.5)
        chunks.append(a + np.column_stack([-t[:, 1], t[:, 0]]) * side)
    c = np.concatenate(chunks)
    P = shapely.points(c)
    block = [b["solids"][0][0] for b in buildings]
    hit = STRtree(P).query(np.array(block, object), predicate="dwithin", distance=2.0)[1]
    ok = np.ones(len(c), bool)
    ok[hit] = False
    water = np.array([p for k, p in items if k in (A_WATER, A_POOL, A_APRON, A_PITCH)], object)
    ok[STRtree(P).query(water, predicate="intersects")[1]] = False
    tree = STRtree(np.array([r[3] for r in roads if r[0] <= 6], object))
    widths = np.array([r[1] for r in roads if r[0] <= 6])
    q, h = tree.query(P, predicate="dwithin", distance=9.5)
    close = shapely.distance(P[q], tree.geometries[h]) < widths[h] / 2 + 1.2
    ok[q[close]] = False
    report["trees_total"] = int(ok.sum())
    return c[ok]


# ---------------------------------------------------------------- output
def build_landmarks(t_rows, geoms, built):
    """Real footprints and positions for the hand-made landmark models.

    An entry with "keep" leaves its buildings standing, with its "look" laid over theirs, and the model only adds to them.
    """
    spec = json.loads((ROOT / "pipeline" / "landmarks.json").read_text())
    geo = {(r["sources"][0]["record_id"] or "").split("@")[0]: (g, r["height"]) for r, g in zip(t_rows, geoms)}
    t, lines = load("segment", ["names", "geometry"])
    streets, wanted = collections.defaultdict(list), {m["street"] for m in spec if "street" in m}
    for n, g in zip(t["names"].to_pylist(), lines):
        if n and name_of(n) in wanted:
            streets[name_of(n)].append(g)
    out, hide = [], set()
    for m in spec:
        refs = m.get("replaces", []) + m.get("trees", []) + m.get("keep", [])
        found = [(r, *geo[r]) for r in refs if r in geo]
        missing = set(refs) - geo.keys()
        if missing:
            print("landmark footprints missing:", m["id"], sorted(missing))
        hide |= (set(refs) - set(m.get("keep", []))) | set(m.get("parts_of", []))
        kept = [built[r] for r in m.get("keep", []) if r in built]
        for b in kept:
            look = m.get("look", {})
            b.update({k: S.rgb565(v) if k in ("wall", "roofc") else getattr(S, v) if isinstance(v, str) else v for k, v in look.items() if k in LOOK_TYPES})
            if "height" in look:   # a published height beats an estimate
                b["solids"] = [(g, base, look["height"] if top == b["height"] else top, *rest) for g, base, top, *rest in b["solids"]]
                b["height"], b["src"] = look["height"], H.SRC_PUBLISHED
            for x, y, foot, top, colour in m.get("domes", []):   # a mapped drum that is really a dome
                b["solids"] = [(g, foot, top, S.DOME, S.rgb565(colour)) if s[1] == top and g.centroid.distance(shapely.Point(x, y)) < 3 else (g, *s)
                               for g, *s in b["solids"]]
        if "at" in m:
            c = project(shapely.points([m["at"]]))[0]
        else:
            c = shapely.union_all([f[1] for f in found]).centroid
        height = m.get("height") or round(max(b["height"] for b in kept))
        o = dict(id=m["id"], name=m["name"], note=m["note"], height=height, x=round(c.x, 1), y=round(c.y, 1), shapes=[])
        for r, g, h in found:
            ring = np.round(np.asarray(max(polygons(g.simplify(.3)), key=lambda p: p.area).exterior.coords)[:-1], 1)
            o["shapes"].append(dict(h=round(built[r]["height"], 1) if r in built and "keep" in m else h or 0, ring=ring.ravel().tolist()))
        if "keep" in m:
            o["kept"] = 1
        if "path" in m:   # scene metres, traced from the OSM bridge way
            o["path"] = m["path"]
        if "front" in m:
            o["front"] = m["front"]
        elif "street" in m:   # which way the front faces, as a unit vector (east, north)
            near = shapely.shortest_line(c, shapely.union_all(streets[m["street"]]))
            d = np.diff(shapely.get_coordinates(near), axis=0)[0]
            o["front"] = np.round(d / np.hypot(*d), 3).tolist()
        out.append(o)
    return out, hide


def info(b, i):
    """Compact per-building facts for the info card."""
    d = {}
    if b["name"]:
        d["n"] = b["name"]
    if b["ref"]:
        d["o"] = b["ref"]
    h = b["hdb"]
    if h:
        d.update({k: v for k, v in dict(b=h["block"], s=h["street"], y=h["year"], u=h["units"], f=h["model"]).items() if v})
        if h["postcode"]:
            d["p"] = h["postcode"]
        if any(h["mix"]):
            d["t"] = h["mix"]
    return d


# How each solid looks: style and roof ids from styles.py, colours as RGB565 with 0 for unknown.
# HDB blocks also have their commonest flat type (S.FLATS, from 1) and homes on each floor.
LOOK_TYPES = dict(style="u1", ground="u1", roof="u1", wall="u2", roofc="u2", flat="u1", floor="u1")


def look_of(b, roof, tint):
    return {k: b[k] for k in LOOK_TYPES} | {k: v for k, v in dict(roof=roof, roofc=tint).items() if v}


def main():
    land, other, areas, hoods, land_t, land_g = build_land()
    items, landuse, schools, parks, lakes = ground_areas(land, land_t, land_g)
    buildings, landmarks = build_buildings(land, landuse)
    roads, rails = build_transport(land)
    open_passages(buildings, roads)
    _, stations = build_rail(rails, land)      # the lines themselves go out with lines.py
    trees = build_trees(items, buildings, roads, land_t, land_g)

    # Other steps keep their files beside these, so clear only what this one writes
    shutil.rmtree(OUT / "tiles", ignore_errors=True)
    (OUT / "tiles").mkdir(parents=True)

    # Overview: whole island at 1 m precision (int16 covers +-32 km)
    ov_a, ov_l = Shapes((0, 0), 1), Shapes((0, 0), 1)
    for p in polygons(land.simplify(2)):
        ov_a.add(rings_of(p, 200), kind=A_LAND)
    for p in polygons(other.simplify(25)):
        if p.area > 5000:
            ov_a.add(rings_of(p, 5000), kind=A_FAR)
    detail = collections.defaultdict(lambda: collections.defaultdict(list))
    for k, p in items:
        big = p.area > 2500 and k not in (A_PITCH, A_POOL)
        if big:
            for q in polygons(p.simplify(1.5)):
                ov_a.add(rings_of(q, 60), kind=k)
        else:
            detail[tile_of(p.centroid.x, p.centroid.y)]["areas"].append((k, p))
    for cls, w, bridge, g, _ in roads:
        if cls <= 4:
            ov_l.add_line(np.asarray(g.simplify(1).coords)[:, :2], cls=cls, w=round(w * 10))
        else:
            c = g.centroid
            detail[tile_of(c.x, c.y)]["roads"].append((cls, w, g))
    for i, b in enumerate(buildings):
        detail[tile_of(*b["xy"])]["buildings"].append(b)
    tt = np.floor(trees / TILE_M).astype(int)
    for t in np.unique(tt, axis=0):
        detail[tuple(t.tolist())]["trees"] = trees[(tt == t).all(1)]

    ov_b = Shapes((0, 0), 1)
    tiles, search, area_stats = [], [], collections.defaultdict(list)
    names = [a[0] for a in areas]
    area_tree = STRtree([a[1] for a in areas])
    for key in sorted(detail):
        d, o = detail[key], tile_origin(key)
        bs, ar, ln = Shapes(o, 10), Shapes(o, 10), Shapes(o, 10)
        meta, kept = [], 0
        tid = len(tiles)
        # Tallest first, so a renderer can cut the list short on weak devices
        for b in sorted(d["buildings"], key=lambda b: -b["height"]):
            n0 = len(bs.nrings)
            year = b["hdb"]["year"] if b["hdb"] else 0
            for g, base, top, roof, tint in b["solids"]:
                for p in polygons(g.simplify(0.25)):
                    bs.add(rings_of(p), id=kept, base=round(base * 10), top=round(top * 10), cat=b["cat"],
                           year=max(year - 1900, 0), levels=min(b["levels"], 255), src=b["src"], **look_of(b, roof, tint))
            if len(bs.nrings) == n0:
                continue
            meta.append(info(b, kept))
            hit = area_tree.query(shapely.Point(b["xy"]), predicate="within")
            if b["hdb"] and len(hit):
                area_stats[names[hit[0]]].append((b["cat"] == H.HDB_HOME, b["hdb"]["units"], year, b["levels"]))
            if b["height"] > 13 or b["area"] > 700:
                for g, base, top, roof, tint in b["solids"]:
                    for p in polygons(g.simplify(1.6)):
                        if p.area > 40:
                            ov_b.add(rings_of(p, 80)[:1 if p.area < 3000 else 9], tile=tid, base=round(base * 10),
                                     top=round(top * 10), cat=b["cat"], year=max(year - 1900, 0),
                                     levels=min(b["levels"], 255), src=b["src"], **look_of(b, roof, tint))
            x, y = np.rint(b["xy"]).astype(int).tolist()
            if b["hdb"]:
                h = b["hdb"]
                search.append(["b", f'Blk {h["block"]} {h["street"]}'.strip(), x, y, tid, kept, *([h["postcode"]] if h["postcode"] else [])])
            elif b["name"] and b["ref"] and b["cat"] != H.LANDED and len(b["name"]) > 3:
                kind = "l" if b["cat"] == H.RETAIL and b["area"] > 2500 else "p"
                search.append([kind, b["name"], x, y, tid, kept])
            kept += 1
        for k, p in d["areas"]:
            for q in polygons(p.simplify(.4)):
                ar.add(rings_of(q), kind=k)
        for cls, w, g in d["roads"]:
            ln.add_line(np.asarray(g.simplify(.4).coords)[:, :2], cls=cls, w=round(w * 10))
        tr = np.rint((np.asarray(d["trees"]).reshape(-1, 2) - o) * 10).astype(int)
        rng.shuffle(tr)
        sections = {
            **bs.sections("b", dict(id="u2", base="u2", top="u2", cat="u1", year="u1", levels="u1", src="u1", **LOOK_TYPES)),
            **ar.sections("a", dict(kind="u1")), **ln.sections("l", dict(cls="u1", w="u1"), lines=True),
            "t_xy": ("i2", tr.ravel())}
        (OUT / "tiles" / f"{tid}.bin").write_bytes(pack(sections))
        (OUT / "tiles" / f"{tid}.json").write_text(json.dumps(meta, separators=(",", ":"), ensure_ascii=False))
        tiles.append([key[0], key[1], kept, round(max([b["height"] for b in d["buildings"]], default=0))])

    (OUT / "overview.bin").write_bytes(pack({
        **ov_a.sections("a", dict(kind="u1")), **ov_l.sections("l", dict(cls="u1", w="u1"), lines=True),
        **ov_b.sections("b", dict(tile="u2", base="u2", top="u2", cat="u1", year="u1", levels="u1", src="u1", **LOOK_TYPES))}))
    report["overview_solids"] = len(ov_b.nrings)

    # ---- navigation and search
    places = []
    for n, g in areas:
        g = g.intersection(land)
        if g.is_empty:
            continue
        s = area_stats.get(n, [])
        homes = [r for r in s if r[0]]
        c = g.representative_point() if not g.contains(g.centroid) else g.centroid
        if homes:   # look at where people live, not at the reservoir in the middle
            pts = [b["xy"] for b in buildings if b["cat"] == H.HDB_HOME and g.contains(shapely.Point(b["xy"]))]
            c = shapely.Point(np.median(pts, axis=0))
        outline = max(polygons(g.simplify(12)), key=lambda p: p.area)
        places.append(dict(name=n, x=round(c.x), y=round(c.y), km2=round(g.area / 1e6, 1), blocks=len(homes),
                           homes=sum(r[1] for r in homes),
                           year=int(np.median([r[2] for r in homes])) if homes else 0,
                           outline=np.rint(np.asarray(outline.exterior.coords)).astype(int).ravel().tolist()))
    seen = {p["name"] for p in places}
    dedupe = set()
    for kind, group in (("h", hoods), ("s", schools), ("g", parks), ("w", lakes)):
        for n, g in group:
            if not n or n in seen or (kind, n) in dedupe or not land.intersects(g) or (kind == "g" and g.area < 4000):
                continue
            dedupe.add((kind, n))
            c = g.representative_point()
            search.append([kind, n, round(c.x), round(c.y)])
    streets = collections.defaultdict(list)
    for cls, _, _, g, n in roads:
        if n and cls <= 6:
            streets[n].append(g)
    for n, gs in streets.items():
        g = max(gs, key=lambda g: g.length)
        if land.intersects(g):
            c = g.interpolate(.5, normalized=True)
            search.append(["r", n, round(c.x), round(c.y)])
    dump = lambda f, v: (OUT / f).write_text(json.dumps(v, separators=(",", ":"), ensure_ascii=False))
    dump("search.json", search)
    dump("index.json", dict(
        landmarks=landmarks, tileSize=TILE_M, origin=[ORIGIN_E, ORIGIN_N], tiles=tiles, areas=places,
        stations=[dict(s, x=round(s["x"]), y=round(s["y"])) for s in stations],
        lines=LINE_IDS, buildings=report["buildings_kept"], built=str(datetime.date.today()),
        overture=OVERTURE_RELEASE, hdb=HDB_DATE))
    report["tiles"] = len(tiles)
    report["search_entries"] = len(search)
    report["asset_mb"] = round(sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) / 1e6, 1)
    dump("report.json", report)
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    main()
