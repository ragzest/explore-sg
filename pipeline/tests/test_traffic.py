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
