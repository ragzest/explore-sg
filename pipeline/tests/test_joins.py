import numpy as np

import joins
from nav import BIKE

FLAGS = BIKE | 4 | 8


def path(a, b, p, cls=7, up=0):
    p = np.array(p, float)
    return dict(a=np.int64(a), b=np.int64(b), p=p, cls=cls, flags=FLAGS, level=0, up=np.full(len(p), up, float), leap=False, deep=False,
                len=float(np.hypot(*np.diff(p, axis=0).T).sum()))


def ends(*edges):
    return [(i, b, j, round(s)) for i, b, j, s, _ in joins.wanted(list(edges))[0]]


ACROSS = path(3, 4, [[-50, 40], [50, 40]])


def test_path_that_stops_short_is_joined():
    assert (0, 1, 1, 50) in ends(path(1, 2, [[0, 0], [0, 33]]), ACROSS)


def test_no_link_to_the_side_across_the_grass():
    assert not [e for e in ends(path(1, 2, [[-30, 32], [0, 32]]), ACROSS) if e[0] == 0 and e[1] == 1]


def test_no_link_to_what_is_reached_anyway():
    assert ends(path(1, 2, [[0, 0], [0, 33]]), path(1, 3, [[0, 0], [-50, 40]]), ACROSS) == []


def test_no_link_from_the_ground_to_a_bridge():
    assert ends(path(1, 2, [[0, 0], [0, 33]]), {**ACROSS, "up": np.full(2, 5.)}) == []


def test_public_roads_are_not_cut():
    assert ends(path(1, 2, [[0, 0], [0, 33]]), {**ACROSS, "cls": 5}) == []


def test_cut_keeps_length_width_and_ends():
    v = np.array([[0, 0, .9, 0], [10, 0, .5, 0], [10, 10, .9, 0]])
    a, b = joins.cut(v, 5)
    assert a.tolist() == [[0, 0, .9, 0], [5, 0, .7, 0]] and b.tolist() == [[5, 0, .7, 0], [10, 0, .5, 0], [10, 10, .9, 0]]
