"""Download source data into data/raw. Usage: python pipeline/download.py [--force]"""
import concurrent.futures
import json
import sys
import time
import urllib.parse
import urllib.request

import numpy as np
import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

from config import BBOX, CRS_SG, GOOGLE_CELL, ORIGIN_E, ORIGIN_N, OVERTURE_RELEASE, RAW, SATELLITE_BOX, SATELLITE_M

NUS_URL = "https://raw.githubusercontent.com/ualsg/hdb3d-data/master/hdb.json"

# data.gov.sg dataset ids
GOV = {"hdb_existing.geojson": "d_16b157c52ed637edd6ba1232e026258d", "hdb_property.csv": "d_17f5382f26140b1fdae0ba2ef6239d2f",
       "national_map_line.geojson": "d_10480c0b59e65663dfae1028ff4aa8bb",
       "lta_kerb.geojson": "d_45d62178079823aea49a2a7d3d7803c7", "lta_bridge.geojson": "d_97268dd70d5634bbed12c7845852ec4b",
       "ura_landuse.geojson": "d_a8c3546b26712e35021f3a681d0353ae", "ura_conserved.geojson": "d_a328030a7344573a34fd92808cb5713c",
       "ura_landed.geojson": "d_70a5a4b67d9171dc0db6f6fd259a3215", "ura_monuments.geojson": "d_fd3080b6a60664d0712f394eae077d79",
       "resale_1990.csv": "d_ebc5ab87086db484f88045b47411ebc5", "resale_2000.csv": "d_43f493c6c50d54243cc1eab0df142d6a",
       "resale_2012.csv": "d_2d5ff9ea31397b66239f245f57751537", "resale_2015.csv": "d_ea9ed51da2787afaf8e51f827c304208",
       "resale_2017.csv": "d_8b84c4ee58e3cfc0ece0d773c8ca6abc",
       "national_map_polygon.geojson": "d_29f066d67df3eae91df8a42f443863c8",
       "coastal_habitat.geojson": "d_18bcfe0a1b8c77f9b4493cef72ffd717",      # NParks, 2018 survey
       "activity_waterbody.geojson": "d_d9d92f27221a3572202e0c167488e1f8",
       "lta_lane.geojson": "d_fa71cc0c433275f4d2b0133358cc4fbf",
       "lta_arrow.geojson": "d_2771fb949ceea676dd3eecade3830c5b",
       "lta_signal.geojson": "d_44cc2bba6131f9057fb92f367eba69ed",
       "lta_cycling.geojson": "d_8f468b25193f64be8a16fa7d8f60f553",
       "lta_lamp.geojson": "d_ca109de3e83efdd9a10bc5f3dda70a98",
       "lta_sign.geojson": "d_bbf0132c7290d6838f82003972d933d5",
       "lta_word.geojson": "d_dfd0b6e8d5e82643d8278690e576a523",
       "hdb_carparks.geojson": "d_7e8ecc485c30c0f22eb323f02b9075f1",
       "lta_guardrail.geojson": "d_b4d95c3f6955fa8ddbd81682049512e2"}   # URA

# Copernicus GLO-30 surface heights, one file per degree of longitude
DEM_URL = "https://copernicus-dem-30m.s3.amazonaws.com/{0}/{0}.tif"

LAYERS = {
    "building": "buildings/building",
    "building_part": "buildings/building_part",
    "water": "base/water",
    "land": "base/land",
    "land_use": "base/land_use",
    "infrastructure": "base/infrastructure",
    "segment": "transportation/segment",
    "place": "places/place",
    "division_area": "divisions/division_area",
}


def data_gov(name, dataset):
    api = f"https://api-open.data.gov.sg/v1/public/api/datasets/{dataset}/poll-download"
    for _ in range(10):
        request = urllib.request.Request(api, headers={"User-Agent": "Mozilla/5.0 (map data pipeline)"})
        with urllib.request.urlopen(request) as r:
            url = (json.load(r).get("data") or {}).get("url")
        if url:
            urllib.request.urlretrieve(url, RAW / name)
            print(name, "downloaded", flush=True)
            return
        time.sleep(3)
    raise RuntimeError(f"data.gov.sg did not prepare {name}")


