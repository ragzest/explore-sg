import numpy as np
import shapely

from waters import Grid


def pond():
    """A 400 m pond cut in two by a pier one metre wide."""
    pier = shapely.box(199, 0, 200, 400)
    return Grid((0, 0, 400, 400), 10).fill(shapely.box(0, 0, 400, 400), [pier], [(100, 200)]), pier


def test_thin_obstacles_are_never_lost_between_nodes():
    g, pier = pond()
    r = np.random.default_rng(1)
    p = r.uniform(5, 395, (20000, 2))
    clear, real = g.at(p), shapely.distance(shapely.points(p), pier)
    assert clear.max() > 80
    assert (clear <= np.maximum(real, 0) + 1e-6).all()


def test_water_cut_off_from_the_seed_is_dropped():
    g, _ = pond()
    assert g.at([100, 200])[0] > 50
    assert g.at([300, 200])[0] <= 0


def test_paths_go_round_obstacles():
    wall = shapely.box(195, 0, 205, 300)
    g = Grid((0, 0, 400, 400), 10).fill(shapely.box(0, 0, 400, 400), [wall], [(100, 200)])
    line = shapely.LineString(g.path((100, 100), (300, 100), 20))
    assert line.distance(wall) > 10
    assert line.length > 400
