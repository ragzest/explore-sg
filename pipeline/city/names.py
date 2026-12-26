"""Names on the walls of malls, hotels, offices, factories, schools and condominiums. Usage: python pipeline/city/names.py

Follows the buildings in public/data/tiles and the entrances of mallfronts.py and schools.py, so run it again whenever
build.py, terrain.py, pavilions.py, sentosa.py or one of those two has run.
"""
import collections
import json
import re
import unicodedata

import numpy as np
import pyarrow.parquet as pq
import shapely
import shapely.ops
from shapely import STRtree
from shapely.geometry import Polygon

from common import DEST, publish, scene
from config import OVERTURE_RELEASE, RAW, ROOT, TILE_M
from container import unpack
from obstacles import UNIT, tiles
from pavilions import LOW
from shopnames import FRESH, OPEN, OWNERS, SURE

DATA = ROOT / "public" / "data"
CONDO, OFFICE, RETAIL, INDUSTRIAL, EDUCATION, CIVIC, HOTEL = 4, 6, 7, 8, 9, 10, 13
ENTRY = 64                              # as in gardens.py: the way into an office, a hotel or a tower
WAY_IN = 200             # p_kind of a name over the doors of a mall
DOORS, CANOPY = 6.6, 4.1  # metres, as in src/city/mallfronts/front.ts
HIGH, DOOR = 0, 1        # where the letters go: under the roof, or over the entrance
DECKED, STREET = {1, 2, 3, 4, 5}, {10, 19, 20}     # b_style: HDB blocks and car parks, and what follows the street or has no floor
LETTERS = 36             # longest sign
WIDTH = .88              # average width of a capital letter, as a share of its height
BIG = {RETAIL: .15, HOTEL: .08}     # letter height as a share of the building's, where names are meant to be seen from afar
# A block number, a unit or something that is not the name of a building
SKIP = re.compile(r"^(blk|block|tower|wing|lot|unit|level|carpark|car park)\b.{0,4}$|^\W*\d+\w?$|#|№|temporary|site office|worksite|\btank\b"
                  r"|substation|guard ?house|toilet|bin cent|canopy|shelter|\bmscp\b|\bcamp\b|command|air base|military|prison|^former\b|\bmrt exit\b", re.I)
# What the signs say where the map has a longer name
SHORT = {"PAYA LEBAR QUARTER RETAIL MALL": "PLQ MALL", "PLQ 1 OFFICE TOWER": "PLQ 1", "PLQ 2 OFFICE TOWER": "PLQ 2", "PLQ 3 OFFICE TOWER": "PLQ 3"}
# Firms that have works or a warehouse, by a word in their name, and words that say it is something else
FIRM = re.compile(r"\b(engineering|industr\w+|logistics?|manufactur\w+|marine|machiner\w+|precision|technolog\w+|steel|metals?|plastics?|chemicals?|electric\w*|warehous\w+|packaging|offshore|foods|printing|"
                  r"transport\w*|construction|contractors?|equipment|hardware|furniture|shipping|freight|automation|aerospace|semiconductor\w*|petroleum|scaffold\w*|crane\w*|recycling|cold ?storage|distribution)\b", re.I)
NO_FIRM = re.compile(r"\b(shop|store|cafe|restaurant|canteen|clinic|dormitor\w+|estate|park|centre|center|bus|mrt|atm|school|academy|club|union|bhd|halal|hut|kopitiam|property|properties|realty|for (sale|rent)|jobs?)\b|food court|[^\x00-\x7f]", re.I)
# Malls without a name in OpenStreetMap, by its number of the outline. The places layer of Overture Maps has the mall inside that outline
MALLS = {"w46671408": "VIVOCITY", "w119908505": "KAP MALL", "w451902959": "HOUGANG GREEN", "w802087493": "EAST VILLAGE"}
# Malls whose name must come out beside this station. LTA surveyed the exits, OpenStreetMap named the malls
BESIDE = [("NORTHPOINT CITY", 1.4295, 103.8350, "Yishun"), ("TAMPINES MALL", 1.3536, 103.9452, "Tampines"),
          ("CAUSEWAY POINT", 1.4370, 103.7865, "Woodlands"), ("WESTGATE", 1.3333, 103.7422, "Jurong East"),
          ("PLAZA SINGAPURA", 1.2990, 103.8456, "Dhoby Ghaut"), ("VIVOCITY", 1.2654, 103.8216, "HarbourFront")]


