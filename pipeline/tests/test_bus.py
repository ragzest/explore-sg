import numpy as np
import pytest
import shapely

pytest.importorskip("pyarrow")
import bus


def road(id, a, b, pts, **more):
    r = dict(id=id, subtype="road", road_flags=None, access_restrictions=None, prohibited_transitions=None,
             connectors=[dict(connector_id=a, at=0.0), dict(connector_id=b, at=1.0)], **{"class": "primary"})
    return {**r, **more}, shapely.LineString(pts)


ONE_WAY = [dict(access_type="denied", between=None, when=dict(heading="backward"))]


def network(ban=False, one_way=False):
    """A square: a short way A-B-C, and a longer way A-D-E-C."""
    turn = [dict(sequence=[dict(connector_id="B", segment_id="bc")], final_heading="forward", when=dict(heading="forward"), between=None)]
    rows = [road("sa", "S", "A", [(-100, 0), (0, 0)]),
            road("ab", "A", "B", [(0, 0), (100, 0)], prohibited_transitions=turn if ban else None),
            road("bc", "B", "C", [(100, 0), (100, 100)]),
            road("ad", "A", "D", [(0, 0), (0, 200)]), road("de", "D", "E", [(0, 200), (100, 200)]),
            road("ec", "E", "C", [(100, 200), (100, 100)]),
            road("cz", "C", "Z", [(100, 100), (200, 100)], access_restrictions=ONE_WAY if one_way else None)]
    return bus.Roads([r for r, _ in rows], [g for _, g in rows])


def index(roads, seg, fwd=True):
    return next(i for i in range(len(roads.seg)) if roads.seg[i] == seg and roads.fwd[i] == fwd)


def metres(roads, strict=True):
    a, z = index(roads, "sa"), index(roads, "cz")
    return roads.search(roads.cost, a, 50, [(z, 50)], 1e5, strict)[z, 50][1]


def test_takes_the_short_way():
    assert metres(network()) == pytest.approx(50 + 100 + 100 + 50)


def test_respects_a_turn_ban_unless_relaxed():
    assert metres(network(ban=True)) == pytest.approx(50 + 200 + 100 + 100 + 50)
    assert metres(network(ban=True), strict=False) == pytest.approx(300)


def test_one_way_street_has_one_direction():
    r = network(one_way=True)
    assert [r.fwd[i] for i in range(len(r.seg)) if r.seg[i] == "cz"] == [True]


def test_stop_is_boarded_from_the_left():
    r = network()
    best = r.near(shapely.Point(50, 6), r.cost)[0]   # north of an east-west road: buses here head east
    assert (r.seg[best[1]], r.fwd[best[1]]) == ("ab", True)


def test_guide_line_wins_over_the_short_way():
    r = network()
    line = shapely.LineString([(-100, 0), (0, 0), (0, 200), (100, 200), (100, 100), (200, 100)])
    a, z = index(r, "sa"), index(r, "cz")
    assert r.search(r.guided(line), a, 50, [(z, 50)], 1e5)[z, 50][1] == pytest.approx(500)


def test_level_counts_only_the_part_on_the_bridge():
    r = dict(level_rules=[dict(value=2, between=[0.5, 1])], road_flags=[dict(values=["is_bridge"], between=[0.2, 1])])
    assert [bus.level(r, at) for at in (0.1, 0.3, 0.8)] == [0, 1, 2]
    near = lambda got: [(round(at, 6), up) for at, up in got]
    assert near(bus.heights(r, 0, 1, 100, True)) == [(0, 0), (20, 1), (50, 2)]
    assert near(bus.heights(r, .1, .6, 100, False)) == [(0, 2), (10, 1), (40, 0)]


def test_a_bridge_of_two_points_stays_a_bridge():
    pts = np.array([[0, 0], [100, 0], [100, 0], [150, 0], [150, 0], [300, 0]], float)
    got, _ = bus.pack_shapes([(pts, [(10, "", up) for up in (0, 0, 1, 1, 0, 0)])])
    assert got["leg_n"][1] == [4]
    assert got["leg_level"][1] == [0, 0, 1, 0]        # each point has the level of the road that leads to it


def test_shapes_round_trip():
    s, names = bus.pack_shapes([(np.array([(0.0, 0.0), (10.0, 0.0), (10.0, 7.5)]), [(9, "A", 0), (9, "A", 0), (12, "B", 1)])])
    assert [names[i] for i in s["leg_road"][1]] == ["A", "A", "B"]
    assert list(s["leg_start"][1]) == [0, 0] and s["leg_n"][1] == [3] and s["leg_width"][1] == [90, 90, 120]
    assert (np.cumsum(np.reshape(s["leg_step"][1], (-1, 2)), axis=0)[-1] * bus.SCALE).tolist() == [10, 7.5]
