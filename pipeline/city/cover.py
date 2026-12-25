"""What grows on ground that the map leaves blank: grass, trees or bare soil. Usage: python pipeline/city/cover.py

Reads the ESA WorldCover map of 2021 straight from its public bucket and writes one picture, public/city/cover/cover.webp.
Red is the share of each 20 m cell under grass and shrubs, green under trees, blue bare soil. What is left is built up.
Parks, lawns and airfields are in it too: distant trees that the older base map scattered there are hidden where the ground is open.
"""
import json

import numpy as np
import rasterio
import rasterio.features
import scipy.ndimage as ndi
import shapely
from common import DEST, OUT_LAND, publish
from PIL import Image
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

from config import CRS_SG, CRS_WGS84, ORIGIN_E, ORIGIN_N, RAW
from container import unpack

URL = "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N00E102_Map.tif"
X0, Y1, W, H, CELL = -26400, 13200, 2784, 1800, 20     # keep in step with coverAt() in src/engine/materials.ts
FINE = CELL // 2
GRASS, TREE, SOIL = (20, 30, 40, 90), (10, 95), (60,)  # classes of the product; 40 is cropland, 90 wetland, 95 mangrove
LAWN = (2, 4, 12)                                      # kinds of mapped area: park, grass, golf course


def classes():
    """The class of every 10 m cell in scene metres. Downloaded once."""
    path = RAW / "worldcover.npy"
    if not path.exists():
        a = np.zeros((H * 2, W * 2), "u1")
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rasterio.open(URL) as src:
            window = src.window(103.55, 1.1, 104.15, 1.5).round_offsets().round_lengths()
            reproject(src.read(1, window=window), a, src_transform=src.window_transform(window), src_crs=CRS_WGS84,
                      dst_transform=from_origin(X0 + ORIGIN_E, Y1 + ORIGIN_N, FINE, FINE), dst_crs=CRS_SG, resampling=Resampling.nearest)
        RAW.mkdir(parents=True, exist_ok=True)
        np.save(path, a)
    return np.load(path)


def ground():
    """Two masks: plain land with no other mapped area on top, and that plus parks, lawns, airfields and golf courses."""
    _, s = unpack(OUT_LAND.read_bytes())
    xy, counts, shapes, c, r = s["a_xy"].reshape(-1, 2), s["a_n"].astype(int), {"land": [], "lawn": [], "over": []}, 0, 0
    for kind, rings in zip(s["a_kind"], s["a_rings"].astype(int)):
        parts = []
        for _ in range(rings):
            parts.append(xy[c:c + counts[r]].astype(float))
            c += counts[r]
            r += 1
        if kind != 1:                                  # Johor and Batam
            shapes["land" if kind == 0 else "lawn" if kind in LAWN else "over"].append(shapely.make_valid(shapely.Polygon(parts[0], parts[1:])))
    land, lawn, over = (rasterio.features.rasterize(shapes[k], (H, W), transform=from_origin(X0, Y1, CELL, CELL), dtype="u1").astype(bool) for k in shapes)
    return land & ~over & ~lawn, land & ~over


def under(share, show):
    """Satellites see crowns, not what is below them. In a wood that is forest floor. Under street trees it is taken to be
    whatever lies around them, grass or paving in the same proportion as nearby open ground."""
    grass, trees, soil = np.moveaxis(share, 2, 0)
    near = [ndi.gaussian_filter(v, 3) for v in (grass, trees, 1 - trees)]
    wood = np.clip((near[1] - .6) / .2, 0, 1)
    lawn = near[0] / np.maximum(near[2], .02)
    street = trees * (1 - wood) * show
    return np.dstack([np.minimum(grass + street * lawn, 1), trees - street, soil])


def main():
    a, (show, wide) = classes(), ground()
    share = np.dstack([np.isin(a, k).reshape(H, 2, W, 2).mean((1, 3)) for k in (GRASS, TREE, SOIL)])
    share = under(share, show)
    # Two cells more than needed, so blending at the edges does not pull in black
    share *= ndi.binary_dilation(wide, iterations=2)[..., None]
    out = publish(
        "cover", "Ground cover", [],
        sources=[dict(name="WorldCover 10 m 2021 v200", publisher="European Space Agency", url="https://esa-worldcover.org/en", licence="CC BY 4.0", date="2021-12-31",
                      credit="© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium"),
                 dict(name="Forest Leaves 03 (forest floor)", publisher="Poly Haven", url="https://polyhaven.com/a/forest_leaves_03", licence="CC0 1.0", date="2021-11-11", credit="Rob Tuytel, Dimitrios Savva")],
        measured="Where grass, trees, bare soil and built-up ground lie, from Sentinel satellite pictures of 2021, in 10 m cells averaged to 20 m.",
        estimated="What lies under street trees, taken from the open ground around them. The look of the grass and soil. Edges are soft, because the cells are 20 m wide. Land changed since 2021 is not shown.",
        checks=[])
    picture = DEST / "cover" / "cover.webp"
    Image.fromarray(np.rint(share * 255).astype("u1")).save(picture, quality=50, method=6)
    out["bytes"] = picture.stat().st_size
    (DEST / "cover" / "manifest.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    green, trees, soil = share[show].mean(0)
    print(f"cover.webp {out['bytes'] // 1024} KB; {show.sum() * CELL ** 2 / 1e6:.0f} km² of blank land: {green:.0%} grass, {trees:.0%} trees, {soil:.0%} soil")


if __name__ == "__main__":
    main()
