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

# --- Boats ---
# Every place where a boat may go. `box` is scene metres (west, south, east, north), `cell` the grid spacing, `seeds` points
# that must be afloat: water not joined to one of them is dropped.
BOAT_AREAS = [
    dict(id="sea", name="Straits and islands", boat="launch", box=TERRAIN_BOX, cell=10,
         seeds=[(3400, -10400), (16500, 4300), (-3000, 12600)]),   # south, north-east, and west of the Causeway
    dict(id="marina", name="Marina Bay and the Singapore River", boat="bumboat", box=(-600, -9200, 7200, -4000), cell=2.5,
         activity=True, seeds=[(2550, -8300)]),
    dict(id="macritchie", name="MacRitchie Reservoir", boat="electric", box=(-2700, -2600, 400, -900), cell=5, seeds=[(-90, -1760)]),
    dict(id="bedok", name="Bedok Reservoir", boat="electric", box=(9500, -2600, 11100, -1300), cell=5, seeds=[(10205, -2095)]),
    dict(id="seletar", name="Lower Seletar Reservoir", boat="electric", box=(-700, 3800, 3500, 7400), cell=5, seeds=[(1985, 6040)]),
    dict(id="jurong", name="Jurong Lake", boat="electric", box=(-12700, -3700, -10900, -1100), cell=5, seeds=[(-11740, -2300)]),
    dict(id="pandan", name="Pandan Reservoir", boat="electric", box=(-11300, -6300, -9100, -4300), cell=5, seeds=[(-9940, -4745)]),
]
# Waters MINDEF tells the public to keep clear of: (x, y, radius) in scene metres. The islands and bases are named in its
# notices, but no open dataset gives the exact limits, so the circles are estimates.
BOAT_PROHIBITED = {
    "Pulau Sudong": (-12400, -16930, 1700), "Pulau Pawai": (-12160, -19190, 1300), "Pulau Senang": (-10900, -20840, 1300),
    "Changi Naval Base": (21700, -5500, 1700), "Tuas Naval Base": (-18900, -7250, 900),
}
# Boarding points as (lon, lat). The pipeline moves each one to the nearest water with `room` metres around it.
BOAT_PLACES = [
    dict(id="clarke", name="Clarke Quay", area="marina", at=(103.84600, 1.29010), room=9),
    dict(id="robertson", name="Robertson Quay", area="marina", at=(103.83860, 1.28990), room=6),
    dict(id="boatquay", name="Boat Quay", area="marina", at=(103.84960, 1.28720), room=9),
    dict(id="merlion", name="Merlion Park", area="marina", at=(103.85500, 1.28690), room=20),
    dict(id="bayfront", name="Bayfront", area="marina", at=(103.85800, 1.28350), room=20),
    dict(id="gardens", name="Gardens by the Bay", area="marina", at=(103.86700, 1.28500), room=25),
    dict(id="barrage", name="Marina Barrage", area="marina", at=(103.87050, 1.28200), room=40),
    dict(id="kallang", name="Kallang Basin", area="marina", at=(103.86950, 1.30300), room=30),
    dict(id="marinasouth", name="Marina South Pier", area="sea", at=(103.86350, 1.27000), room=30),
    dict(id="stjohns", name="St John's Island", area="sea", at=(103.84890, 1.22340), room=25),
    dict(id="kusu", name="Kusu Island", area="sea", at=(103.85930, 1.22420), room=25),
    dict(id="sisters", name="Sisters' Islands", area="sea", at=(103.83440, 1.21500), room=25),
    dict(id="harbourfront", name="HarbourFront", area="sea", at=(103.82000, 1.26250), room=25),
    dict(id="westcoast", name="West Coast Pier", area="sea", at=(103.76100, 1.29300), room=25),
    dict(id="hantu", name="Pulau Hantu", area="sea", at=(103.75300, 1.22500), room=25),
    dict(id="changi", name="Changi Point", area="sea", at=(103.98720, 1.39160), room=8),
    dict(id="ubin", name="Pulau Ubin", area="sea", at=(103.97030, 1.40130), room=20),
    dict(id="punggol", name="Punggol Point", area="sea", at=(103.91100, 1.42250), room=25),
    dict(id="eastcoast", name="East Coast Park", area="sea", at=(103.94000, 1.29500), room=60),
    dict(id="raffles", name="Raffles Lighthouse", area="sea", at=(103.74200, 1.16100), room=40),
    dict(id="macritchie", name="MacRitchie", area="macritchie", at=(103.83250, 1.34400), room=20),
    dict(id="bedok", name="Bedok Reservoir", area="bedok", at=(103.92500, 1.34100), room=25),
    dict(id="seletar", name="Lower Seletar", area="seletar", at=(103.84850, 1.41550), room=25),
    dict(id="jurong", name="Jurong Lake", area="jurong", at=(103.72800, 1.33900), room=20),
    dict(id="pandan", name="Pandan Reservoir", area="pandan", at=(103.74400, 1.31700), room=25),
]
_SOUTH = "Marina South Pier - "
# Guided routes. A third item in a leg names a ferry line in OpenStreetMap that the leg follows; other legs are planned
# through the widest water between two boarding points.
BOAT_ROUTES = [
    dict(id="river", name="Singapore River and Marina Bay", note="Past the shophouses of Boat Quay and the Merlion", area="marina",
         boat="bumboat", room=10, step=8, legs=[("robertson", "clarke"), ("clarke", "boatquay"), ("boatquay", "merlion"), ("merlion", "bayfront")]),
    dict(id="kallang", name="Marina Bay to Kallang Basin", note="Under the Helix and Benjamin Sheares bridges to the Sports Hub", area="marina",
         boat="bumboat", room=10, step=10, legs=[("bayfront", "gardens"), ("gardens", "barrage"), ("barrage", "kallang")]),
    dict(id="southern", name="Southern Islands ferry", note="Marina South Pier to St John's and Kusu", area="sea", boat="launch", room=20, step=30,
         legs=[("marinasouth", "stjohns", _SOUTH + "St John's Island"), ("stjohns", "kusu", "St John's Island - Kusu Island"),
               ("kusu", "marinasouth", "Kusu Island - Marina South Pier")]),
    dict(id="ubin", name="Changi Point to Pulau Ubin", note="The ten minute bumboat crossing", area="sea", boat="bumboat", room=8, step=20,
         legs=[("changi", "ubin", "Pulau Ubin - Changi Village")]),
    dict(id="hantu", name="West Coast to Pulau Hantu", note="Past the refinery islands", area="sea", boat="launch", room=20, step=30,
         legs=[("westcoast", "hantu", "West Coast - Pulau Hantu")]),
    dict(id="raffles", name="Marina South to Raffles Lighthouse", note="To the southern edge of Singapore", area="sea", boat="launch", room=20, step=30,
         legs=[("marinasouth", "raffles", _SOUTH + "Raffles Lighthouse")]),
]
# Anchorages of the port of Singapore as (code, name, lon, lat, radius in metres, ships to draw, kinds). The positions were
# read from published extracts of the Port Regulations and MPA's port information, as corner points or centres, so each
# circle is a rough stand-in for the real outline. The ships in them are invented.
BOAT_ANCHORAGES = [
    ("AEPBB", "Eastern Petroleum B", 103.94092, 1.29922, 1900, 14, ("tanker", "bunker")),
    ("AEPBC", "Eastern Petroleum C", 103.98300, 1.29922, 1900, 13, ("tanker", "bunker")),
    ("AEPA", "Eastern Petroleum A", 103.90138, 1.25928, 1900, 14, ("tanker", "bulk", "container")),
    ("AEBA", "Eastern Bunkering A", 104.07083, 1.29750, 1900, 11, ("container", "bulk", "tanker", "bunker")),
    ("ACGP", "Changi General Purposes", 104.06583, 1.32417, 1200, 7, ("bulk", "container")),
    ("AWH", "Western Holding", 103.78530, 1.23908, 900, 5, ("tanker", "bunker")),
    ("AWQI", "Western Quarantine and Immigration", 103.82283, 1.22150, 700, 4, ("bulk", "container")),
    ("ASPLU", "Selat Pauh", 103.72017, 1.22733, 700, 4, ("tanker", "bunker")),
    ("ARAFR", "Raffles Reserved", 103.75133, 1.19183, 900, 4, ("bulk", "tanker")),
]
# Half length and half beam in metres, as drawn. Keep in step with SHIPS in src/travel/ships.ts
BOAT_SHIPS = {"tanker": (120, 21), "container": (140, 21), "bulk": (100, 16), "bunker": (42, 7.5)}
