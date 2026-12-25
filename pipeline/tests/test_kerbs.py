import shapely

import heights as H
import kerbs
import overlaps as O
import styles as S

ROAD = shapely.box(0, 0, 10, 100)


def solid(x0, x1, cat=H.OTHER, top=7.4, y1=10):
    return O.Solid(shapely.box(x0, 0, x1, y1), 0, top, 0, dict(b_style=S.PLAIN, b_cat=cat, b_roof=0), 0, 0)


def test_mapped_bus_shelter_goes():
    assert kerbs.settle(solid(-3, 0), {}, None, [shapely.Point(-2, 4)]) == []


def test_named_building_at_a_stop_stays():
    o = solid(-3, 0)
    assert kerbs.settle(o, {"n": "Kiosk"}, None, [shapely.Point(-2, 4)]) == [o]


def test_small_box_becomes_open_roof_behind_the_kerb():
    (o,) = kerbs.settle(solid(-3, 2), {}, ROAD, [])
    assert o.look["b_style"] == S.CANOPY and o.top == kerbs.ROOF_M and not o.g.intersects(ROAD)


def test_house_is_cut_back_and_stays_a_house():
    (o,) = kerbs.settle(solid(-12, 2, H.LANDED), {}, ROAD, [])
    assert o.look["b_style"] == S.PLAIN and o.top == 7.4 and 116 < o.g.area < 121


def test_box_in_the_middle_of_the_road_goes_but_a_large_building_stays():
    assert kerbs.settle(solid(3, 6), {}, ROAD, []) == []
    big = solid(0, 10, y1=90)
    assert kerbs.settle(big, {}, ROAD, []) == [big]


def test_piece_over_the_lane_comes_down_but_a_bridge_stays():
    lane, near = (lambda k: ROAD), {0: [ROAD]}
    piece, bridge = O.Solid(shapely.box(1, 0, 6, 5), 5, 6, 5, {}, 0, 0), O.Solid(shapely.box(-5, 0, 15, 5), 5, 6, 5, {}, 0, 0)
    assert kerbs.grounded([piece], [{}], near, lane)[0].base == 0
    assert not kerbs.grounded([bridge], [{}], near, lane)


def test_upper_floors_stand_on_the_podium():
    tower, podium = O.Solid(shapely.box(20, 0, 40, 20), 19.8, 43, 19.8, {}, 0, 0), O.Solid(shapely.box(20, 0, 50, 20), 0, 10, 0, {}, 0, 1)
    assert kerbs.grounded([tower, podium], [{}], {}, None)[0].base == 10
    assert kerbs.grounded([tower], [{}], {}, None)[0].base == 0
