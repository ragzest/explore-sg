import numpy as np
import pytest
import shapely

import build
import heights as H
from container import pack, unpack


def test_projection_is_metres_with_north_up():
    raffles, north = build.project(shapely.points([[103.8515, 1.2840], [103.8515, 1.2940]]))
    assert 28000 + raffles.x == pytest.approx(29900, abs=150)   # SVY21 easting of Raffles Place
    assert north.y - raffles.y == pytest.approx(1105.7, abs=2)  # 0.01 degree of latitude


def test_container_round_trip():
    meta, s = unpack(pack({"a": ("u1", [1, 2, 3]), "b": ("i2", [-5, 9])}, {"v": 1}))
    assert meta == {"v": 1}
    assert s["a"].tolist() == [1, 2, 3] and s["b"].tolist() == [-5, 9]


def test_known_heights_beat_estimates():
    m, levels, src = H.choose_height(H.HDB_HOME, 25, 10, 3, 4)
    assert (levels, src) == (25, H.SRC_HDB) and 70 < m < 80
    assert H.choose_height(H.OFFICE, None, 193, 55, 4) == (193, 55, H.SRC_OSM_HEIGHT)
    assert H.choose_height(H.OFFICE, None, None, None, 7.4)[1:] == (7, H.SRC_NEIGHBOURS)
    assert H.choose_height(H.OFFICE, None, None, None, None)[2] == H.SRC_TYPE


def test_a_small_hut_has_one_storey():
    assert 2.5 <= H.hut_height(8) < H.hut_height(H.HUT_M2 - 1) < 3.5


def test_no_lone_hut_is_a_tower():
    import huts
    assert huts.lower(write=False) == 0, "run python pipeline/huts.py after a tile rebuild"


def test_no_landed_house_hides_between_hdb_blocks():
    import precinct
    assert precinct.sort(write=False) == 0, "run python pipeline/precinct.py after a tile rebuild"


def test_bad_heights_are_clamped():
    assert H.choose_height(H.OFFICE, None, 9000, None, None)[0] == 320
    assert H.choose_height(H.SHELTER, None, 1, None, None)[0] == 2.5


def test_categories():
    assert H.categorise("house", None, None, None, 100) == H.LANDED
    assert H.categorise(None, None, "residential", 20, 300) == H.CONDO
    assert H.categorise(None, None, None, None, 300) == H.OTHER


def test_shapes_quantise_and_drop_slivers():
    s = build.Shapes((0, 0), 10)
    assert s.add([np.array([[0, 0], [10, 0], [10, 10], [0, 10]])], kind=1)
    assert not s.add([np.array([[0, 0], [.01, 0], [0, .01]])], kind=1)
    assert s.counts == [4] and s.xy[0].max() == 100


def test_street_names_expand():
    assert build.title("ANG MO KIO AVE 10") == "Ang Mo Kio Avenue 10"
    assert build.title("ST. GEORGE'S RD") == "St. George's Road"


def test_street_codes_use_votes_then_block_sets():
    footprints = [("1", "AA"), ("2", "AA"), ("101A", "BB"), ("101B", "BB"), ("7", "CC")]
    table = [("1", "Old Road"), ("2", "Old Road"), ("101A", "New Walk"), ("101B", "New Walk"), ("7", "X Road"), ("7", "Y Road")]
    votes = {"AA": build.collections.Counter({"Old Road": 5, "Stray Road": 1})}
    out = build.street_codes(footprints, table, votes)
    assert out == {"AA": "Old Road", "BB": "New Walk"}   # CC could be either street, so it stays unnamed
