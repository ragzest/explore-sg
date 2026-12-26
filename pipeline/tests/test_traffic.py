import numpy as np

from config import OUT, ROOT
from container import unpack


def test_every_road_has_its_own_lanes():
    """Lanes are kept in the order of the roads in data/nav: after nav.py, run city/traffic.py and city/parked.py."""
    wrong = []
    for f in sorted((OUT / "nav").glob("*_*.bin")):
        lanes = unpack((ROOT / "public/city/traffic" / f"lanes_{f.stem}.bin").read_bytes())[1]
        if len(lanes["n"]) != 2 * len(unpack(f.read_bytes())[1]["e_n"]):
            wrong.append(f.stem)
    assert not wrong


def test_bus_lanes_lie_on_roads_with_two_lanes():
    """Fails when nav.py or traffic.py numbered the roads anew and busonly.py did not run after it."""
    from placement import CITY
    row = unpack((OUT / "nav" / "buslanes.bin").read_bytes())[1]["lane"].reshape(-1, 5)
    assert len(row) > 1000
    for tx, ty in np.unique(row[:, :2], axis=0):
        many = unpack((CITY / "traffic" / f"lanes_{tx}_{ty}.bin").read_bytes())[1]["n"].reshape(-1, 2)
        r = row[(row[:, 0] == tx) & (row[:, 1] == ty)]
        assert (many[r[:, 2], 1 - r[:, 3]] >= 2).all(), "run python pipeline/busonly.py"
