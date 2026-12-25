"""The finished map against official registers, nearly all of which did not build it. See docs/CHECKS.md.

KNOWN lists what is wrong today, so that nothing new slips in. Take a line out when it is fixed.
"""
import json

import numpy as np
import pytest
import shapely
from test_city import DEST, land, read, scene  # noqa: F401
from config import ROOT, TILE_M
from container import unpack
from reference import plain

REF = json.loads((ROOT / "pipeline" / "tests" / "reference.json").read_text())
INDEX = json.loads((ROOT / "public" / "data" / "index.json").read_text())
STATIONS = [dict(s, name=s["name"].upper()) for s in INDEX["stations"]]

KNOWN = {
    "station status": {"BRIGHT HILL", "HOUGANG", "TOH GUAN", "BEDOK SOUTH", "SUNGEI BEDOK", "XILIN"},
    "station missing": {"IMBIAH", "RESORTS WORLD", "BEACH"},
    "unfinished tower": set(),
}
# In LTA's list of exits, but trains pass without stopping
CLOSED = {"MARINA SOUTH"}
# LTA lists these exits under a station code or an old spelling
CODES = {"DT37 / TE31": "TE31"}
# Open, and in no exit list: the Sentosa Express is not LTA's
SENTOSA = {"RESORTS WORLD", "IMBIAH", "BEACH", "VIVOCITY"}
# (name, longitude, latitude, metres, source): published heights of finished towers
TOWERS = [
    ("Republic Plaza", 103.85094, 1.28310, 280, "https://en.wikipedia.org/wiki/Republic_Plaza_(Singapore)"),
    ("UOB Plaza One", 103.85022, 1.28558, 280, "https://en.wikipedia.org/wiki/United_Overseas_Bank_Plaza"),
    ("Capital Tower", 103.84762, 1.27776, 254, "https://en.wikipedia.org/wiki/Capital_Tower_(Singapore)"),
    ("Guoco Tower", 103.84569, 1.27727, 284, "https://www.skyscrapercenter.com/building/guoco-tower/15186"),
]
# (name, x, y): still being built on 26 December 2026. TOP 2028, end of 2027, 2030 and later. The city part `sites` draws them
UNFINISHED = [("Skywaters Residences", 1531, -9290), ("Newport Residences", 1133, -9591), ("Zyon Grand", 66, -7675), ("Promenade Peak", -31, -7553)]


def new(kind, wrong):
    """What is wrong and not yet known."""
    return sorted(set(wrong) - KNOWN[kind])


@pytest.fixture(scope="module")
def buildings():
    shapes, tops = [], []
    for i, (tx, ty, *_) in enumerate(INDEX["tiles"]):
        _, s = unpack((ROOT / "public" / "data" / "tiles" / f"{i}.bin").read_bytes())
        xy, counts = s["b_xy"].reshape(-1, 2) / 10 + (np.array([tx, ty]) + .5) * TILE_M, s["b_n"].astype(int)
        first = np.r_[0, np.cumsum(s["b_rings"].astype(int))[:-1]]        # the outer ring of each building
        ends = np.r_[0, np.cumsum(counts)]
        for r, top in zip(first, s["b_top"] / 10):
            if counts[r] > 2:
                shapes.append(shapely.Polygon(xy[ends[r]:ends[r + 1]]))
                tops.append(top)
    for m in INDEX["landmarks"]:
        for s in m["shapes"]:
            shapes.append(shapely.Polygon(np.reshape(s["ring"], (-1, 2))))
            tops.append(m["height"])
    return shapely.STRtree(shapes), np.array(tops)


def test_stations_that_take_passengers_are_open_and_no_others():
    codes = {c: s["name"] for s in STATIONS for c in s["codes"]}
    real = {codes.get(CODES.get(n, n), n) for n in REF["station_exits"]} - CLOSED | SENTOSA
    ours = {plain(s["name"]) for s in STATIONS if s["open"]}
    drawn = {plain(s["name"]) for s in STATIONS}
    assert not new("station missing", real - drawn)
    assert not new("station status", (real & drawn) ^ ours)


