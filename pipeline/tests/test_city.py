"""Rules from docs/STANDARDS.md that every city part must keep. A new part is covered as soon as it has a folder."""
import json
import sys

import numpy as np
import pytest
import shapely
from shapely.geometry import Polygon

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent.parent / "city"))
from common import DEST, OUT_LAND, UNIT, scene  # noqa: E402
from config import ROOT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402

PARTS = sorted(p.parent.name for p in DEST.glob("*/manifest.json"))
CODE = sorted(p.parent.name for p in (ROOT / "src" / "city").glob("*/index.ts"))
MB = 1024 * 1024
LARGE = {"trees": 11, "people": 6, "planting": 7}      # parts that may be larger than 5 MB, agreed with the integration thread
LICENCES = ("Singapore Open Data Licence v1.0", "ODbL 1.0", "CC BY 4.0", "CC BY 3.0", "CC BY 2.0", "CC0 1.0", "MIT", "Public domain", "CDLA-Permissive-2.0", "Apache-2.0")
RECORDINGS = ("CC BY-SA 3.0", "CC BY-SA 4.0")      # for sound recordings only, each in a file of its own


def read(id):
    m = json.loads((DEST / id / "manifest.json").read_text())
    xy = []
    for name in m["tiles"]:
        t = np.array([int(v) for v in name.split("_")])
        _, s = unpack((DEST / id / f"{name}.bin").read_bytes())
        p = s["p_xy"].reshape(-1, 2) * UNIT
        assert np.abs(p).max() <= TILE_M / 2 + .1, f"{name}: an item lies outside its tile"
        for k, v in s.items():
            if k.startswith("p_") and k != "p_xy":
                assert len(v) == len(p), f"{name}: {k} does not have one number per item"
        xy.append(p + (t + .5) * TILE_M)
    return m, np.concatenate(xy) if xy else np.empty((0, 2))


@pytest.fixture(scope="session")
def land():
    _, s = unpack((OUT_LAND).read_bytes())
    xy, counts, out, c, r = s["a_xy"].reshape(-1, 2), s["a_n"].astype(int), [], 0, 0
    for kind, rings in zip(s["a_kind"], s["a_rings"].astype(int)):
        parts = []
        for _ in range(rings):
            parts.append(xy[c:c + counts[r]].astype(float))
            c += counts[r]
            r += 1
        if kind == 0:
            out.append(Polygon(parts[0], parts[1:]))
    shape = shapely.union_all(shapely.make_valid(out))
    shapely.prepare(shape)
    return shape


def test_every_part_has_code_and_data():
    assert PARTS == CODE


def test_all_parts_together_stay_small():
    assert sum(f.stat().st_size for f in DEST.rglob("*") if f.is_file()) < 40 * MB


@pytest.mark.parametrize("id", PARTS)
def test_manifest(id):
    m, xy = read(id)
    assert m["id"] == id and m["name"] and len(m["name"]) <= 28
    assert len(xy) == m["count"]
    assert m["measured"] and "estimated" in m
    assert m["sources"], "say where the data comes from"
    for s in m["sources"]:
        assert s["url"].startswith("https://") and s["publisher"] and s["date"]
        assert s["licence"] in LICENCES + (RECORDINGS if id == "sounds" else ()), f"{s['licence']}: ask the integration thread before using a new licence"
    folder = [f for f in (DEST / id).iterdir()]
    assert sum(f.stat().st_size for f in folder) < LARGE.get(id, 5) * MB
    assert max(f.stat().st_size for f in folder) < MB
    assert (DEST / id / "manifest.json").stat().st_size < 60_000


def test_recordings_keep_their_credit():
    """Recordings under a share-alike licence stay apart from everything else, with author, page, licence and changes beside them."""
    shared = [s for s in json.loads((DEST / "sounds" / "manifest.json").read_text())["sources"] if s["licence"] in RECORDINGS]
    note = (DEST / "sounds" / "LICENCE.txt").read_text()
    for s in shared:
        assert s["url"] in note and s["licence"] in note and "Changed here" in s["credit"] and "same licence" in s["credit"]
    clips = [line.split(":")[0].split(", ") for line in note.splitlines() if ", Wikimedia Commons, " in line]
    assert len(clips) == len(shared) > 0
    for clip in sum(clips, []):
        assert list(unpack((DEST / "sounds" / f"{clip}.bin").read_bytes())[1]) == [clip]


@pytest.mark.parametrize("id", PARTS)
def test_places(id, land):
    m, xy = read(id)
    if not len(xy):
        return
    assert len(m["checks"]) >= 3, "name at least three places whose position is known from another source"
    for c in m["checks"]:
        at = scene(c["lon"], c["lat"])[0]
        d = np.hypot(*(xy - at).T).min()
        assert d <= c["within"], f"{c['name']}: nearest item is {d:.0f} m away"
        assert c["within"] <= 300 and c["url"].startswith("https://")
    if m["stands"] != "any":
        near = shapely.distance(land, shapely.points(xy)) < 15
        dry = near.mean() if m["stands"] == "land" else (~shapely.contains(land, shapely.points(xy))).mean()
        assert dry > .995, f"{(1 - dry):.1%} of items stand in the wrong place: {xy[~near][:5].round().tolist()}"


def outlines(tile):
    """Outer rings of the mapped buildings of a tile, in scene metres."""
    index = json.loads((ROOT / "public" / "data" / "index.json").read_text())["tiles"]
    i = next((i for i, t in enumerate(index) if (t[0], t[1]) == tile), None)
    if i is None:
        return []
    _, s = unpack((ROOT / "public" / "data" / "tiles" / f"{i}.bin").read_bytes())
    xy, counts, out, c, r = s["b_xy"].reshape(-1, 2) / 10 + (np.array(tile) + .5) * TILE_M, s["b_n"].astype(int), [], 0, 0
    for rings in s["b_rings"].astype(int):
        out.append(Polygon(xy[c:c + counts[r]]))
        c += counts[r:r + rings].sum()
        r += rings
    return out


@pytest.mark.parametrize("id", PARTS)
def test_replaced_buildings_exist(id):
    """A point that misses, such as the centre of an L-shaped block, would leave the old building standing inside the new one."""
    m = json.loads((DEST / id / "manifest.json").read_text())
    at = np.array(m.get("replaces", [])).reshape(-1, 2)
    tiles = np.floor(at / TILE_M).astype(int)
    lost = []
    for t in np.unique(tiles, axis=0):
        # An outline is stored with the tile of its centre, so look in the neighbours as well
        near = [o for dx in (-1, 0, 1) for dy in (-1, 0, 1) for o in outlines((int(t[0]) + dx, int(t[1]) + dy))]
        tree, points = shapely.STRtree(near), at[(tiles == t).all(1)]
        hit = np.unique(tree.query(shapely.points(points), predicate="intersects")[0])
        lost += np.delete(points, hit, axis=0).tolist()
    assert not lost, f"no mapped building at {lost[:5]}"
