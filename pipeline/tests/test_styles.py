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


def test_flat_types_come_from_the_property_record():
    mix = S.flat_mix({"3room_sold": "138", "4room_sold": "1", "2room_sold": "1", "5room_sold": "2", "1room_rental": ""})
    assert mix == [1, 138, 1, 2, 0] and S.main_flat(mix) == 2 and S.main_flat([0] * 5) == 0
    assert S.homes_per_floor(142, 16) == 9 and S.homes_per_floor(0, 5) == 0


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


def test_footbridge_pieces_inside_a_carriageway_are_lifted():
    road = [(1, 20, False, shapely.LineString([(0, 0), (200, 0)]), "")]
    piece = dict(solids=[(shapely.box(50, 2, 55, 6), 0, 7)], height=7)
    beside = dict(solids=[(shapely.box(50, 11, 55, 15), 0, 7)], height=7)
    B.open_passages([piece, beside], road)
    assert piece["solids"][0][1] == 5 and beside["solids"][0][1] == 0


def test_mapped_domes_leave_their_walls_below():
    drum = shapely.Point(0, 0).buffer(5)
    walls, dome = B.roofed(drum, 10, 30, "onion", 12, "#EFC68D")
    assert walls[1:4] == (10, 18, 1) and dome[1:4] == (18, 30, S.ONION) and dome[4]
    assert B.roofed(drum, 0, 30, None, None, None) == [(drum, 0, 30, 0, 0)]
    assert len(B.roofed(drum, 18, 30, "onion", 12, None)) == 1
