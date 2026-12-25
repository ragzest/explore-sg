import numpy as np
import shapely

import roadside
import streets


def test_strips_follow_the_widths():
    xy = np.array([[0, 0], [10, 0], [20, 0]], float)
    quads = streets.strips(xy, np.full(3, 3.0), np.full(3, 2.0))
    assert shapely.area(quads).tolist() == [50, 50]
    assert shapely.bounds(quads)[0].tolist() == [0, -2, 10, 3]


def test_traffic_keeps_left():
    rows = [dict(oneway=False), dict(oneway=True)]
    way = np.array([[0, 1.0]] * 3)              # both roads are drawn northwards
    foot = np.zeros((3, 2))
    xy = np.array([[-3, 0], [3, 0], [3, 0]], float)
    got = roadside.lefthand(rows, np.array([0, 0, 1]), way, foot, xy)
    assert got[:, 1].tolist() == [1, -1, 1]     # west side goes north, east side south, one-way always north


def test_groups_share_a_number():
    g = roadside.groups(np.array([[0, 0], [0.3, 0], [9, 9]], float), 0.5)
    assert g[0] == g[1] != g[2]
