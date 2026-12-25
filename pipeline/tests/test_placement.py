"""Everything that moves keeps to where it can go, and every building stands properly. See pipeline/placement.py and docs/CHECKS.md."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from placement import CHECKS, run  # noqa: E402

# How many each check found on 25 December 2026. Lower yours when you fix some, never raise it.
MOST = {
    "roads-walls": 4,
    "roads-asphalt": 3971,
    "roads-blocked": 394,
    "paths-walls": 0,
    "paths-water": 30,
    "traffic-stale": 0,
    "traffic-walls": 1300,
    "traffic-road": 10943,
    "buses-walls": 72,
    "buses-road": 2595,
    "people-walls": 0,
    "people-water": 0,
    "people-road": 58,
    "boats": 3,
    "lots-walls": 2084,
    "lots-lots": 304,
    "lots-lanes": 186,
    "floating": 1138,
    "doubled": 417,
}


@pytest.mark.parametrize("name", CHECKS)
def test_placement(name):
    found = run(name)
    assert len(found) <= MOST[name], f"{len(found)} {CHECKS[name][0]}, {MOST[name]} before. The worst: {found[:3].round().tolist()}. List them: python pipeline/placement.py {name} 40"
