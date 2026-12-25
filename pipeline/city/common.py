"""What every city part needs to turn a dataset into files the browser can stream. See docs/STANDARDS.md."""
import datetime
import json
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
from pyproj import Transformer

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from config import CRS_SG, CRS_WGS84, ORIGIN_E, ORIGIN_N, RAW, ROOT, TILE_M  # noqa: E402
from container import pack  # noqa: E402

DEST = ROOT / "public" / "city"      # kept apart from public/data, which build.py clears
OUT_LAND = ROOT / "public" / "data" / "overview.bin"
UNIT = .025                          # metres per step in p_xy, so a tile fits in 16 bits
AGENT = {"User-Agent": "Mozilla/5.0 (map data pipeline)"}
_project = Transformer.from_crs(CRS_WGS84, CRS_SG, always_xy=True)


def scene(lon, lat):
    """WGS84 degrees to scene metres, x east and y north."""
    e, n = _project.transform(np.asarray(lon, float), np.asarray(lat, float))
    return np.column_stack([np.atleast_1d(e) - ORIGIN_E, np.atleast_1d(n) - ORIGIN_N])


def data_gov(dataset, name):
    """Downloads a data.gov.sg dataset once. Returns its path and the date it was last updated."""
    RAW.mkdir(parents=True, exist_ok=True)
    path, note = RAW / name, RAW / f"{name}.date"
    if not path.exists() or not note.exists():
        def get(url):
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT)) as r:
                return json.load(r).get("data") or {}
        updated = get(f"https://api-production.data.gov.sg/v2/public/api/datasets/{dataset}/metadata")["lastUpdatedAt"][:10]
        for _ in range(10):
            url = get(f"https://api-open.data.gov.sg/v1/public/api/datasets/{dataset}/poll-download").get("url")
            if url:
                break
            time.sleep(3)
        else:
            raise RuntimeError(f"data.gov.sg did not prepare {name}")
        urllib.request.urlretrieve(url, path)
        note.write_text(updated)
    return path, note.read_text()


def open_data(name, publisher, dataset, date):
    """A source entry for a data.gov.sg dataset."""
    return dict(name=name, publisher=publisher, url=f"https://data.gov.sg/datasets/{dataset}/view",
                licence="Singapore Open Data Licence v1.0", date=date)


def publish(id, name, xy, *, sources, measured, estimated, checks, heading=None, kind=None, items=None, extra=None,
            takes=(), replaces=(), stands="land"):
    """Writes public/city/<id>: one file per 1.5 km tile, plus the manifest. Same input gives the same bytes.

    xy        scene metres, one row per item
    heading   radians clockwise from north, for the way the item faces
    kind      0 to 255, whatever the renderer needs to tell items apart
    items     more numbers per item, as {section: (dtype, array)}. Arrive in block() as tile[section]
    extra     other files, as {file name: sections}, for anything that is not a list of points
    checks    places whose position is known from somewhere else: dict(name, lat, lon, within, url), within in metres
    replaces  points inside mapped buildings that this part draws instead
    stands    "land", "water" or "any": where items may be. Tested
    """
    xy = np.asarray(xy, float).reshape(-1, 2)
    folder = DEST / id
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.iterdir():
        old.unlink()
    tile = np.floor(xy / TILE_M).astype(int)
    order = np.lexsort((xy[:, 0], xy[:, 1], tile[:, 1], tile[:, 0]))
    names, files = [], dict(extra or {})
    for t in np.unique(tile, axis=0):
        i = order[(tile[order] == t).all(1)]
        s = {"p_xy": ("i2", np.rint((xy[i] - (t + .5) * TILE_M) / UNIT).ravel())}
        if heading is not None:
            s["p_dir"] = ("u1", np.rint(np.asarray(heading)[i] / (2 * np.pi) * 256).astype(int) % 256)
        if kind is not None:
            s["p_kind"] = ("u1", np.asarray(kind)[i])
        for k, (dtype, values) in (items or {}).items():
            s[k] = (dtype, np.asarray(values)[i])
        names.append(f"{t[0]}_{t[1]}")
        files[f"{names[-1]}.bin"] = s
    size = 0
    for f, s in files.items():
        blob = pack(s)
        size += len(blob)
        (folder / f).write_bytes(blob)
    out = dict(id=id, name=name, tiles=names, count=len(xy), bytes=size, measured=measured, estimated=estimated, sources=list(sources),
               checks=list(checks), stands=stands, built=datetime.date.today().isoformat())
    if takes:
        out["takes"] = list(takes)
    if len(replaces):
        out["replaces"] = np.round(np.asarray(replaces, float), 1).ravel().tolist()
    (folder / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(f"{id}: {len(xy)} items, {len(names)} tiles, {size / 1024:.0f} KB")
    return out
