"""Real names of shops, clinics and eating places on the shop fronts at their mapped place, from Overture Places.

    python pipeline/city/shopnames.py

Needs data/raw/place.parquet (python pipeline/download.py). Run it before shopfronts.py, which puts the goods that suit these names
outside, and again after the building tiles change. Also paints public/textures/letters.webp. See docs/city/shopnames.md.
"""
import collections
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
import shapely
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely.strtree import STRtree

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent.parent)]
from common import data_gov, open_data, publish, scene  # noqa: E402
from config import OVERTURE_RELEASE, RAW, ROOT  # noqa: E402
from hawkerart import HAN, font  # noqa: E402
from mapped import OSM  # noqa: E402
from placement import asphalt  # noqa: E402
from shopfronts import OUTLINES, bays, known  # noqa: E402
from space import Space  # noqa: E402

FACES = "Inter:weight=205", "Liberation Serif:bold", "Carlito:bold"
LATIN = [chr(c) for c in range(33, 127)] + list("’é·áàâêôùìíèüöäçóòñÉ")
CELL, COLS, PAGE, SIZE, SPREAD = 48, 42, 2048, 34, 5      # pixels: a cell, cells to a row, the picture, the type, and how far the distance field reaches
LETTERS, SECOND = 28, 10                                # longest name, and longest second line in Chinese
SURE, FRESH = .55, "2025-06"                             # how certain Overture is that a place exists, and the oldest record
OWNERS, OPEN = {"meta", "Foursquare", "Microsoft", "AllThePlaces"}, {"CDLA-Permissive-2.0", "Apache-2.0", "CC0-1.0"}
KIOSK, DECK, TERRACE, CITY = 0, 1, 2, 3                  # what the bay is part of, from bays()

# What a place sells, as the number of its trade in pipeline/shopart.py. The first pattern found in the name, or else in the kind of place
BY_NAME = [(r"\b(kopitiam|coffee ?shop|eating house|food ?court|foodcourt|koufu|canteen)\b", 0), (r"\b(chicken rice|duck rice)\b", 8), (r"\b(prata|briyani|biryani|tandoor\w*|curry)\b", 18),
           (r"\b(nasi|muslim food|satay|padang|makan)\b", 17), (r"\b(bubble tea|milk tea|teh|tea shop|koi|liho|gong cha)\b", 13), (r"\b(toast|kopi)\b", 27), (r"\b(noodles?|ramen|mee|laksa|bee hoon|pho)\b", 24),
           (r"\b(seafood|crab)\b", 22), (r"\b(medical hall|tcm|ginseng|chinese medic\w+)\b", 16), (r"\b(dental|dentist)\b", 11), (r"\b(laund\w+|dry ?clean\w*|dobi)\b", 6),
           (r"\b(optic\w*|eyewear|spectacle\w*|vision)\b", 10), (r"\b(bak\w+ery|confectionery|cakes?|bread|patisserie)\b", 1), (r"\b(goldsmith|jewell?\w+|diamond)\b", 36), (r"\b(watch\w*)\b", 41),
           (r"\b(tailor\w*|alteration\w*)\b", 19), (r"\b(florist|flowers?|blooms?)\b", 7), (r"\b(fruits?|vegetables?|durian\w*)\b", 23), (r"\b(hardware|d\.?i\.?y|tools|paint|locksmith)\b", 5),
           (r"\b(mobile|handphone|phone|telecom\w*)\b", 20), (r"\b(bicycles?|bikes?|cycles?)\b", 21), (r"\b(aquarium|pets?|veterinary|vet|grooming)\b", 14), (r"\b(tuition|learning|education|kumon|enrichment|academy|school)\b", 12),
           (r"\b(minimart|mini mart|mini-mart|7-eleven|cheers)\b", 2), (r"\b(provision\w*|trading)\b", 9), (r"\b(fairprice|sheng siong|giant|cold storage|prime super\w*|supermarket)\b", 42),
           (r"\b(clinic|medical|surgery|physio\w*|family practice)\b", 3), (r"\b(guardian|watsons|unity|pharmacy)\b", 35), (r"\b(salon|hair\w*|barber\w*)\b", 4), (r"\b(textiles?|sarees?|silks?|batik|carpets?)\b", 28),
           (r"\b(spices?|masala)\b", 31), (r"\b(furniture|sofa|mattress\w*|lighting|curtains?|kitchen)\b", 30), (r"\b(popular|books?\w*|stationery)\b", 15), (r"\b(toys?|gifts?|games?|hobby)\b", 25), (r"\b(cafe|café|coffee|espresso|roasters?)\b", 38)]
