"""Things stand free: not inside a building, and not on the asphalt. See "Space" in docs/STANDARDS.md."""
import sys

import pytest

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent / "city"))
from common import DEST  # noqa: E402
from space import Space, items  # noqa: E402

# Share of a part's items that may be more than a metre inside a (building, road). None: they belong there.
# These are what was found on 25 December 2026. Lower yours when you fix some, never raise it: a new part gets DEFAULT.
DEFAULT = (.001, .001)
LIMIT = {
    "roadside": (0, 0),       # lamps, signs and traffic lights of public/data/roadside
    "carparks": (0, None), "chargers": (0, 0), "erp": (0, None), "everyday": (0, 0), "exits": (0, 0), "furniture": (0, 0), "linkways": (0, None),
    "parked": (.018, None), "people": (0, None), "petrol": (0, .029), "piers": (0, .002), "planting": (0, 0), "shore": (0, 0),
    "sites": (.001, .001), "taxistands": (0, 0), "traffic": (0, None), "trees": (0, 0), "utilities": (0, 0), "walkways": (.001, None),
    # Labels, sounds, tracks and stations are not things in the way, or are the building themselves
    "cablecar": (None, None), "names": (None, None), "rail": (None, None), "sounds": (None, None), "stations": (None, None), "tanks": (None, .001),
    "mallfronts": (.006, .001),     # ION's canopy, and Tangs' roofs and tower, which are parts of the buildings themselves
    "tunnels": (None, None),        # doorways
}
MOST = 30_000               # a larger part is judged by an even sample


@pytest.fixture(scope="module")
def space():
    return Space()


@pytest.mark.parametrize("part", ["roadside", *sorted(p.parent.name for p in DEST.glob("*/manifest.json"))])
def test_stands_free(part, space):
    xy, _ = items(part)
    xy = xy[::max(1, -(-len(xy) // MOST))]
    if not len(xy):
        return
    slack = 1.5 / len(xy) + (.001 if len(xy) > MOST / 2 else 0)
    for what, find, limit in zip(("a building", "a road"), (space.built, space.road), LIMIT.get(part, DEFAULT)):
        if limit is None:
            continue
        bad = find(xy, -1)
        assert bad.mean() <= limit + slack, f"{bad.sum()} of {len(xy)} in {what}, such as {xy[bad][:3].round().tolist()}. List them all: python pipeline/city/space.py {part}"


# How many stand in the way on a cycling path, found on 26 December 2026. Lower yours when you fix some, never raise it. Roofs on posts, such as linkways, are left out.
IN_THE_WAY = {"roadside": 0, "trees": 2, "planting": 63, "furniture": 73, "everyday": 0, "sites": 97, "shopfronts": 15, "taxistands": 0, "exits": 3, "chargers": 0, "utilities": 0, "carparks": 0, "hawkers": 0, "doorsteps": 0}


@pytest.mark.parametrize("part", IN_THE_WAY)
def test_cycling_paths_are_clear(part, space):
    xy, _ = items(part)
    bad = space.cycling(xy)
    assert bad.sum() <= IN_THE_WAY[part], f"{bad.sum()} of {len(xy)} on a cycling path, {IN_THE_WAY[part]} before, such as {xy[bad][:3].round().tolist()}. List them all: python pipeline/city/space.py {part}"
