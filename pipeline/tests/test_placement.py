"""Everything that moves keeps to where it can go, and every building stands properly. See pipeline/placement.py and docs/CHECKS.md."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from placement import CHECKS, run  # noqa: E402

# How many each check found on 25 December 2026. Lower yours when you fix some, never raise it.
MOST = {
    "roads-walls": 3,
    "roads-asphalt": 3990,
    "roads-blocked": 0,
    "paths-walls": 0,
    "paths-water": 7,
    "riders-water": 43,          # 17 are stairs of footbridges that touch a road, the others are water drawn over a road or path
    "traffic-stale": 0,
    "traffic-walls": 1178,
    "traffic-road": 7745,
    "buses-walls": 110,        # pieces of 4 m on the line the bus drives, not stretches of the middle of the road
    "buses-road": 8293,        # the same
    "stops": 0,
    "people-walls": 0,
    "people-water": 3,
    "people-road": 51,
    "boats": 0,
    "lots-walls": 105,
    "lots-lots": 12,
    "lots-lanes": 0,
    "floating": 224,
    "doubled": 203,
}


@pytest.mark.parametrize("name", CHECKS)
def test_placement(name):
    found = run(name)
    assert len(found) <= MOST[name], f"{len(found)} {CHECKS[name][0]}, {MOST[name]} before. The worst: {found[:3].round().tolist()}. List them: python pipeline/placement.py {name} 40"
