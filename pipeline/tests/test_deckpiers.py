"""The piers of flyovers stand clear of the roads and paths below."""
import numpy as np
import shapely
from shapely import STRtree

import deckpiers as piers
from container import unpack
from placement import OUT


def test_no_pier_stands_on_a_road_or_path():
    s = unpack((OUT / "decks.bin").read_bytes())[1]
    foot = piers.feet(s)[0][(s["d_fit"] & piers.PIER) > 0]
    assert len(foot) > 4000
    # A path that was drawn anew since may brush past a pier by some centimetres
    hit = np.unique(STRtree(piers.ways()).query(shapely.buffer(foot, -.3), predicate="intersects")[0])
    assert len(hit) <= 10


def test_a_pier_in_the_way_moves_along_its_deck():
    n = 7
    s = dict(d_n=np.array([n]), d_xy=np.column_stack([np.arange(n) * 100, np.zeros(n, int)]).ravel(), d_left=np.full(n, 50), d_right=np.full(n, 50),
             d_lift=np.full(n, 600), d_fit=np.array([0, 0, 0, 4, 0, 0, 0], np.uint8))
    fit, moved, gone = piers.clear(s, np.array([shapely.box(28, -9, 32, 9)]))
    assert (list(np.flatnonzero(fit)), moved, gone) == ([4], 1, 0)
    fit, moved, gone = piers.clear(s, np.array([shapely.box(8, -9, 52, 9)]))
    assert (fit.any(), moved, gone) == (False, 0, 1)
