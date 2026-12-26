"""Two sides of a road, mapped as two lines, keep a median between them."""
import shapely

import roads


def side(xy, **more):
    return dict(geom=shapely.LineString(xy), cls=4, width=9, oneway=True, link=False, tunnel=False, bridge=False, name="Tengah Park Avenue", level=0) | more


def test_carriageways_leave_room_for_a_median(monkeypatch):
    # Northbound on the left, southbound 9.8 m to its right, a street across both, and a wider pair that needs no change
    ps = [side([(0, 0), (0, 200)]), side([(9.8, 200), (9.8, 0)]), side([(-50, 100), (50, 100)], oneway=False, name="Cross Street", width=6.5, cls=5),
          side([(100, 0), (100, 200)], name="Wide Road"), side([(115, 200), (115, 0)], name="Wide Road")]
    w = roads.apart(ps)
    assert abs(w[0] - 8.2) < .01 and abs(w[1] - 8.2) < .01 and list(w[2:]) == [6.5, 9, 9]
    monkeypatch.setattr(roads, "pieces", lambda: [p | dict(usual=float(v)) for p, v in zip(ps, w)])
    found = shapely.union_all(roads.medians(shapely.STRtree([shapely.LineString([(500, 0), (501, 0)])])))
    assert found.contains(shapely.Point(4.9, 50)) and found.contains(shapely.Point(4.9, 150))
    assert not found.intersects(shapely.box(-20, 96, 30, 104))        # open where the street crosses
    assert not found.intersects(shapely.union_all([shapely.buffer(ps[i]["geom"], 4) for i in (0, 1)]))


def test_never_narrower_than_two_lanes():
    assert min(roads.apart([side([(0, 0), (0, 100)]), side([(5, 100), (5, 0)])])) == roads.LEAST