BY_KIND = {"restaurant": 24, "casual_eatery": 38, "coffee_shop": 38, "cafe": 38, "food_court": 0, "food_and_beverage_store": 9, "convenience_store": 2, "fast_food_restaurant": 27, "smoothie_juice_bar": 13,
           "non_alcoholic_beverage_venue": 13, "food_and_drink": 0, "bar": 38, "lounge": 38, "brewery": 38, "alcoholic_beverage_venue": 38,
           "personal_or_beauty_service": 4, "wellness_service": 35, "personal_care_and_beauty_store": 35, "pharmacy_and_drug_store": 35, "fashion_and_apparel_store": 33, "department_store": 32,
           "dental_clinic": 11, "primary_care_or_general_clinic": 3, "outpatient_care_facility": 3, "health_care": 3, "medical_service": 3, "diagnostics_imaging_or_lab_service": 3, "pediatric_clinic": 3, "walk_in_clinic": 3,
           "physical_medicine_and_rehabilitation": 3, "specialized_health_care": 3, "complementary_and_alternative_medicine": 16, "vision_or_eye_care_clinic": 10, "animal_or_pet_service": 14, "animal_and_pet_store": 14,
           "hardware_home_and_garden_store": 5, "electronics_store": 43, "sporting_goods_store": 37, "flowers_and_gifts_store": 7, "arts_crafts_and_hobby_store": 25, "toys_and_games_store": 25, "second_hand_store": 25,
           "specialty_store": 25, "discount_store": 25, "books_music_and_video_store": 15, "office_supply_store": 15, "printing_service": 15, "laundry_service": 6, "tutoring_service": 12, "specialty_school": 12,
           "preschool": 12, "place_of_learning": 12, "bank_or_credit_union": 3, "travel_service": 15, "gym": 37, "fitness_studio": 37, "art_gallery": 45, "shipping_or_delivery_service": 15, "musical_instrument_and_pro_audio_store": 43,
           "warehouse_club_store": 42, "gaming_venue": 43, "vehicle_parts_store": 5, "shopping": 25, "food_service": 0}
DINING = (24, 38, 22, 0, 27)
FOOD = {"restaurant", "casual_eatery", "coffee_shop", "cafe", "food_court", "fast_food_restaurant", "smoothie_juice_bar", "non_alcoholic_beverage_venue", "food_and_drink", "bar", "lounge", "brewery", "alcoholic_beverage_venue", "food_service"}
COOKED = {0, 1, 8, 13, 17, 18, 22, 24, 27, 38}            # what those can be, whatever their name says: Soi Thai Kitchen sells no kitchens
KIND = [("bakery", 1), ("hardware", 5), ("furniture", 30), ("home", 45), ("mobile", 20), ("jewel", 36), ("shoe", 34), ("eyewear", 10), ("watch", 41), ("seafood", 22), ("indian", 18), ("halal", 17), ("malay", 17), ("indonesian", 17),
        ("barber", 4), ("hair", 4), ("grocery", 42), ("supermarket", 42), ("fruit", 23), ("butcher", 23), ("florist", 7), ("gift", 25), ("tea", 13), ("dessert", 13), ("bicycle", 21), ("veterinar", 14), ("fabric", 28), ("children", 46), ("tailor", 19)]
HOMELY = {"personal_or_beauty_service", "wellness_service", "tutoring_service", "specialty_school", "place_of_learning", "shopping", "flowers_and_gifts_store", "printing_service", "arts_crafts_and_hobby_store", "specialty_store"}
# Old quarters, by URA's subzone, and the trades they are known for: number, sign, and a second line in Chinese or Tamil. For shophouses without a name on record
QUARTERS = {"LITTLE INDIA": [(28, "SAREES & TEXTILES", "புடவைகள்"), (31, "SPICES", "மசாலா"), (7, "FLOWER GARLANDS", "பூ மாலை"), (36, "GOLDSMITH", "தங்க நகை"), (9, "PROVISION SHOP", "மளிகை கடை"),
                             (18, "VEGETARIAN RESTAURANT", "சைவ உணவகம்"), (19, "TAILOR", "தையல் கடை"), (28, "SAREE CENTRE", "புடவைகள்")],
            "KAMPONG GLAM": [(28, "BATIK & TEXTILES", ""), (30, "CARPETS", ""), (17, "NASI PADANG", ""), (35, "PERFUMES", ""), (18, "MURTABAK", ""), (45, "BASKETS & CRAFTS", ""), (28, "SILKS", "")],
            "CHINATOWN": [(16, "MEDICAL HALL", "中药行"), (29, "TEA MERCHANT", "茶庄"), (9, "DRIED SEAFOOD", "海味"), (24, "NOODLE HOUSE", "面家"), (25, "SOUVENIRS", "手信"), (1, "CONFECTIONERY", "饼家"), (36, "GOLDSMITH", "金铺")]}
