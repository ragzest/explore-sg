"""Shared settings for the data pipeline. Everything tunable lives here."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"          # downloads, git-ignored
OUT = ROOT / "public" / "data"       # browser assets, committed

# lon/lat window that covers Singapore and its islands
BBOX = (103.59, 1.15, 104.10, 1.48)

# SVY21 / Singapore TM: metres. The scene origin is a point near the centre of
# the main island, so scene x = E - ORIGIN_E and scene z = -(N - ORIGIN_N).
CRS_WGS84 = "EPSG:4326"
CRS_SG = "EPSG:3414"
ORIGIN_E, ORIGIN_N = 28000.0, 38000.0

OVERTURE_RELEASE = "2026-12-16.0"
HDB_DATE = "October 2026"   # last update of HDB Property Information on data.gov.sg

# --- Height assumptions (metres) ---
HDB_FLOOR_M = 2.8        # typical HDB floor-to-floor height
HDB_GROUND_FLOOR_M = 3.6 # void deck / shop level
HDB_ROOF_M = 2.0         # parapet, water tank and lift motor room allowance
CARPARK_FLOOR_M = 2.9
GENERIC_FLOOR_M = 3.3
MIN_HEIGHT_M, MAX_HEIGHT_M = 2.5, 320.0

TILE_M = 1500            # square tile edge

# --- Terrain ---
TERRAIN_M = 60                               # grid spacing
TERRAIN_BOX = (-26400, -22800, 29280, 13200) # scene metres: west, south, east, north
CANOPY_M = 7.0           # how far forest canopy sits above ground in the 30 m surface model

# --- Satellite building heights (Google Open Buildings 2.5D Temporal) ---
GOOGLE_CELL = "v1/geotiffs/31da4_2023_06_30/"      # the S2 cell that holds Singapore, newest year
SATELLITE_M = 4
SATELLITE_BOX = (-26400, -23600, 29600, 14400)     # scene metres: west, south, east, north
SATELLITE_TRUST = .3     # least mean building presence inside an outline
