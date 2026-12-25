"""Architectural style of a building, chosen from what the records say. Pure functions, covered by tests.

A style only picks which facade and roof the browser draws. It never changes an outline or a height.
"""
import heights as H

# Style ids are part of the asset format. Keep in step with src/data/schema.ts
PLAIN, HDB_SLAB, HDB_BLOCK, HDB_PREMIUM, HDB_TOWER, CARPARK, CONDO_TOWER, CONDO_LOW, HOUSE, HOUSE_ROW, SHOPHOUSE, \
    OFFICE_GLASS, OFFICE_GRID, MALL, SHED, FACTORY, SCHOOL, HERITAGE, HDB_SHOPS, TANK, CANOPY = range(21)

# What the ground floor of an HDB block is, from HDB Property Information
VOID_DECK, SHOPS, MARKET = range(3)

ROOFS = {"flat": 1, "gabled": 2, "gambrel": 2, "saltbox": 2, "hipped": 3, "mansard": 3, "half_hipped": 3,
         "skillion": 5, "round": 6}
# Solids that are all roof, with no walls of their own
DOME, ONION, SPIRE = 7, 8, 9
SHAPED = {"dome": DOME, "onion": ONION, "pyramidal": SPIRE}

# HDB flat models that pin down a generation of blocks, whatever the completion year says
MODEL_STYLE = {"Standard": HDB_SLAB, "Improved": None, "New Generation": HDB_SLAB, "Simplified": HDB_BLOCK, "Model A": None,
               "Maisonette": HDB_BLOCK, "Model A-Maisonette": HDB_BLOCK, "Premium Apartment": HDB_PREMIUM, "Dbss": HDB_TOWER,
               "Terrace": HOUSE_ROW, "Type S1": HDB_TOWER, "Type S2": HDB_TOWER}

# Flat types in HDB Property Information, in the order the app lists them. One and two-room flats are mostly rented out.
FLATS = (("1room_rental", "2room_rental", "1room_sold", "2room_sold", "studio_apartment_sold"), ("3room_sold", "3room_rental", "other_room_rental"),
         ("4room_sold",), ("5room_sold",), ("exec_sold", "multigen_sold"))

# URA Master Plan zones, for buildings nobody has tagged. None means the zone does not settle it.
ZONE_CATEGORY = {
    "COMMERCIAL": H.OFFICE, "COMMERCIAL / INSTITUTION": H.OFFICE, "WHITE": H.OFFICE, "BUSINESS PARK": H.OFFICE,
    "BUSINESS PARK - WHITE": H.OFFICE, "BUSINESS 1": H.INDUSTRIAL, "BUSINESS 2": H.INDUSTRIAL,
    "BUSINESS 1 - WHITE": H.INDUSTRIAL, "BUSINESS 2 - WHITE": H.INDUSTRIAL, "UTILITY": H.INDUSTRIAL, "HOTEL": H.HOTEL,
    "EDUCATIONAL INSTITUTION": H.EDUCATION, "CIVIC & COMMUNITY INSTITUTION": H.CIVIC, "PLACE OF WORSHIP": H.CIVIC,
    "HEALTH & MEDICAL CARE": H.CIVIC, "SPORTS & RECREATION": H.CIVIC, "TRANSPORT FACILITIES": H.TRANSPORT,
    "MASS RAPID TRANSIT": H.TRANSPORT, "LIGHT RAPID TRANSIT": H.TRANSPORT, "PORT / AIRPORT": H.TRANSPORT}
HOMES = ("RESIDENTIAL", "RESIDENTIAL / INSTITUTION")
SHOP_ZONES = ("RESIDENTIAL WITH COMMERCIAL AT 1ST STOREY", "COMMERCIAL & RESIDENTIAL", "COMMERCIAL")


def zone_category(zone, landed, levels, area):
    """Category from the Master Plan zone, or OTHER."""
    if zone in HOMES:
        if levels:
            return H.CONDO if levels > 4 else H.LANDED
        return H.LANDED if landed and area < 900 else H.CONDO if area > 450 else H.LANDED
    if zone in SHOP_ZONES[:2]:
        return H.CONDO if (levels or 0) > 4 or area > 600 else H.OFFICE
    return ZONE_CATEGORY.get(zone, H.OTHER)


def hdb_style(category, levels, year, model):
    if category == H.HDB_CARPARK:
        return CARPARK
    if category == H.HDB_OTHER or levels <= 2:
        return HOUSE_ROW if model == "Terrace" else HDB_SHOPS
    known = MODEL_STYLE.get(model)
    if known:
        return known
    if not year:   # no property record yet: these are the newest estates
        return HDB_TOWER
    return HDB_SLAB if year < 1982 else HDB_BLOCK if year < 2000 else HDB_PREMIUM if year < 2012 else HDB_TOWER


def flat_mix(record):
    """Homes of each type in FLATS, from a row of HDB Property Information."""
    return [sum(int(record.get(k) or 0) for k in keys) for keys in FLATS]


def main_flat(mix):
    """The commonest flat type, counted from 1. 0 means unknown."""
    return mix.index(max(mix)) + 1 if any(mix) else 0


def homes_per_floor(units, levels):
    """The ground floor of a block has no homes, or hardly any."""
    return min(255, round(units / max(levels - 1, 1))) if units and levels else 0


def other_style(category, cls, levels, area, zone, conserved, monument, material, attached):
    """attached: shares a wall with a neighbour."""
    if cls in ("storage_tank", "silo"):
        return TANK
    if monument:
        return HERITAGE
    if conserved:
        return SHOPHOUSE if area < 420 and levels <= 5 else HERITAGE
    if attached and area < 330 and levels <= 4 and zone in SHOP_ZONES and category in (H.OFFICE, H.RETAIL, H.OTHER, H.CONDO):
        return SHOPHOUSE
    if category == H.CONDO:
        return CONDO_TOWER if levels > 6 else CONDO_LOW
    if category == H.LANDED:
        return HOUSE_ROW if attached else HOUSE
    if category in (H.OFFICE, H.HOTEL):
        return OFFICE_GLASS if material == "glass" or levels >= 18 else OFFICE_GRID
    if category == H.RETAIL:
        return MALL if area > 1500 else HDB_SHOPS
    if category == H.INDUSTRIAL:
        return FACTORY if levels >= 4 else SHED
    if category == H.EDUCATION:
        return SCHOOL
    if category == H.CIVIC:
        return OFFICE_GRID if levels > 6 else SCHOOL
    if category == H.SHELTER:
        return CANOPY
    if category == H.TRANSPORT:
        return CARPARK if cls == "parking" else SHED
    return PLAIN


def rgb565(colour):
    """'#rrggbb' packed into 16 bits. 0 means unknown, so true black is stored as the nearest dark grey."""
    if not colour or len(colour) != 7:
        return 0
    r, g, b = (int(colour[i:i + 2], 16) for i in (1, 3, 5))
    return max((r >> 3) << 11 | (g >> 2) << 5 | b >> 3, 0x0841)
