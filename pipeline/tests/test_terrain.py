import json

import numpy as np
import shapely

import terrain as T
from build import project
from config import OUT, TERRAIN_BOX, TERRAIN_M
from container import unpack


def heights():
    _, s = unpack((OUT / "terrain.bin").read_bytes())
    x0, y1, step, w, h = s["grid"].tolist()
    assert (x0, y1, step) == (TERRAIN_BOX[0], TERRAIN_BOX[3], TERRAIN_M)
    grid = np.cumsum(s["h_delta"].reshape(h, w).astype(int), axis=1) / 10
    return grid, lambda x, y, r: grid[max(0, round((y1 - y - r) / step)):round((y1 - y + r) / step) + 1,
                                      round((x - r - x0) / step):round((x + r - x0) / step) + 1]


def test_published_hills_match_surveyed_heights():
    grid, near = heights()
    assert 155 < grid.max() < 170                       # Bukit Timah Hill is 163.6 m
    top = project(shapely.points([[103.7764, 1.3547]]))[0]
    assert 155 < near(top.x, top.y, 150).max()          # and it is where it should be
    marks = {l["id"]: l for l in json.loads((OUT / "index.json").read_text())["landmarks"]}
    assert near(marks["mbs"]["x"], marks["mbs"]["y"], 120).max() < 12
    assert grid[0].max() == 0 and grid[:, 0].max() == 0  # the grid ends in the sea


def test_nearly_flat_blocks_become_exactly_bilinear():
    rng = np.random.default_rng(1)
    h = np.zeros((T.H, T.W))
    h[:9, :9] = 5 + rng.uniform(-.1, .1, (9, 9))
    h[20, 20] = 30
    out, flat = T.settle(h, np.zeros(h.shape, bool))
    assert flat[0, 0] == 1 and flat[5, 5] == 0 and flat[4, 4] == 0
    assert np.abs(out - h).max() <= 1
    assert np.isclose(out[2, 2], (out[0, 0] + out[0, 4] + out[4, 0] + out[4, 4]) / 4)


def test_contours_shape_the_surface():
    land = np.zeros((T.H, T.W), bool)
    land[100:141, 100:141] = True
    a = np.linspace(0, 2 * np.pi, 60)
    cx, cy = T.X0 + 120 * TERRAIN_M, T.Y1 - 120 * TERRAIN_M
    ring = np.column_stack([cx + 500 * np.cos(a), cy + 500 * np.sin(a)])
    h = T.solve(land, np.full(land.shape, 26.), land * .05, [(20, ring)])
    assert abs(h[120, 120 + 8] - 20) < 2.5 and h[120, 120] > 20 and h[50, 50] == 0


def test_still_water_lies_flat():
    _, ov = unpack((OUT / "overview.bin").read_bytes())
    grid, _ = heights()
    lakes = [p for p in T.still(ov) if p.area > 5000]
    assert len(lakes) > 100
    slope = []
    for p in lakes:
        c = np.vstack([T.densify(shapely.get_coordinates(r), 20) for r in shapely.get_rings(p)])
        z = T.ndi.map_coordinates(grid, [(T.Y1 - c[:, 1]) / TERRAIN_M, (c[:, 0] - T.X0) / TERRAIN_M], order=1)
        slope.append(np.ptp(z))
    assert np.mean(np.array(slope) < .3) > .8           # the rest share a 60 m cell with a higher lake, across a dam, or with the sea
    assert max(slope) < 8
    quarry = project(shapely.points([[103.7750, 1.3576]]))[0]
    assert slope[int(np.argmin([p.distance(quarry) for p in lakes]))] < .1