SUBZONES, TAMIL = "d_8594ae9ff96d0c708bc2af633048edfb", "FreeSerif:bold"
UNIT = re.compile(r"#\s*(B?\d+)|\b(?:level|floor)\s*(\d+)|\b(B\d)-\d", re.I)
INNER = re.compile(r"\bB[1-5]\d*\b|\b0\d{2}[A-Z]?\d*\b|food (opera|court|hall|republic|junction)|foodcourt|basement|stall|medical|clinic|hospital|healthcare|dental|surgery|physio|laborator|associates|holdings|heart|cancer", re.I)      # deep inside a mall, whatever else the address says
UPPER = re.compile(r"^\W*\d+[A-D]\b")                    # 30B Temple Street is a floor above the shop
SKIP = re.compile(r"\b(atm|cdm|closed|former|relocated|carpark|car park|mscp|bus stop|station|temple|church|mosque|escort|office|hq|headquarters|warehouse|stall|home[- ]?based|freelance|void deck|lobby|test)\b|https?|www\.|\.com|@\w|[#$%*=<>{}\[\]^~_\\]|\d{5,}|^(blk|block|no)\b|^\W*\d+\w?\W*$"
                  r"|\b(road|street|avenue|ave|lane|drive|crescent|close|central|link)\b( \d+)?$", re.I)


def tidy(name):
    """The name as it would stand on a sign, and its second line in Chinese. None if it does not look like a name."""
    name = unicodedata.normalize("NFC", name).replace("‘", "’").replace("'", "’").replace("•", "·").replace("–", "-").replace("®", "").replace("™", "")
    name = re.sub(r"[（(【].*?([)）】]|$)", " ", name)
    han = "".join(re.findall(r"[\u4e00-\u9fff]+", name))
    name = re.sub(r"[\u4e00-\u9fff]+", " ", name)
    name = re.split(r"\s+[-|@~/:·]+\s+|\s*[|@,:;]\s*|\s+by\s+", name.strip(" -|/,·:&"), maxsplit=1)[0]
    name = re.sub(r"\b(pte\.?|private|sdn\.?|bhd\.?|ltd\.?|limited|llp|l\.l\.p\.?|co\.?,?(?= *(pte|ltd))|\(?s\)?(?= *(pte|ltd)))(?=\W|$)", " ", name, flags=re.I)
    name = re.sub(r"\s+(in )?singapore$", "", re.sub(r"\s+", " ", name).strip(" -|/,·:&."), flags=re.I).strip(" -|/,·:&.")
    if any(c not in LATIN and c != " " for c in name) or SKIP.search(name) or len(name) > LETTERS or len(han) > SECOND:
        return None
    if len(re.sub(r"\W", "", name)) < 2:
        return ("", han) if 2 <= len(han) else None
    return name, han


def sells(name, han, kind, fine):
    for pattern, slot in BY_NAME:
        if (kind not in FOOD or slot in COOKED) and re.search(pattern, name, re.I):
            return slot
    for word, slot in KIND:
        if word in fine and (kind not in FOOD or slot in COOKED):
            return slot
    if kind == "restaurant":                             # nothing says what they cook: one of four rooms, always the same for a name
        return DINING[sum(map(ord, name + han)) % len(DINING)]
    return BY_KIND[kind]