def s3():
    import os
    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
    return fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=proxy or None)


def overture(name, path, filesystem):
    theme, typ = path.split("/")
    root = f"overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme={theme}/type={typ}/"
    x0, y0, x1, y1 = BBOX
    f = pc.field
    keep = (
        (f("bbox", "xmin") < x1) & (f("bbox", "xmax") > x0)
        & (f("bbox", "ymin") < y1) & (f("bbox", "ymax") > y0)
    )
    table = ds.dataset(root, filesystem=filesystem).to_table(filter=keep)
    pq.write_table(table, RAW / f"{name}.parquet")
    print(f"{name}: {table.num_rows} features", flush=True)


def satellite_heights():
    """Google Open Buildings 2.5D Temporal, June 2023, resampled to the scene grid at 4 m.

    Band 1 is height in half metres, band 2 the chance (in 1/200) that a cell is a building.
    """
    api = "https://storage.googleapis.com/storage/v1/b/open-buildings-temporal-data/o?prefix=" + GOOGLE_CELL
    with urllib.request.urlopen(api) as r:
        names = [i["name"] for i in json.load(r)["items"] if i["name"].endswith(".tif")]
    x0, y0, x1, y1 = SATELLITE_BOX
    w, h = (x1 - x0) // SATELLITE_M, (y1 - y0) // SATELLITE_M
    to = from_origin(x0 + ORIGIN_E, y1 + ORIGIN_N, SATELLITE_M, SATELLITE_M)

    def read(name):
        url = "/vsicurl/https://storage.googleapis.com/open-buildings-temporal-data/" + urllib.parse.quote(name)
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY=4, GDAL_HTTP_RETRY_DELAY=2), rasterio.open(url) as s:
            k = 8   # the 4 m overview, which is the true resolution of the data
            return s.read([2, 3], out_shape=(2, s.height // k, s.width // k)), s.transform * s.transform.scale(k, k), s.crs

    out = np.zeros((2, h, w), "f4")
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        for a, transform, crs in pool.map(read, names):
            part = np.full_like(out, np.nan)
            reproject(a, part, src_transform=transform, src_crs=crs, src_nodata=-99, dst_nodata=np.nan,
                      dst_transform=to, dst_crs=CRS_SG, resampling=Resampling.bilinear)
            out = np.where(np.isnan(part), out, part)
    with rasterio.open(RAW / "satellite_heights.tif", "w", driver="GTiff", height=h, width=w, count=2, dtype="uint8",
                       crs=CRS_SG, transform=to, compress="deflate") as f:
        f.write(np.clip(np.rint(out[0] * 2), 0, 255).astype("u1"), 1)
        f.write(np.clip(np.rint(out[1] * 200), 0, 200).astype("u1"), 2)
    print("satellite heights:", len(names), "files", flush=True)


def main():
    force = "--force" in sys.argv
    RAW.mkdir(parents=True, exist_ok=True)
    nus = RAW / "nus_hdb.json"
    if force or not nus.exists():
        urllib.request.urlretrieve(NUS_URL, nus)
    for name, dataset in GOV.items():
        if force or not (RAW / name).exists():
            data_gov(name, dataset)
    for lon in (103, 104):
        if force or not (RAW / f"dsm_e{lon}.tif").exists():
            urllib.request.urlretrieve(DEM_URL.format(f"Copernicus_DSM_COG_10_N01_00_E{lon}_00_DEM"), RAW / f"dsm_e{lon}.tif")
    if force or not (RAW / "satellite_heights.tif").exists():
        satellite_heights()
    filesystem = s3()
    for name, path in LAYERS.items():
        if force or not (RAW / f"{name}.parquet").exists():
            overture(name, path, filesystem)


if __name__ == "__main__":
    main()
