import numpy as np
import shapely
from shapely.strtree import STRtree

import decks


def test_widths_measure_to_the_kerb_on_each_side():
    xy = np.column_stack([np.arange(0, 100, 10.0), np.zeros(10)])
    kerbs = np.array([shapely.LineString([(-5, 4), (100, 4)]), shapely.LineString([(-5, -6), (100, -6)])], object)
    left, right = decks.widths(xy, STRtree(kerbs), fallback=10, most=12)
    assert np.allclose(left, 4) and np.allclose(right, 6)


def test_widths_fall_back_without_a_kerb():
    xy = np.column_stack([np.arange(0, 100, 10.0), np.zeros(10)])
    left, right = decks.widths(xy, STRtree(np.array([shapely.LineString([(0, 90), (9, 90)])], object)), fallback=10, most=12)
    assert np.allclose(left, 5) and np.allclose(right, 5)


def test_parapets_stay_clear_of_a_neighbouring_deck():
    xy = np.column_stack([np.arange(0, 60, 10.0), np.zeros(6)])
    p = dict(bridge=False, level=0, cls=2, width=8, tunnel=False)
    row = lambda y: (p, xy + [0, y], np.full(6, 6.0), np.full(6, 4.0), np.full(6, 4.0))
    decks.pieces, keep = lambda: [dict(p, geom=shapely.LineString([(500, 500), (600, 500)]))], decks.pieces
    try:
        (a, *_), (b, *_) = decks.fittings([row(0), row(8)])
        (_, _, left, right), (_, _, _, other) = decks.fittings([row(0), row(11)])
    finally:
        decks.pieces = keep
    assert (a == 2).all() and (b == 1).all()   # the shared edge between them is open
    assert np.allclose(left, 1.25) and np.allclose(other, 1.25) and (right == 0).all()   # each builds half of a median 3 m wide
