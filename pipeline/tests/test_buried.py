import json

import numpy as np
import pytest
import shapely

from buried import buried, outlines, sound
from config import OUT, TILE_M
from container import unpack


@pytest.mark.parametrize("tags, hidden", [({"tunnel": "culvert"}, True), ({"tunnel": "yes"}, True), ({"covered": "yes"}, True), ({}, False), ({"tunnel": "no"}, False)])
def test_knows_a_pipe_from_an_open_canal(tags, hidden):
    assert buried(dict(source_tags=list(tags.items()))) == hidden


def test_takes_a_crossed_outline_apart():
    parts = sound([np.array([[0, 0], [10, 0], [0, 10], [10, 10]])])
    assert len(parts) == 2 and all(p.is_valid for p in parts)
    assert sound([np.array([[0, 0], [10, 0], [10, 10]])]) is None


def test_no_outline_of_the_whole_island_crosses_itself():
    _, s = unpack((OUT / "overview.bin").read_bytes())
    crossed = [k for k, r in zip(s["a_kind"].tolist(), outlines(s, 1, np.zeros(2))) if not shapely.Polygon(r[0], r[1:]).is_valid]
    assert not crossed


def test_nothing_is_drawn_as_water_over_a_known_pipe():
    """A covered canal off Boundary Road in Serangoon."""
    tiles = json.loads((OUT / "index.json").read_text())["tiles"]
    i = next(i for i, t in enumerate(tiles) if t[:2] == [2, -1])
    s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
    near = shapely.Point(4250, -495).buffer(3)
    for scale, o, d in ((.1, np.array([2.5, -.5]) * TILE_M, s), (1, np.zeros(2), unpack((OUT / "overview.bin").read_bytes())[1])):
        assert not any(k == 5 and shapely.Polygon(r[0], r[1:]).buffer(0).intersects(near) for k, r in zip(d["a_kind"].tolist(), outlines(d, scale, o)))
