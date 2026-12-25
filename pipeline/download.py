"""Download source data into data/raw. Usage: python pipeline/download.py [--force]"""
import json
import sys
import time
import urllib.request

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq

from config import BBOX, OVERTURE_RELEASE, RAW

NUS_URL = "https://raw.githubusercontent.com/ualsg/hdb3d-data/master/hdb.json"

# data.gov.sg dataset ids
GOV = {"hdb_existing.geojson": "d_16b157c52ed637edd6ba1232e026258d", "hdb_property.csv": "d_17f5382f26140b1fdae0ba2ef6239d2f",
       "national_map_line.geojson": "d_10480c0b59e65663dfae1028ff4aa8bb",
       "national_map_polygon.geojson": "d_29f066d67df3eae91df8a42f443863c8",
       "coastal_habitat.geojson": "d_18bcfe0a1b8c77f9b4493cef72ffd717",      # NParks, 2018 survey
       "activity_waterbody.geojson": "d_d9d92f27221a3572202e0c167488e1f8"}   # URA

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
    filesystem = s3()
    for name, path in LAYERS.items():
        if force or not (RAW / f"{name}.parquet").exists():
            overture(name, path, filesystem)


if __name__ == "__main__":
    main()
