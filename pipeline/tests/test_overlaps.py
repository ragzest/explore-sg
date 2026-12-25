"""Building parts that would flicker: two walls or roofs in one plane."""
import json

import shapely

import heights as H
import overlaps as O
import styles as S
from config import OUT, TILE_M

LOOK = dict(b_style=S.OFFICE_GLASS, b_roof=0, b_src=2, b_ground=0)


def solid(box, base, top, key, order, **look):
    return O.Solid(shapely.box(*box), base, top, base, LOOK | look, key, order)


def settle(*solids):
    live, found, left, inside = O.settle(list(solids), O.NEAR_M, .1)
    assert left == 0
    return live, found, inside


def test_a_tower_takes_its_corner_out_of_the_podium():
    live, found, _ = settle(solid((0, 0, 40, 40), 0, 10, 1, 0), solid((0, 0, 15, 15), 0, 80, 1, 1))
    assert found == 1 and sorted((o.top, o.g.area) for o in live) == [(10, 40 * 40 - 15 * 15), (80, 15 * 15)]


def test_a_part_that_starts_below_the_roof_stands_on_it():
    live, *_ = settle(solid((0, 0, 40, 40), 0, 14, 1, 0), solid((0, 0, 15, 40), 13, 24, 1, 1))
    assert sorted((o.base, o.top, o.g.area) for o in live) == [(0, 13, 600), (0, 14, 1000), (13, 24, 600)]


def test_a_tower_clear_of_the_edge_is_left_alone():
    assert settle(solid((0, 0, 40, 40), 0, 10, 1, 0), solid((5, 5, 15, 15), 0, 80, 1, 1))[1] == 0


def test_a_building_mapped_twice_keeps_both_entries():
    live, _, inside = settle(solid((0, 0, 40, 40), 0, 30, 1, 0), solid((0, 0, 40, 40), 0, 30, 2, 1))
    assert inside == 1 and {o.key for o in live} == {1, 2}
    big, small = sorted(live, key=lambda o: -o.g.area)
    assert big.g.buffer(-.1).contains(small.g) and small.top < big.top - 1


def test_nothing_in_the_city_flickers():
    """If this fails, run pipeline/overlaps.py, and then the steps listed in docs/DATA.md."""
    solids = []
    for i, (tx, ty, *_) in enumerate(json.loads((OUT / "index.json").read_text())["tiles"]):
        s = O.unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        solids += O.read(s, 10, ((tx + .5) * TILE_M, (ty + .5) * TILE_M), lambda k, s=s, i=i: (i, int(s["b_id"][k])), len(solids), True)
    fit = [o for o in solids if o.look["b_roof"] < S.SHAPED["dome"]]
    assert O.settle(fit, O.NEAR_M, .1)[1] == 0


def test_old_outline_gives_way_to_the_hdb_block():
    look = lambda src: dict(b_src=src, b_roof=0)
    block = O.Solid(shapely.box(0, 0, 50, 12), 0, 40, 0, look(H.SRC_HDB), 0, 0)
    old, neighbour = O.Solid(shapely.box(5, 2, 55, 14), 0, 47, 0, look(H.SRC_TYPE), 1, 1), O.Solid(shapely.box(48, 0, 90, 12), 0, 9, 0, look(H.SRC_TYPE), 2, 2)
    podium = O.Solid(shapely.box(-10, -10, 90, 40), 0, 10, 0, look(H.SRC_TYPE), 3, 3)
    left = O.new_blocks([block, old, neighbour, podium], .1)
    assert left[1] == [] and 3 not in left and abs(left[2][0].g.area - 40 * 12) < 5
