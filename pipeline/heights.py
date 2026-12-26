"""Height and category rules. Pure functions, covered by tests."""
from config import (CARPARK_FLOOR_M, GENERIC_FLOOR_M, HDB_FLOOR_M, HDB_GROUND_FLOOR_M,
                    HDB_ROOF_M, MAX_HEIGHT_M, MIN_HEIGHT_M)

# Category ids are part of the asset format. Keep in step with src/data/schema.ts
OTHER, HDB_HOME, HDB_CARPARK, HDB_OTHER, CONDO, LANDED, OFFICE, RETAIL, INDUSTRIAL, \
    EDUCATION, CIVIC, TRANSPORT, SHELTER, HOTEL = range(14)

# Where a height came from. Best first, except satellite, which ranks between storeys and neighbours
SRC_HDB, SRC_OSM_HEIGHT, SRC_OSM_LEVELS, SRC_NEIGHBOURS, SRC_TYPE, SRC_SATELLITE, SRC_PUBLISHED = range(7)

# Storeys used only when no height, level count or similar neighbour is known
DEFAULT_LEVELS = {OTHER: 2, HDB_HOME: 12, HDB_CARPARK: 5, HDB_OTHER: 2, CONDO: 8, LANDED: 2,
                  OFFICE: 6, RETAIL: 3, INDUSTRIAL: 3, EDUCATION: 4, CIVIC: 2, TRANSPORT: 2,
                  SHELTER: 1, HOTEL: 8}

CLASS_TO_CATEGORY = {
    **dict.fromkeys(["house", "terrace", "semidetached_house", "detached", "bungalow", "hut"], LANDED),
    **dict.fromkeys(["apartments", "dormitory"], CONDO),
    **dict.fromkeys(["commercial", "office"], OFFICE),
    **dict.fromkeys(["retail", "supermarket", "kiosk"], RETAIL),
    **dict.fromkeys(["industrial", "warehouse", "storage_tank", "factory", "manufacture"], INDUSTRIAL),
    **dict.fromkeys(["school", "university", "college", "kindergarten"], EDUCATION),
    **dict.fromkeys(["public", "government", "civic", "hospital", "religious", "temple", "church",
                     "mosque", "stadium", "grandstand", "sports_hall", "library"], CIVIC),
    **dict.fromkeys(["train_station", "transportation", "hangar", "parking", "garage"], TRANSPORT),
    **dict.fromkeys(["roof", "shelter", "shed", "carport"], SHELTER),
    "hotel": HOTEL,
}
SUBTYPE_TO_CATEGORY = {"commercial": OFFICE, "industrial": INDUSTRIAL, "education": EDUCATION,
                       "religious": CIVIC, "civic": CIVIC, "medical": CIVIC, "entertainment": CIVIC,
                       "transportation": TRANSPORT, "outbuilding": SHELTER}
LANDUSE_TO_CATEGORY = {"industrial": INDUSTRIAL, "works": INDUSTRIAL, "commercial": OFFICE,
                       "retail": RETAIL, "school": EDUCATION, "college": EDUCATION,
                       "university": EDUCATION, "hospital": CIVIC, "religious": CIVIC}


def categorise(cls, subtype, landuse, levels, area):
    """Best category for a building that is not an HDB block."""
    if cls in CLASS_TO_CATEGORY:
        return CLASS_TO_CATEGORY[cls]
    if subtype in SUBTYPE_TO_CATEGORY:
        return SUBTYPE_TO_CATEGORY[subtype]
    if cls == "residential" or landuse in ("residential", "garages"):
        if levels:
            return CONDO if levels > 4 else LANDED
        return CONDO if area > 450 else LANDED
    return LANDUSE_TO_CATEGORY.get(landuse, OTHER)


def height_from_levels(category, levels):
    if category in (HDB_HOME, HDB_OTHER):
        return HDB_GROUND_FLOOR_M + max(levels - 1, 0) * HDB_FLOOR_M + HDB_ROOF_M
    if category == HDB_CARPARK:
        return levels * CARPARK_FLOOR_M + 1.2
    return levels * GENERIC_FLOOR_M + 0.8


def clamp_height(h):
    return min(max(h, MIN_HEIGHT_M), MAX_HEIGHT_M)


def choose_height(category, hdb_levels, osm_height, osm_levels, neighbour_levels, satellite=0):
    """Return (metres, levels, source). Known values always beat estimates."""
    if hdb_levels:
        return clamp_height(height_from_levels(category, hdb_levels)), hdb_levels, SRC_HDB
    if osm_height and osm_height >= 1:
        levels = osm_levels or max(1, round(osm_height / GENERIC_FLOOR_M))
        return clamp_height(osm_height), levels, SRC_OSM_HEIGHT
    if osm_levels and osm_levels > 0:
        return clamp_height(height_from_levels(category, osm_levels)), osm_levels, SRC_OSM_LEVELS
    if satellite >= MIN_HEIGHT_M:
        return clamp_height(satellite), max(1, round(satellite / GENERIC_FLOOR_M)), SRC_SATELLITE
    if neighbour_levels:
        n = max(1, round(neighbour_levels))
        return clamp_height(height_from_levels(category, n)), n, SRC_NEIGHBOURS
    n = DEFAULT_LEVELS[category]
    return clamp_height(height_from_levels(category, n)), n, SRC_TYPE


HUT_M2 = 60


def hut_height(area):
    """Metres for a small building that stands alone and has no recorded height: one storey.

    Where storeys are recorded, half of the buildings of 15 to 30 square metres have one. The satellite sees 5 m on average
    for 15 to 60 square metres, and it reads about 2 m too high for low buildings."""
    return round(2.7 + area / 100, 1)
