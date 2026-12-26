"""Street addresses, postal codes and well-known places for the search box, in public/data/addresses.json.

Usage: python pipeline/addresses.py, after build.py. Needs data/raw/place.parquet (download.py).

Singapore's address register is not open, and the address layer of Overture is marked proprietary, so neither is used.
But 155,000 shops, clinics and offices in Overture's places layer (open licences) state their own address and stand at a
known point. Where the places at one address agree on where it is, that is the address. HDB blocks come from HDB's records
through build.py and are left out here. docs/NAVIGATION.md says how well this fits.
"""
import collections
import json
import re

import numpy as np
import pyarrow.parquet as pq
import pyproj
import shapely

from config import CRS_SG, CRS_WGS84, ORIGIN_E, ORIGIN_N, OUT, RAW

OPEN = {"CDLA-Permissive-2.0", "CC0-1.0", "Apache-2.0"}
SHORT = {"ave": "avenue", "av": "avenue", "st": "street", "rd": "road", "dr": "drive", "cres": "crescent", "cl": "close", "ctrl": "central", "cir": "circle",
         "nth": "north", "sth": "south", "bt": "bukit", "jln": "jalan", "lor": "lorong", "upp": "upper", "tg": "tanjong", "kg": "kampong", "pk": "park", "ln": "lane",
         "gdns": "gardens", "gdn": "garden", "pl": "place", "ter": "terrace", "blvd": "boulevard", "sq": "square", "wy": "way", "hts": "heights", "lk": "link", "ind": "industrial", "mt": "mount"}
# What people travel to. Businesses run from home, agents and trades are left out: the first are private, the rest nobody visits
KINDS = {
    "Food": "restaurant casual_eatery coffee_shop cafe bar food_truck_stand fast_food_restaurant food_court market brewery lounge",
    "Hotel": "hotel resort inn", "Shopping": "shopping_mall department_store warehouse_club_store superstore", "Hospital": "hospital specialized_medical_facility",
    "Place of worship": "christian_place_of_worship buddhist_place_of_worship muslim_place_of_worship hindu_place_of_worship place_of_worship jewish_place_of_worship",
    "Attraction": "museum amusement_park aquarium zoo animal_attraction science_attraction casino monument sculpture_statue public_fountain garden beach pier marina lighthouse cultural_center art_gallery",
    "School": "college_university high_school elementary_school middle_school", "Culture": "theatre_venue performing_arts_venue movie_theater music_venue stadium_arena event_venue library",
    "Sport": "golf_course swimming_pool sport_or_recreation_club sport_or_fitness_facility", "Public service": "community_center police_station fire_station courthouse government_office embassy", "Travel": "airport"}
SURE = {"Food": .97, "Sport": .95, "Shopping": .9}
APART = 60, 220        # metres that places at one address may lie apart: usually, and on large sites such as Marina Bay Sands


def plain(s):
    return " ".join(SHORT.get(w, w) for w in re.sub(r"[^a-z0-9]+", " ", re.sub(r"['’.]", "", s.lower())).split())


def agree(xy):
    """The point that most of the places are close to, and what share of them that is."""
    d = np.hypot(*(xy[:, None] - xy[None]).transpose(2, 0, 1))
    for far in APART:
        near = d[(d < far).sum(1).argmax()] < far
        if near.mean() >= .6:
            break
    return np.median(xy[near], axis=0), near.mean()


