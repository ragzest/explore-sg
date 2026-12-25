"""Height of the tree canopy at 1 m, from Meta and WRI's satellite map, cut to the scene grid. Used by trees.py.

Only the blocks that hold land are read, so this fetches about 0.4 GB, once.
"""
import concurrent.futures

import numpy as np
import rasterio
import shapely
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from rasterio.windows import Window

from common import ORIGIN_E, ORIGIN_N, RAW, TILE_M
from config import CRS_SG

URL = "/vsicurl/https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/{}.tif"
# Bing quadkeys of the four files that meet over Singapore
FILES = ["1322322132", "1322322133", "1322322310", "1322322311"]
PATH = RAW / "canopy.tif"
WEST, NORTH = -27000, 15000          # scene metres, whole tiles
COLS, ROWS = 38, 26


def fetch(land):
    if PATH.exists():
        return PATH
    want = [(c, r) for c in range(COLS) for r in range(ROWS)
            if land.intersects(shapely.box(WEST + c * TILE_M, NORTH - (r + 1) * TILE_M, WEST + (c + 1) * TILE_M, NORTH - r * TILE_M))]
    env = dict(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY=4, GDAL_HTTP_RETRY_DELAY=2, GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES")

    def block(cr):
        c, r = cr
        to = from_origin(WEST + c * TILE_M + ORIGIN_E, NORTH - r * TILE_M + ORIGIN_N, 1, 1)
        w, s, e, n = rasterio.transform.array_bounds(TILE_M, TILE_M, to)
        out = np.zeros((TILE_M, TILE_M), "f4")
        with rasterio.Env(**env):
            for f in FILES:
                with rasterio.open(URL.format(f)) as src:
                    b = rasterio.warp.transform_bounds(CRS_SG, src.crs, w - 5, s - 5, e + 5, n + 5)
                    win = src.window(*b).round_offsets().round_lengths()
                    try:
                        win = win.intersection(Window(0, 0, src.width, src.height))
                    except rasterio.errors.WindowError:
                        continue
                    a = src.read(1, window=win).astype("f4")
                    part = np.zeros_like(out)
                    reproject(a, part, src_transform=src.window_transform(win), src_crs=src.crs, dst_transform=to, dst_crs=CRS_SG,
                              resampling=Resampling.bilinear)
                    out = np.maximum(out, part)
        return c, r, np.clip(np.rint(out * 4), 0, 255).astype("u1")      # quarter metres

    temp = PATH.with_suffix(".part")
    with rasterio.open(temp, "w", driver="GTiff", width=COLS * TILE_M, height=ROWS * TILE_M, count=1, dtype="uint8", crs=CRS_SG,
                       transform=from_origin(WEST + ORIGIN_E, NORTH + ORIGIN_N, 1, 1), compress="deflate", tiled=True, blockxsize=512,
                       blockysize=512, sparse_ok=True) as f, concurrent.futures.ThreadPoolExecutor(16) as pool:
        for c, r, a in pool.map(block, want):
            f.write(a, 1, window=Window(c * TILE_M, r * TILE_M, TILE_M, TILE_M))
    temp.rename(PATH)
    return PATH


def read(tx, ty, margin):
    """Canopy height in metres around one tile. Row 0 is the southern edge, so [y, x] counts up like the scene."""
    c, r = tx * TILE_M - WEST, NORTH - (ty + 1) * TILE_M
    with rasterio.open(PATH) as f:
        a = f.read(1, window=Window(c - margin, r - margin, TILE_M + 2 * margin, TILE_M + 2 * margin), boundless=True, fill_value=0)
    return a[::-1].astype("f4") / 4
