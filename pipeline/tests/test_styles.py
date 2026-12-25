import shapely

import build as B
import heights as H
import styles as S


def test_hdb_generation_follows_flat_model_then_year():
    assert S.hdb_style(H.HDB_HOME, 12, 1978, "New Generation") == S.HDB_SLAB
    assert S.hdb_style(H.HDB_HOME, 16, 1985, "Model A") == S.HDB_BLOCK
    assert S.hdb_style(H.HDB_HOME, 40, 2015, "Model A") == S.HDB_TOWER
    assert S.hdb_style(H.HDB_HOME, 25, 0, "") == S.HDB_TOWER
    assert S.hdb_style(H.HDB_HOME, 2, 1972, "Terrace") == S.HOUSE_ROW


def test_conserved_terraces_are_shophouses_and_mansions_are_not():
    args = dict(category=H.OFFICE, cls=None, levels=3, zone="COMMERCIAL", monument=False, material=None)
    assert S.other_style(**args, area=130, conserved=True, attached=True) == S.SHOPHOUSE
    assert S.other_style(**args, area=900, conserved=True, attached=False) == S.HERITAGE
    assert S.other_style(**args, area=900, conserved=False, attached=False) == S.OFFICE_GRID


def test_master_plan_zone_decides_only_when_it_can():
    assert S.zone_category("BUSINESS 2", False, None, 800) == H.INDUSTRIAL
    assert S.zone_category("RESIDENTIAL", True, None, 500) == H.LANDED
    assert S.zone_category("RESIDENTIAL", False, 20, 500) == H.CONDO
    assert S.zone_category("ROAD", False, None, 100) == H.OTHER


def test_colours_pack_and_unknown_is_zero():
    assert S.rgb565("#ffffff") == 0xffff and S.rgb565(None) == 0 and S.rgb565("#000000") > 0


def test_satellite_height_beats_a_guess_but_not_a_record():
    assert H.choose_height(H.OFFICE, 0, 0, 10, 0, 50)[2] == H.SRC_OSM_LEVELS
    assert H.choose_height(H.OFFICE, 0, 0, 0, 6, 50) == (50, 15, H.SRC_SATELLITE)
    assert H.choose_height(H.OFFICE, 0, 0, 0, 6, 0)[2] == H.SRC_NEIGHBOURS


def test_roads_stay_open_under_buildings():
    road = [(3, 10, False, shapely.LineString([(50, -50), (50, 50)]), "")]
    tall = dict(solids=[(shapely.box(0, 0, 100, 10), 0, 30)], height=30)
    canopy = dict(solids=[(shapely.box(0, 0, 100, 10), 0, 4)], height=4)
    clear = dict(solids=[(shapely.box(60, 0, 100, 10), 0, 30)], height=30)
    B.open_passages([tall, canopy, clear], road)
    walls = [g for g, base, _ in tall["solids"] if base < 3.5]
    assert len(walls) == 2 and not any(g.intersects(shapely.box(44, 0, 56, 10)) for g in walls)
    assert (tall["solids"][-1][1], tall["solids"][-1][2]) == (5.5, 30)
    assert canopy["solids"][0][1:] == (5, 6) and len(clear["solids"]) == 1