def rings(s, p, scale, origin=(0, 0)):
    """Outer ring of every packed polygon."""
    xy, counts, at, r = s[f"{p}_xy"].reshape(-1, 2) * scale + origin, s[f"{p}_n"].astype(int), 0, 0
    for n in s[f"{p}_rings"].astype(int):
        yield xy[at:at + counts[r]]
        at += counts[r:r + n].sum()
        r += n


def ground():
    """Height above the sea at points, the way src/engine/terrain.ts reads it."""
    _, s = unpack((DATA / "terrain.bin").read_bytes())
    x0, y1, step, w, h = s["grid"].tolist()
    z = np.cumsum(s["h_delta"].reshape(h, w).astype(int), 1) / 10

    def at(p):
        u, v = np.clip((p[:, 0] - x0) / step, 0, w - 1.001), np.clip((y1 - p[:, 1]) / step, 0, h - 1.001)
        c, r = u.astype(int), v.astype(int)
        f, g = u - c, v - r
        return (z[r, c] * (1 - f) + z[r, c + 1] * f) * (1 - g) + (z[r + 1, c] * (1 - f) + z[r + 1, c + 1] * f) * g
    return at


def clean(name):
    """Capitals the font has, or None if this is no name to put on a wall."""
    if not name or SKIP.search(name):
        return None
    t = unicodedata.normalize("NFKD", name.replace("’", "'").replace("–", "-")).encode("ascii", "ignore").decode()
    t = re.sub(r"\s+", " ", re.sub(r"\(.*?\)", "", t)).strip(" ,-").upper()
    if len(t) > LETTERS:
        t = re.sub(r"(,| -| @).*$", "", t).strip()
    if t in SHORT:
        return SHORT[t]
    letters = sum(c.isalpha() for c in t)
    return t if 3 <= len(t) <= LETTERS and letters >= 3 and letters > .6 * len(name.replace(" ", "")) - 3 else None


def companies():
    """Firms in the places layer that make, store, build or repair things: name and position, the best known last. Shops and private pages are left out."""
    out, xy = [], []
    for r in pq.read_table(RAW / "place.parquet", columns=["confidence", "names", "operating_status", "bbox", "sources"]).to_pylist():
        source = next((s for s in r["sources"] or () if not s["property"]), None)
        name = r["names"]["primary"] or ""
        if not source or source["dataset"] not in OWNERS or source["license"] not in OPEN or r["operating_status"] not in (None, "open") or not FIRM.search(name) or NO_FIRM.search(name):
            continue
        if r["confidence"] < SURE or (r["confidence"] < .95 and (source["update_time"] or "") < FRESH):
            continue
        # The part before a dash or bracket, without the legal form
        name = clean(re.sub(r"[\s,.(]*\b(pte|private|ltd|limited|llp|co)\b[\s.,)]*(?=$|\b(pte|ltd|limited|private)\b)", " ", re.split(r" [-|@] |\(", name)[0], flags=re.I).strip(" .,&"))
        if name and len(name) <= 28:
            out.append((r["confidence"], name))
            xy.append((r["bbox"]["xmin"], r["bbox"]["ymin"]))
    order = sorted(range(len(out)), key=lambda i: out[i])
    return [out[i][1] for i in order], scene(*np.array(xy)[order].T)


