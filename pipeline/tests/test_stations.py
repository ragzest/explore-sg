"""Stations on viaducts against URA's register of rail stations, which the pipeline does not read."""
import json

import numpy as np
import shapely
from config import ROOT
from container import unpack

SPELT = {"JELAPANG": "JELEPANG", "SENGKANG": "SENGKANG CENTRAL"}      # in URA's file


def test_platforms_stand_at_the_official_site():
    _, s = unpack((ROOT / "public" / "city" / "stations" / "stations.bin").read_bytes())
    boxes = {}
    for name, under, x, y in json.loads((ROOT / "pipeline" / "tests" / "reference.json").read_text())["station_boxes"]:
        if not under:
            boxes.setdefault(name, []).append((x, y))
    axis, cut, off = s["a_xy"].reshape(-1, 2) / 10, np.r_[0, np.cumsum(s["a_n"].astype(int))], {}
    for (name, _), a, b in zip(json.loads(bytes(s["names"].astype("u1"))), cut[:-1], cut[1:]):
        key = SPELT.get(name.upper(), name.upper())
        if key in boxes:
            off[name] = min(shapely.LineString(axis[a:b]).distance(shapely.Point(p)) for p in boxes[key])
    assert len(off) >= 80
    assert np.median(list(off.values())) < 10
    assert not {k: round(v) for k, v in off.items() if v > 45}