def places():
    """Every place that would have a sign at street level: name, second line, trade, whether it says it is on the ground floor, address, source, certainty."""
    columns = ["confidence", "names", "basic_category", "operating_status", "taxonomy", "addresses", "bbox", "sources"]
    out, xy, why = [], [], collections.Counter()
    for r in pq.read_table(RAW / "place.parquet", columns=columns).to_pylist():
        source = next((s for s in r["sources"] or () if not s["property"]), None)
        kind, status = r["basic_category"], r["operating_status"]
        if kind not in BY_KIND or not source or source["dataset"] not in OWNERS or source["license"] not in OPEN or status not in (None, "open"):
            why["other kinds"] += 1
            continue
        if r["confidence"] < SURE or (r["confidence"] < .95 and (source["update_time"] or "") < FRESH):
            why["doubtful or old"] += 1
            continue
        place = ((r["addresses"] or [{}])[0].get("freeform") or "").strip()
        units = [next(g for g in m.groups() if g) for m in UNIT.finditer(place)]
        if units and not any(u in ("01", "1", "001") for u in units):
            why["other floors"] += 1
            continue
        name = tidy(r["names"]["primary"] or "")
        if not name:
            why["no name for a sign"] += 1
            continue
        out.append((*name, sells(*name, kind, (r["taxonomy"] or {}).get("primary") or ""), bool(units), place, source["dataset"], r["confidence"], kind))
        xy.append((r["bbox"]["xmin"], r["bbox"]["ymin"]))
    print(len(out), "places;", dict(why))
    return out, scene(*np.array(xy).T)


def match(found, xy, b, sort, streets, corners):
    """Gives each place a bay: the best known first, near its point, on a street, and where a shop of its kind already is."""
    tree, order = cKDTree(b[:, :2]), sorted(range(len(found)), key=lambda i: (-found[i][3], -found[i][6], found[i][0], *xy[i]))
    taken, seen, out = np.zeros(len(b), bool), collections.defaultdict(list), {}
    for i in order:
        name, han, slot, ground, place, _, _, kind = found[i]
        gap, k = tree.query(xy[i])
        if gap > 20:
            continue
        home, key = int(b[k, 7]), re.sub(r"\W", "", (name or han).lower())
        if sort[k] == DECK and kind in HOMELY and not ground or sort[k] == CITY and not ground or sort[k] == TERRACE and UPPER.search(place):
            continue
        if any(np.hypot(*(xy[i] - q)) < 90 for q in seen[key]):
            continue
        near = np.array(tree.query_ball_point(xy[i], 45 if sort[k] != TERRACE else 14), int)
        near = near[~taken[near] & ((b[near, 7] == home) | (sort[k] == TERRACE) & (sort[near] == TERRACE))]
        if not len(near):
            continue
        cost = np.hypot(*(b[near, :2] - xy[i]).T) + 6 * (b[near, 5] != slot) + 10 * ~streets[near]
        best = near[np.argmin(cost)]
        taken[best] = True
        seen[key].append(xy[i])
        out[best] = i
    # Large malls: many records only give the middle of the building. A shop on the ground floor gets the free
    # front that suits it best, then shops of the mall whose floor is not on record
    malls = np.unique(b[sort == CITY, 7].astype(int))
    outline, done = STRtree([shapely.Polygon(corners[i]) for i in malls]), set(out.values())
    at = shapely.points(xy)
    for i in sorted(order, key=lambda i: not found[i][3]):
        name, han, slot, ground, place, _, _, kind = found[i]
        key = re.sub(r"\W", "", (name or han).lower())
        if i in done or not ground and (kind in HOMELY or INNER.search(f"{name} {place}")) or any(np.hypot(*(xy[i] - q)) < 90 for q in seen[key]):
            continue
        inside = outline.query(at[i], predicate="dwithin", distance=8)
        free = np.flatnonzero(~taken & (sort == CITY) & (b[:, 7] == malls[inside[0]])) if len(inside) else ()
        if len(free):
            best = free[np.argmin(np.hypot(*(b[free, :2] - xy[i]).T) + 15 * (b[free, 5] != slot) + 40 * ~streets[free])]
            taken[best] = True
            seen[key].append(xy[i])
            out[best] = i
    return out


def quarters(b, sort, streets, given):
    """Trades for the shophouses of old quarters that have no name on record: {bay: place}. Four in five get one, the choice is made up."""
    path, date = data_gov(SUBZONES, "subzones.geojson")
    out = {}
    for f in json.loads(path.read_text())["features"]:
        kinds = QUARTERS.get(f["properties"]["SUBZONE_N"])
        if not kinds:
            continue
        g = shapely.geometry.shape(f["geometry"])
        g = shapely.transform(shapely.force_2d(g), lambda c: scene(*c.T))
        for k in np.flatnonzero((sort == TERRACE) & streets & shapely.contains_xy(g, *b[:, :2].T)):
            own = int(b[k, 6] * 101)
            if k not in given and own % 5:
                beside = {out[j][0] for j in out if np.hypot(*(b[j, :2] - b[k, :2])) < 22}      # neighbours sell something else
                turn = [kinds[(own * 7 + i) % len(kinds)] for i in range(len(kinds))]
                slot, name, second = next((t for t in turn if t[1] not in beside), turn[0])
                out[k] = (name, second, slot, False, "", "", 0, "")
    return out, date


