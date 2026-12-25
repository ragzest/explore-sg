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
    "roadside": (.006, .182),       # lamps, signs and traffic lights of public/data/roadside
    "carparks": (.022, None), "chargers": (0, .054), "erp": (0, None), "exits": (.013, .086), "furniture": (0, .058), "linkways": (0, None),
    "parked": (.018, None), "people": (0, None), "petrol": (0, .029), "piers": (.0016, .0035), "planting": (0, .003), "shore": (.002, .001),
    "sites": (.001, .017), "taxistands": (.168, .065), "traffic": (0, None), "trees": (0, .005), "utilities": (0, .019), "walkways": (.001, None),
    # Labels, sounds, tracks and stations are not things in the way, or are the building themselves
    "cablecar": (None, None), "names": (None, None), "rail": (None, None), "sounds": (None, None), "stations": (None, None), "tanks": (None, .001),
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
