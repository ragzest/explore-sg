"""Everything that moves keeps to where it can go, and every building stands properly. See pipeline/placement.py and docs/CHECKS.md."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from placement import CHECKS, run  # noqa: E402

# How many each check found on 25 December 2026. Lower yours when you fix some, never raise it.
MOST = {
    "roads-walls": 0,
    "roads-asphalt": 2036,
    "roads-blocked": 0,
    "paths-walls": 0,
    "paths-water": 7,
    "riders-water": 10,          # mostly water drawn over a road or path
    "trips-deck": 2,           # 4 m each, at the end of a bridge
    "riders-road": 9131,       # points of 5 m, of more than a million
    "traffic-stale": 0,
    "traffic-walls": 796,
    "traffic-road": 7012,
    "buses-walls": 27,        # pieces of 4 m on the line the bus drives, not stretches of the middle of the road
    "buses-road": 7720,        # the same
    "stops": 0,
    "stops-red": 7,            # no room beside the path there
    "people-walls": 0,
    "people-water": 0,
    "people-road": 24,
    "boats": 0,
    "lots-walls": 34,
    "lots-lots": 12,
    "lots-lanes": 0,
    "floating": 218,
    "doubled": 203,
}


@pytest.mark.parametrize("name", CHECKS)
def test_placement(name):
    found = run(name)
    assert len(found) <= MOST[name], f"{len(found)} {CHECKS[name][0]}, {MOST[name]} before. The worst: {found[:3].round().tolist()}. List them: python pipeline/placement.py {name} 40"
