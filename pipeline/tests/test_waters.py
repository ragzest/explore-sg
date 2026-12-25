import numpy as np
import shapely

from config import OUT
from container import unpack
from waters import Grid, hull_of, published, resample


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


def test_the_river_is_level_and_boats_fit_under_its_bridges():
    from decks import Ground
    g, land = published()["marina"], Ground()
    r, c = np.nonzero(g.m > 0)
    height = land.at(np.column_stack([g.x0 + c * g.cell, g.y1 - r * g.cell]))
    assert height.max() < .55 and np.mean(height > .45) > .98   # it dips a little where the barrage meets the sea
    _, s = unpack((OUT / "decks.bin").read_bytes())
    xy, on_bridge = s["d_xy"].reshape(-1, 2) / 10, np.repeat(s["d_open"], s["d_n"]) == 1
    over = on_bridge & (g.at(xy) > 0)
    assert over.sum() > 100
    assert (s["d_lift"][over] / 100).min() > 5


def test_other_boats_and_ships_stay_in_their_waters():
    import json
    d, grids = json.loads((OUT / "waters.json").read_text()), published()
    area = {r["id"]: r["area"] for r in d["routes"]}
    for lane in d["lanes"]:
        p = np.array(lane["line"]).reshape(-1, 2) / 10
        assert np.hypot(*(p[0] - p[-1])) < .1
        assert grids[area[lane["id"]]].at(resample(p, 2)).min() > (1.8 if lane["boat"] == "bumboat" else 2.7)
    ships = [hull_of(s) for s in d["ships"]]
    assert min(a.distance(b) for i, a in enumerate(ships) for b in ships[:i]) > 30


def test_pillars_of_bridges_and_viaducts_stand_clear_of_boats():
    import json
    from waters import pillars
    d, grids = json.loads((OUT / "waters.json").read_text()), published()
    feet = pillars()
    spots = np.array([p.centroid.coords[0] for p in shapely.get_parts(feet)])
    assert len(spots) > 1000
    for g in grids.values():
        assert g.at(spots).max() <= 0
    near = shapely.STRtree(shapely.get_parts(feet))
    for r in d["routes"]:
        line = shapely.LineString(np.array(r["line"], float).reshape(-1, 2) / 2)
        assert not len(near.query(line.buffer(1.9 if r["boat"] == "bumboat" else 2.8), predicate="intersects")), r["id"]
    for lane in d["lanes"]:
        line = shapely.LineString(np.array(lane["line"]).reshape(-1, 2) / 10)
        assert not len(near.query(line.buffer(1.8 if lane["boat"] == "bumboat" else 2.7), predicate="intersects")), lane["id"]


def test_decks_can_be_made_again_without_drifting():
    from waters import unbridged
    open_, now = unbridged()["marina"], published()["marina"]
    assert ((now.m > 0) & (open_.m <= 0)).sum() == 0      # piers only ever take water away
    assert ((open_.m > 0) & (now.m <= 0)).sum() > 50