def test_stations_stand_at_their_official_site():
    """Within 120 m of the middle of URA's station box, which can be 300 m long, or of an LTA exit."""
    at = {}
    for n, _, x, y in REF["station_boxes"]:
        at.setdefault(n, []).append((x, y))
    for n, exits in REF["station_exits"].items():
        at.setdefault(n, []).extend(exits)
    far = {s["name"]: round(d) for s in STATIONS if s["name"] in at
           and (d := np.hypot(*(np.array(at[s["name"]]) - (s["x"], s["y"])).T).min()) > 120}
    assert not far


def test_no_viaduct_over_underground_stations():
    """Piers and platforms keep away from boxes that URA has underground, unless a raised station shares the name."""
    _, xy = read("rail")
    up = [(x, y) for _, under, x, y in REF["station_boxes"] if not under]
    under = [(n, x, y) for n, under, x, y in REF["station_boxes"] if under and np.hypot(*(np.array(up) - (x, y)).T).min() > 250]
    wrong = [n for n, x, y in under if np.hypot(*(xy - (x, y)).T).min() < 25]
    assert len(under) > 100 and not wrong


@pytest.mark.parametrize("kind", REF["buildings"])
def test_a_building_stands_at_every_official_address(buildings, kind):
    rows = REF["buildings"][kind]
    d = buildings[0].query_nearest(shapely.points([r[1:] for r in rows]), return_distance=True, all_matches=False)[1]
    lost = [(r[0], round(v)) for r, v in zip(rows, d) if v > 30]
    # Monuments include open ground such as the Padang
    assert len(lost) <= (.08 if kind == "monuments" else .01) * len(rows), lost


def test_towers_have_their_published_height(buildings):
    tree, tops = buildings
    for name, lon, lat, height, _ in TOWERS:
        near = tree.query(shapely.Point(scene(lon, lat)[0]), predicate="dwithin", distance=35)
        assert abs(tops[near].max() - height) <= 8, f"{name}: {tops[near].max():.0f} m, should be {height} m"


def test_unfinished_towers_are_not_drawn_as_finished(buildings):
    tree, tops = buildings
    sites = np.reshape(json.loads((DEST / "sites" / "manifest.json").read_text())["replaces"], (-1, 2))
    drawn = tops.copy()
    drawn[tree.query(shapely.points(sites), predicate="intersects")[1]] = 0      # drawn as a building site instead
    tall = [n for n, x, y in UNFINISHED if drawn[tree.query(shapely.Point(x, y), predicate="intersects")].max(initial=0) > 100]
    assert not new("unfinished tower", tall)


def test_bus_stops_match_lta_survey():
    ours = {s[0]: s for s in json.loads((ROOT / "public" / "bus" / "bus.json").read_text())["stops"]}
    pairs = [(ours[c][3:7], (x, y)) for c, x, y in REF["bus_stops"] if c in ours]
    assert len(pairs) > .98 * len(REF["bus_stops"])
    stop, bay = (np.array([np.hypot(p[i] - x, p[i + 1] - y) for p, (x, y) in pairs]) for i in (0, 2))
    assert np.percentile(stop, 99) < 25, "surveyed position"
    assert np.percentile(bay, 95) < 25, "where the bus pulls up"


def test_land_and_sea_match_the_official_coast(land):  # noqa: F811
    """On a 500 m grid, away from the shore. Reclaimed land at Tuas, Changi Bay and Tekong that SLA has not
    mapped as finished makes up nearly all of the 2% allowed."""
    w, s, e, _, step = REF["land_grid"]
    known = [(x, s + i * step, c == "#") for i, row in enumerate(REF["land"]) for x, c in zip(range(w, e, step), row) if c != "?"]
    xy, dry = np.array([k[:2] for k in known]), np.array([k[2] for k in known])
    ours = shapely.contains(land, shapely.points(xy))
    # Johor, in the north, is land on our map too and not in the register
    lost = xy[dry & ~ours]
    extra = xy[~dry & ours & (xy[:, 1] < 8000)]
    assert len(lost) <= .002 * dry.sum(), lost.tolist()
    assert len(extra) <= .02 * dry.sum(), extra.tolist()
