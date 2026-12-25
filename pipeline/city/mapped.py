"""OpenStreetMap and Overture features for city parts, in scene metres. Downloads a layer the first time it is asked for."""
import json
from functools import lru_cache

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import shapely
from shapely.geometry import Polygon

from common import scene

import download  # noqa: E402  common.py puts the pipeline folder on the path
from config import OVERTURE_RELEASE, RAW, ROOT, TILE_M  # noqa: E402
from container import unpack  # noqa: E402

BOX = (103.6, 1.2, 104.05, 1.475)
# Usual distance from the centre line to the kerb, in metres. Used only to keep things off the road
HALF_WIDTH = {"motorway": 14, "trunk": 13, "primary": 11, "secondary": 9, "tertiary": 7, "residential": 5, "unclassified": 5, "living_street": 4}
OSM = dict(name=f"OpenStreetMap, through Overture Maps {OVERTURE_RELEASE}", publisher="OpenStreetMap contributors",
           url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10], credit="© OpenStreetMap contributors")
# Licences of single records in Overture's places layer that may be used here
OPEN = {"CDLA-Permissive-2.0", "CC0-1.0", "Apache-2.0"}
PLACES = dict(name=f"Overture Maps places {OVERTURE_RELEASE}", publisher="Overture Maps Foundation, Meta, Microsoft, Foursquare, Uberall and AllThePlaces",
              url="https://docs.overturemaps.org/guides/places/", licence="CDLA-Permissive-2.0", date=OVERTURE_RELEASE[:10],
              credit="Licence text: /licences/CDLA-Permissive-2.0.txt and /licences/Apache-2.0.txt")


def layer(name, columns=None, where=None):
    """Rows of an Overture layer around Singapore as dicts, with `shape` in scene metres."""
    path = RAW / f"{name}.parquet"
    if not path.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        download.overture(name, download.LAYERS[name], download.s3())
    t = pq.read_table(path, columns=None if columns is None else sorted({*columns, "geometry", "bbox"}))
    x, y = pc.struct_field(t["bbox"], "xmin"), pc.struct_field(t["bbox"], "ymin")
    keep = pc.and_(pc.and_(pc.greater(x, BOX[0]), pc.less(x, BOX[2])), pc.and_(pc.greater(y, BOX[1]), pc.less(y, BOX[3])))
    if where is not None:
        keep = pc.and_(keep, where(t))
    t = t.filter(keep)
    shapes = shapely.transform(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)), lambda p: scene(p[:, 0], p[:, 1]))
    return [dict(r, shape=g) for r, g in zip(t.drop(["geometry", "bbox"]).to_pylist(), shapes)]


def title(r):
    return (r["names"] or {}).get("primary") or ""


@lru_cache(None)
def _tiles():
    index = json.loads((ROOT / "public" / "data" / "index.json").read_text())["tiles"]
    return {(t[0], t[1]): i for i, t in enumerate(index)}


@lru_cache(None)
def _outlines(tile):
    i = _tiles().get(tile)
    if i is None:
        return []
    _, s = unpack((ROOT / "public" / "data" / "tiles" / f"{i}.bin").read_bytes())
    xy, counts, out, c, r = s["b_xy"].reshape(-1, 2) / 10 + (np.array(tile) + .5) * TILE_M, s["b_n"].astype(int), [], 0, 0
    for rings in s["b_rings"].astype(int):
        out.append(Polygon(xy[c:c + counts[r]]))
        c += counts[r:r + rings].sum()
        r += rings
    return out


@lru_cache(None)
def _around(tx, ty):
    near = [o for dx in (-1, 0, 1) for dy in (-1, 0, 1) for o in _outlines((tx + dx, ty + dy))]
    return near, shapely.STRtree(near)


def drawn(shape, reach=0):
    """Outlines of the buildings on the base map that touch a shape. Empty outside Singapore."""
    c = shape.centroid
    near, tree = _around(int(np.floor(c.x / TILE_M)), int(np.floor(c.y / TILE_M)))
    return [near[i] for i in tree.query(shape.buffer(reach) if reach else shape, predicate="intersects")]


def settle(xy, space, reach=5., road=.4, wall=.4):
    """Moves points off the asphalt and out of buildings, to the nearest free spot. Returns them, and which ones stand free now."""
    xy = np.array(xy, float).reshape(-1, 2)
    free = lambda p: ~space.road(p, road) & ~space.built(p, wall)
    good, turn = free(xy), np.arange(16) * np.pi / 8
    way = np.column_stack([np.sin(turn), np.cos(turn)])
    for r in np.arange(.5, reach + .01, .5):
        left = np.flatnonzero(~good)
        if not len(left):
            break
        tries = xy[left][:, None] + way * r
        ok = free(tries.reshape(-1, 2)).reshape(len(left), -1)
        hit = ok.any(1)
        xy[left[hit]] = tries[hit, ok[hit].argmax(1)]
        good[left[hit]] = True
    return xy, good


def roads(classes=tuple(HALF_WIDTH)):
    """Centre lines of roads for vehicles: (list of dicts, STRtree)."""
    rows = layer("segment", ["class", "subclass", "names", "road_flags", "level_rules"], lambda t: pc.is_in(t["class"], pa.array(classes)))
    return rows, shapely.STRtree([r["shape"] for r in rows])