def main():
    at, solids, found = ground(), [], []
    firms, spots = companies()
    spots, used = STRtree(shapely.points(spots)), set()
    print(len(firms), "firms")
    # Still being built, or drawn by a part that puts up the name itself
    gone = [json.loads((DEST / p / "manifest.json").read_text())["replaces"] for p in ("sites", "hawkers")]
    # Or a landmark model stands there, with its own lettering or none
    gone.append(json.loads((ROOT / "src" / "engine" / "shapes.json").read_text())["gone"])
    gone = STRtree(shapely.points(np.concatenate([np.reshape(g, (-1, 2)) for g in gone])))
    # Drawn lower than the tiles have them: a point inside, and the height
    lodges, stands = (unpack((DEST / p / f).read_bytes())[1] for p, f in (("pavilions", "lodges.bin"), ("sentosa", "shapes.bin")))
    inside = lodges["o_in"].reshape(-1, 2)
    lower = np.concatenate([np.column_stack([inside, np.full(len(inside), LOW)]), stands["s_low"].reshape(-1, 3)]).astype(float)
    low = STRtree(shapely.points(lower[:, :2]))
    for i, (tx, ty, *_) in enumerate(json.loads((DATA / "index.json").read_text())["tiles"]):
        _, s = unpack((DATA / "tiles" / f"{i}.bin").read_bytes())
        meta = json.loads((DATA / "tiles" / f"{i}.json").read_text())
        groups = collections.defaultdict(list)
        for k, ring in enumerate(rings(s, "b", .1, ((tx + .5) * TILE_M, (ty + .5) * TILE_M))):
            groups[int(s["b_id"][k])].append((ring, s["b_base"][k] / 10, s["b_top"][k] / 10, int(s["b_cat"][k]), int(s["b_style"][k])))
        for b, parts in groups.items():
            heights = [at(r) for r, *_ in parts]
            # The same rule as footing() in src/engine/solids.ts
            mean, high, style = np.concatenate(heights).mean(), max(h.max() for h in heights), {p[4] for p in parts}
            land = max(mean, high + 1.5 - max(p[2] for p in parts), high - .3 if style & DECKED else -np.inf if style & STREET else min(high - .3, mean + 3))
            solids += [(Polygon(r), base, top + land) for r, base, top, *_ in parts]
            name = clean(meta[b].get("n")) or MALLS.get(meta[b].get("o"))
            if any(len(gone.query(Polygon(r), predicate="intersects")) for r, *_ in parts):
                continue
            hit = np.concatenate([low.query(Polygon(r), predicate="intersects") for r, *_ in parts])
            if len(hit):
                parts = [(r, base, min(top, lower[hit, 2].min()), *rest) for r, base, top, *rest in parts]
            if not name and parts[0][3] == INDUSTRIAL and not meta[b].get("n") and sum(Polygon(r).area for r, *_ in parts) > 600:
                # The firm inside the outline that is best on record. A building full of firms is let floor by floor, and carries no name
                inside_ = {int(j) for r, *_ in parts for j in spots.query(Polygon(r), predicate="contains")}
                if 0 < len(inside_) < 6 and firms[max(inside_)] not in used:
                    name = firms[max(inside_)]
                    used.add(name)
            if name and parts[0][3] in (CONDO, OFFICE, RETAIL, INDUSTRIAL, EDUCATION, CIVIC, HOTEL):
                found.append((name, parts, land))
    tree = STRtree([s[0] for s in solids])
    _, net = unpack((DATA / "roads.bin").read_bytes())
    at_, roads = 0, []
    for n in net["l_n"].astype(int):
        roads.append(shapely.linestrings(net["l_xy"].reshape(-1, 2)[at_:at_ + n].astype(float)))
        at_ += n
    streets = STRtree(roads)

    signs, seen = [], collections.defaultdict(list)
    # Biggest building first: an estate with one name on forty sheds gets it once per 150 m
    for name, parts, land in sorted(found, key=lambda f: -max(Polygon(p[0]).area * p[2] for p in f[1])):
        cat, walls = parts[0][3], []
        for ring, base, top, *_ in parts:
            if top < 5 or (cat == CONDO and base > 1):
                continue
            ccw = np.roll(ring, -1, 0)
            for a, b in zip(ring, ccw):
                d = b - a
                length = float(np.hypot(*d))
                if length < 5:
                    continue
                out = np.array([d[1], -d[0]]) / length
                mid = (a + b) / 2
                room = length * .82 / (len(name) * WIDTH)
                size = min(room, 1.1 if cat == CONDO else np.clip(top * BIG.get(cat, .055), 1.1, 4.5))
                if size < .55:
                    continue
                up = min(4.6, top - 1) if cat == CONDO else top - 1.2 - size / 2
                # In view of a street, with nothing in front
                probe = shapely.linestrings([mid + out * .8, mid + out * 14])
                if any(solids[j][2] > land + up and solids[j][1] < up for j in tree.query(probe, predicate="intersects")):
                    continue
                j = streets.query_nearest(shapely.points(mid + out * 12), max_distance=260)
                gap = shapely.distance(shapely.points(mid + out * 12), roads[j[0]]) if len(j) else 260
                near = np.asarray(shapely.get_coordinates(shapely.ops.nearest_points(roads[j[0]], shapely.points(mid))[0])[0]) if len(j) else mid
                facing = float(np.dot(near - mid, out) / (np.hypot(*(near - mid)) + 1e-6))
                # A building tucked inside another by overlaps.py hangs its name on the wall that shows
                hid = any(solids[j][1] <= up and solids[j][2] > land + up for j in tree.query(shapely.points(mid + out * .22), predicate="within"))
                score = size * (1 + .5 * facing) * (.35 + .65 * np.exp(-gap / 60)) * (1 + (0 if cat == RETAIL else top / 200))
                walls.append((score, mid + out * (.55 if hid else .22), float(np.arctan2(out[0], out[1])) % (2 * np.pi), size, up))
        if not walls:
            continue
        best = max(walls, key=lambda w: w[0])
        _, p, heading, size, up = best
        if any(np.hypot(*(p - q)) < 150 for q in seen[name]):
            continue
        seen[name].append(p)
        signs.append((name, p, heading, size, up, land, DOOR if cat == CONDO else HIGH, cat))
        # A large mall shows its name on a second side
        if cat == RETAIL and max(Polygon(q[0]).area for q in parts) > 2500:
            other = max((w for w in walls if np.cos(w[2] - heading) < .5 and np.hypot(*(w[1] - p)) > 25), key=lambda w: w[0], default=None)
            if other and other[0] > .4 * best[0]:
                signs.append((name, *other[1:], land, HIGH, cat))

    # Once more over the doors of each mall: on the edge of the canopy, or on the frame where there is none
    named = [(name, land, Polygon(p[0])) for name, parts, land in found if parts[0][3] == RETAIL for p in parts if p[1] < 6]
    malls = STRtree([m[2] for m in named])
    for mid, s in tiles(DEST / "mallfronts"):
        for i, p in enumerate(s["p_xy"].reshape(-1, 2) * UNIT + mid):
            heading, wide, deep, lift, top = (s["p_dir"][i] + s["p_turn"][i] / 100) / 256 * 2 * np.pi, *(s[f"p_{k}"][i] / d for k, d in (("wide", 10), ("deep", 10), ("lift", 20), ("top", 10)))
            out = np.array([np.sin(heading), np.cos(heading)])
            if not wide:                  # the shape of a well-known mall, not a way in
                continue
            j = malls.query(shapely.points(p - out * 2), predicate="within")
            if not len(j):
                continue
            name, land, _ = named[j[0]]
            doors, hung = min(DOORS, top + lift - .6), deep > 0
            size = min(.95 if hung else .6, wide * .86 / (len(name) * WIDTH))
            if size > .3 and doors > CANOPY + 1.2:
                signs.append((name, p + out * ((deep if hung else .93) - .5 + .04), heading % (2 * np.pi), size, (CANOPY + .5 + size / 2 if hung else doors - .45) - lift, land, DOOR, WAY_IN))

    # On the edge of the roof over the way into each office and hotel
    named = [(name, land, Polygon(p[0])) for name, parts, land in found if parts[0][3] in (OFFICE, HOTEL) for p in parts if p[1] < 1]
    offices = STRtree([m[2] for m in named])
    for mid, s in tiles(DEST / "gardens"):
        for i in np.flatnonzero(s["p_kind"] & ENTRY):
            heading, wide, deep, lift = (s["p_dir"][i] + s["p_turn"][i] / 100) / 256 * 2 * np.pi, *(s[f"p_{k}"][i] / d for k, d in (("wide", 10), ("deep", 10), ("lift", 20)))
            out, p = np.array([np.sin(heading), np.cos(heading)]), s["p_xy"].reshape(-1, 2)[i] * UNIT + mid
            j = offices.query(shapely.points(p - out * (deep / 2 + 1.5)), predicate="within")
            if len(j):
                name, land, _ = named[j[0]]
                size = min(.55, wide * .86 / (len(name) * WIDTH))
                if size > .28:
                    signs.append((name, p + out * (deep / 2 - .06), heading % (2 * np.pi), size, max(2.9, lift + 3.5) + .37 + size / 2 - lift, land, DOOR, WAY_IN))

    # On the wall beside the gate of each school
    _, s = unpack((DEST / "schools" / "signs.bin").read_bytes())
    for p, way, code in zip(s["s_xy"].reshape(-1, 2) * UNIT, s["s_way"].reshape(-1, 2) / 30000, s["s_text"].reshape(-1, LETTERS)):
        name = bytes(code[code > 0].astype("u1")).decode("ascii")
        # Beside the pillar at one end
        signs.append((name, p + way * .23 + np.array([way[1], -way[0]]) * .3, float(np.arctan2(*way)) % (2 * np.pi), min(.5, 6.7 / (len(name) * WIDTH)), 1.12, float(at(p[None])[0]), DOOR, EDUCATION))

    xy = np.array([s[1] for s in signs])
    for name, lat, lon, station in BESIDE:
        d = np.hypot(*(np.array(seen[name]) - scene(lon, lat)[0]).T).min() if seen[name] else np.inf
        assert d < 350, f"{name} should be beside {station}, but is {d:.0f} m away"
    text = np.zeros((len(signs), LETTERS), int)
    for i, s in enumerate(signs):
        text[i, :len(s[0])] = np.frombuffer(s[0].encode("ascii"), "u1")
    publish(
        "names", "Building names", xy, kind=[s[7] for s in signs],
        items={"heading": ("u2", np.rint([s[2] / (2 * np.pi) * 65536 for s in signs]).astype(int) % 65536),
               "size": ("u1", np.rint([s[3] * 20 for s in signs])), "up": ("u2", np.rint([s[4] * 10 for s in signs])),
               "land": ("i2", np.rint([s[5] * 10 for s in signs])), "text": ("u1", text)},
        sources=[dict(name="Places: names of four malls and of firms in factories", publisher="Overture Maps Foundation, from Meta, Microsoft and AllThePlaces (CC0 1.0)", licence="CDLA-Permissive-2.0",
                      credit="/licences/CDLA-Permissive-2.0.txt", url="https://docs.overturemaps.org/guides/places/", date=OVERTURE_RELEASE[:10]),
                 dict(name="Some of those places", publisher="Foursquare, through Overture Maps Foundation", licence="Apache-2.0", credit="/licences/Apache-2.0.txt", url="https://docs.overturemaps.org/guides/places/", date=OVERTURE_RELEASE[:10]),
                 dict(name="OpenStreetMap building names, through Overture Maps", publisher="OpenStreetMap contributors", url="https://www.openstreetmap.org/copyright",
                      licence="ODbL 1.0", date=re.search(r"\d{4}-\d\d-\d\d", (ROOT / "pipeline" / "config.py").read_text().split("OVERTURE_RELEASE")[1])[0])],
        measured="the name of each building and where it stands",
        estimated="which firm a factory without a name on the map belongs to, where several are recorded in it, the wall the name is on, and the size, colour and style of the letters",
        checks=[dict(name=f"{n.title()}, by {s} station", lat=lat, lon=lon, within=300, url="https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view") for n, lat, lon, s in BESIDE])
    print(collections.Counter(s[7] for s in signs), max(len(s[0]) for s in signs))


if __name__ == "__main__":
    main()