def main():
    names = json.loads((OUT / "nav" / "index.json").read_text())["names"]
    streets = {plain(n): n for n in names if n}
    search = json.loads((OUT / "search.json").read_text())
    known = {r[6]: r[2:4] for r in search if len(r) > 6}
    t = pq.read_table(RAW / "place.parquet", columns=["names", "addresses", "confidence", "sources", "basic_category", "operating_status", "geometry"])
    xy = shapely.get_coordinates(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))
    xy = np.column_stack(pyproj.Transformer.from_crs(CRS_WGS84, CRS_SG, always_xy=True).transform(*xy.T)) - [ORIGIN_E, ORIGIN_N]
    rows = [r for r in t.drop(["geometry"]).to_pylist()]
    areas = json.loads((OUT / "index.json").read_text())["areas"]
    land = shapely.union_all([shapely.Polygon(np.reshape(a["outline"], (-1, 2))).buffer(150) for a in areas])
    inside = shapely.contains_xy(land, *xy.T)

    at, codes, stats = collections.defaultdict(list), collections.defaultdict(collections.Counter), collections.Counter()
    for i, r in enumerate(rows):
        if not inside[i] or r["operating_status"] == "permanently_closed" or not all(s["license"] in OPEN for s in r["sources"]):
            continue
        for a in r["addresses"] or []:
            text = a.get("freeform") or ""
            code = re.search(r"\b(\d{6})\b", f"{a.get('postcode') or ''} {text}")
            street = None
            # "VivoCity, 1 HarbourFront Walk, #01-02": the first part that is a number and a street
            for part in re.split(r"[,(]", text):
                m = re.match(r"\s*(?:blk|block|no\.?)?\s*(\d{1,4}[a-z]?)\s+([^#]+)", part, re.I)
                words = plain(m[2]).split() if m else []
                street = next((streets[" ".join(words[:k])] for k in range(len(words), 0, -1) if " ".join(words[:k]) in streets), None)
                if street:
                    break
            if street:
                key = m[1].upper(), street
                at[key].append(i)
                if code:
                    codes[key][code[1]] += 1
    # A postal code belongs to one building: the address that names it most often
    owner = {}
    for key, c in codes.items():
        for code, n in c.items():
            if n > owner.get(code, (0,))[0]:
                owner[code] = n, key
    out, off = [], []
    for key, which in at.items():
        p, share = agree(xy[which][:60])
        code = next((c for c, n in codes[key].most_common() if owner[c][1] == key), "")
        if code in known:
            off.append(np.hypot(*(p - known[code])))
            stats["HDB, left out"] += 1
            continue
        # One place alone may be wrong, so its postal code has to fit too
        if share < .6 or (len(which) < 2 and not code):
            stats["places disagree"] += 1
            continue
        out.append([*key, *np.rint(p).astype(int).tolist(), code])
    # The first three digits of a postal code stand for a small district. Whatever lies far from the rest of it is a mistake
    sector = collections.defaultdict(list)
    for r in out:
        if r[4]:
            sector[r[4][:3]].append(r[2:4])
    for c, p in known.items():
        sector[c[:3]].append(p)
    middle = {k: np.median(np.array(v), axis=0) for k, v in sector.items() if len(v) > 4}
    before = len(out)
    out = [r for r in out if not r[4] or r[4][:3] not in middle or np.hypot(*(middle[r[4][:3]] - r[2:4])) < 3500]
    stats["wrong district"] = before - len(out)

    kind = {c: k for k, v in KINDS.items() for c in v.split()}
    labels = list(KINDS)
    have = {plain(r[1]) for r in search}
    # A few records carry the name of a famous place and stand on the other side of the island
    famous = [(plain(m["name"]), m["x"], m["y"]) for m in json.loads((OUT / "index.json").read_text())["landmarks"] if len(plain(m["name"])) > 8]
    places, seen = [], collections.defaultdict(list)
    for i in np.argsort([-r["confidence"] for r in rows], kind="stable"):
        r = rows[i]
        k, name = kind.get(r["basic_category"]), re.sub(r"\s+", " ", (r["names"] or {}).get("primary") or "").strip()
        if not k or not inside[i] or r["confidence"] < SURE.get(k, .85) or r["operating_status"] == "permanently_closed" or not all(s["license"] in OPEN for s in r["sources"]):
            continue
        key = plain(name)
        if not 3 <= len(key) or len(name) > 60 or key in have or any(np.hypot(*(xy[i] - q)) < 150 for q in seen[key]):
            continue
        if any(n in key and np.hypot(xy[i][0] - x, xy[i][1] - y) > 1200 for n, x, y in famous):
            stats["not where the famous place is"] += 1
            continue
        seen[key].append(xy[i])
        places.append([name, labels.index(k), *np.rint(xy[i]).astype(int).tolist()])
    used = sorted({r[1] for r in out})
    number = {s: i for i, s in enumerate(used)}
    out.sort(key=lambda r: (number[r[1]], int(re.match(r"\d+", r[0])[0]), r[0]))
    (OUT / "addresses.json").write_text(json.dumps(dict(
        streets=used, addresses=[[number[s], n, x, y, *([c] if c else [])] for n, s, x, y, c in out], kinds=labels, places=sorted(places)), separators=(",", ":"), ensure_ascii=False))
    print(dict(addresses=len(out), with_code=sum(bool(r[4]) for r in out), places=len(places), **stats))
    print("against HDB's own records, metres:", {q: round(float(np.percentile(off, q))) for q in (50, 75, 90, 95)}, "of", len(off))


if __name__ == "__main__":
    main()
