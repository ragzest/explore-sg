"""Everything that moves keeps to where it can go, and every building stands properly. See pipeline/placement.py and docs/CHECKS.md."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from placement import CHECKS, run  # noqa: E402

# How many each check found on 25 December 2026. Lower yours when you fix some, never raise it.
MOST = {
    "roads-walls": 0,
    "roads-asphalt": 23,
    "roads-blocked": 0,
    "paths-walls": 0,
    "paths-water": 6,
    "riders-water": 10,          # mostly water drawn over a road or path
    "trips-deck": 2,           # 4 m each, at the end of a bridge
    "riders-road": 9040,       # points of 5 m, of more than a million
    "traffic-stale": 0,
    "traffic-walls": 774,
    "traffic-road": 1152,      # ramps and covered streets count as road since 26 December
    "paint-road": 16,
    "kerbs-walls": 0,
    "buses-walls": 26,        # pieces of 4 m on the line the bus drives, not stretches of the middle of the road
    "buses-road": 1176,        # the same, and ramps count as road
    "stops": 0,
    "stops-red": 1,            # no room beside the path there
    "red-water": 0,
    "people-walls": 0,
    "people-water": 0,
    "people-road": 22,
    "boats": 0,
    "lots-walls": 34,
    "lots-lots": 12,
    "lots-lanes": 0,
    "floating": 218,
    "doubled": 202,
}


@pytest.mark.parametrize("name", CHECKS)
def test_placement(name):
    found = run(name)
    assert len(found) <= MOST[name], f"{len(found)} {CHECKS[name][0]}, {MOST[name]} before. The worst: {found[:3].round().tolist()}. List them: python pipeline/placement.py {name} 40"