def strip(word):
    """A Tamil word as a row of cells. Its letters join and change shape, so it cannot be set letter by letter."""
    k, f = 4, font(TAMIL, 30 * 4)
    long = int(np.ceil(ImageDraw.Draw(Image.new("L", (1, 1))).textlength(word, font=f) / k)) + 4
    big = Image.new("L", (-(-long // CELL) * CELL * k, CELL * k))
    ImageDraw.Draw(big).text((big.width / 2, CELL * k * .62), word, font=f, fill=255, anchor="ms", stroke_width=1, stroke_fill=255)
    return big


def field(big):
    """Distance to the edge of a letter, 127 on it, from a picture four times as large."""
    ink, k = np.asarray(big) > 127, 4
    far = ndimage.distance_transform_edt(ink) - ndimage.distance_transform_edt(~ink)
    far = far.reshape(big.height // k, k, big.width // k, k).mean((1, 3)) / k
    return np.clip(127.5 + far / SPREAD * 127.5, 0, 255)


def letters(han, words):
    """The sheet of letters as distance fields, and how wide each one is. Latin in three faces, then Chinese, then whole words in Tamil."""
    page, wide = np.zeros((PAGE, PAGE), np.uint8), []
    k = 4
    for n, (face, c) in enumerate([(f, c) for f in FACES for c in LATIN] + [(HAN, c) for c in han]):
        big = Image.new("L", (CELL * k, CELL * k))
        d, f = ImageDraw.Draw(big), font(face, (SIZE if face != HAN else 38) * k)
        d.text((CELL * k / 2, CELL * k * .74 if face != HAN else CELL * k / 2), c, font=f, fill=255, anchor="ms" if face != HAN else "mm", stroke_width=3 if face == HAN else 0, stroke_fill=255)
        y, x = n // COLS * CELL, n % COLS * CELL
        page[y:y + CELL, x:x + CELL] = field(big)
        wide.append(min(CELL, int(np.ceil(d.textlength(c, font=f) / k))) if face != HAN else 41)
    for word in words:
        for cell in np.split(field(strip(word)), strip(word).width // k // CELL, 1):
            n += 1
            y, x = n // COLS * CELL, n % COLS * CELL
            page[y:y + CELL, x:x + CELL] = cell
            wide.append(CELL)
    page[-8:, -8:] = 255
    assert n // COLS * CELL + CELL < PAGE - 8, "too many letters"
    out = ROOT / "public" / "textures" / "letters.webp"
    Image.fromarray(page).save(out, quality=82, method=6)
    print(n + 1, "letters,", out.stat().st_size // 1024, "KB")
    return wide


def main():
    b, here, corners, block = bays(city=True)
    b = b[here]
    space, wall = Space(), b[:, :2]                     # no signs where another building stands against the front, or a road runs through it
    b = b[~space.built(wall + b[:, 2:4] * .7) & ~space.built(wall, -.9) & ~space.road(wall, -.9)]
    ref, sort = b[:, 7].astype(int), np.array([block[int(i)][0] for i in b[:, 7]])
    at, way = b[:, :2], b[:, 2:4]
    streets = np.zeros(len(b), bool)
    streets[STRtree(asphalt()).query(shapely.linestrings(np.stack([at + way, at + way * 16], 1)), predicate="intersects")[0]] = True
    found, xy = places()
    given = match(found, xy, b, sort, streets, corners)
    extras, zoned = quarters(b, sort, streets, given)
    real = len(given)
    found += extras.values()
    given |= {k: i + len(found) - len(extras) for i, k in enumerate(extras)}
    # A character that only one sign needs is not worth its place on the sheet
    count = collections.Counter(c for i in given.values() for c in set(found[i][1]))
    han = sorted((c for c, n in count.items() if n > 1 and c > "\u2e80"), key=lambda c: (-count[c], c))[:COLS * (PAGE // CELL) - len(FACES) * len(LATIN) - COLS]
    han, code = sorted(han), {c: i + 1 for i, c in enumerate(LATIN)}
    code.update({c: len(LATIN) + 2 + i for i, c in enumerate(han)}, **{" ": len(LATIN) + 1})
    words, last = sorted({w for q in QUARTERS.values() for _, _, w in q if "\u0b80" <= w[:1] <= "\u0bff"}), len(LATIN) + 2 + len(han)
    spelt = {}
    for w in words:
        cells = strip(w).width // 4 // CELL
        spelt[w], last = list(range(last, last + cells)), last + cells
    pairs = [(k, i) for k, i in given.items() if found[i][0] or all(c in code for c in found[i][1])]
    use, who = np.array([p[0] for p in pairs]), [found[p[1]] for p in pairs]
    lines = np.zeros((len(use), LETTERS + SECOND), int)
    for row, f in zip(lines, who):
        second = spelt[f[1]] if f[1] in spelt else [code[c] for c in f[1]] if all(c in code for c in f[1]) else []
        row[:len(f[0])] = [code[c] for c in f[0]]
        row[LETTERS:LETTERS + len(second)] = second
    names = {KIOSK: "in shop blocks", DECK: "under HDB blocks", TERRACE: "on shophouses", CITY: "in malls and offices"}
    print(real, "real names,", len(extras), "plain signs in old quarters; signs:", {names[k]: int(n) for k, n in zip(*np.unique(sort[use], return_counts=True))}, "| from", dict(collections.Counter(f[5] for f in who)))
    wide = letters(han, words)

    used, ref = np.unique(ref[use], return_inverse=True)
    ring = [corners[i] for i in used]
    middle = np.array([r.mean(0) for r in ring])
    extra = {"letters.bin": {"wide": ("u1", wide), "latin": ("u2", [len(LATIN)])},
             "blocks.bin": {"n": ("u2", [len(r) for r in ring]), "at": ("f4", middle.astype("f4").ravel()), "xy": ("i2", np.rint(np.concatenate([(r - m) * 10 for r, m in zip(ring, middle)])).astype(int).ravel()),
                            "deck": ("u1", [block[i][0] for i in used]), "top": ("u2", [round(block[i][1] * 10) for i in used])}}
    # HDB's own map says where a block is, the record of the shop only names the block
    blocks, date, _ = known()
    checks = []
    for title, lat, lon in blocks:
        q, number = scene(lon, lat)[0], title.split()[1]
        near = [i for i in np.flatnonzero(np.hypot(*(at[use] - q).T) < 60) if re.search(rf"^\W*(blk\.? |block )?{number}\b", who[i][4], re.I)]
        if len(checks) < 10 and near and all(np.hypot(*(q - c[1])) > 2500 for c in checks):
            checks.append((dict(name=f"{who[near[0]][0]}, {title}", lat=round(lat, 5), lon=round(lon, 5), within=60, url=f"https://data.gov.sg/datasets/{OUTLINES}/view"), q))
    turn = np.arctan2(way[use, 0], way[use, 1]) % (2 * np.pi)
    link = dict(url="https://docs.overturemaps.org/guides/places/", date=OVERTURE_RELEASE[:10])
    publish("shopnames", "Shop names", at[use], heading=turn, kind=sort[use],
            items={"p_turn": ("u2", np.rint(turn / (2 * np.pi) * 65536).astype(int) % 65536), "p_slot": ("u1", [f[2] for f in who]), "p_own": ("u1", np.floor(b[use, 6] * 101).astype(int)),
                   "p_wide": ("u1", np.rint(b[use, 4] * 20).astype(int)), "p_high": ("u1", np.rint(b[use, 9] * 20).astype(int)), "p_ref": ("u2", ref), "text": ("u2", lines)}, extra=extra,
            sources=[dict(name="Places: names, kinds and positions of shops", publisher="Overture Maps Foundation, from Meta, Microsoft and AllThePlaces (CC0 1.0)", licence="CDLA-Permissive-2.0", credit="/licences/CDLA-Permissive-2.0.txt", **link),
                     dict(name="Some of those places", publisher="Foursquare, through Overture Maps Foundation", licence="Apache-2.0", credit="/licences/Apache-2.0.txt", **link),
                     open_data("HDB Existing Building", "Housing & Development Board", OUTLINES, date),
                     open_data("Master Plan 2019 Subzone Boundary", "Urban Redevelopment Authority", SUBZONES, zoned), OSM],
            measured="the names, what kind of shop they are, and the building",
            estimated="which shop front of the building a name belongs to, the look of every sign, plain signs with a trade in Little India, Kampong Glam and Chinatown, and whether a shop has closed since the record", checks=[c for c, _ in checks])


if __name__ == "__main__":
    main()
