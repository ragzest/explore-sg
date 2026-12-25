"""Storage tanks, silos, water tanks and cooling towers. Usage: python pipeline/city/tanks.py

Needs data/raw/infrastructure.parquet from download.py, and the buildings in public/data/tiles.
"""
import json
import re

import numpy as np
import pyarrow.parquet as pq
import shapely
from shapely import STRtree
from shapely.geometry import Polygon

from common import OUT_LAND, publish, scene
from config import RAW, ROOT, TILE_M
from container import unpack

FLOATING, CONE, SILO, COOLING, WATER = range(5)
CLASSES = {"storage_tank": CONE, "gasometer": CONE, "silo": SILO, "cooling": COOLING, "water_tower": WATER}
TANK_STYLE = 19          # S.TANK in styles.py
DATA = ROOT / "public" / "data"
# Islands used for storing oil, at the positions in SLA's National Map
SLA = "https://data.gov.sg/datasets/d_29f066d67df3eae91df8a42f443863c8/view"
PLACES = [("Pulau Bukom", 1.2321, 103.7672), ("Pulau Ular", 1.2324, 103.7564), ("Pulau Sebarok", 1.2057, 103.7953)]


def height(kind, d):
    """Nobody publishes these. Tank shells are welded from plates to 10 to 22 m, and small tanks are slim."""
    if kind == SILO:
        return float(np.clip(d * 2.2, 10, 38))
    if kind == COOLING:
        return float(np.clip(d * 1.1, 8, 25))
    if kind == WATER:
        return float(np.clip(d * .35, 8, 14))
    return float(max(3.5, d * 1.5) if d < 8 else np.clip(8.5 + .33 * d, 10, 22))


def rings(s, p, scale, origin=(0, 0)):
    xy, counts, at, r = s[f"{p}_xy"].reshape(-1, 2) * scale + origin, s[f"{p}_n"].astype(int), 0, 0
    for n in s[f"{p}_rings"].astype(int):
        yield xy[at:at + counts[r]]
        at += counts[r:r + n].sum()
        r += n


def main():
    rows = [r for r in pq.read_table(RAW / "infrastructure.parquet", columns=["class", "geometry"]).to_pylist() if r["class"] in CLASSES]
    _, ov = unpack(OUT_LAND.read_bytes())
    land = shapely.union_all(shapely.make_valid([Polygon(r) for r, k in zip(rings(ov, "a", 1), ov["a_kind"]) if k == 0]))
    shapely.prepare(land)
    found = []
    for r in rows:
        g = shapely.transform(shapely.from_wkb(r["geometry"]), lambda c: scene(c[:, 0], c[:, 1]))
        if g.geom_type != "Polygon" or not land.contains(g.centroid):
            continue
        d, roundness = 2 * (g.area / np.pi) ** .5, 4 * np.pi * g.area / g.length ** 2
        if roundness < .88 or not 2.5 < d < 110:
            continue
        kind = CLASSES[r["class"]]
        found.append((g, d, FLOATING if kind == CONE and d >= 30 else kind))
    # The same tank is sometimes mapped twice
    found.sort(key=lambda f: -f[1])
    tree, keep = STRtree([f[0] for f in found]), []
    for i, (g, *_) in enumerate(found):
        if not any(j < i and found[j][0].contains(g.centroid) for j in tree.query(g)):
            keep.append(found[i])
    tree = STRtree([f[0] for f in keep])

    replaces = []
    for i, (tx, ty, *_) in enumerate(json.loads((DATA / "index.json").read_text())["tiles"]):
        _, s = unpack((DATA / "tiles" / f"{i}.bin").read_bytes())
        for ring, style in zip(rings(s, "b", .1, ((tx + .5) * TILE_M, (ty + .5) * TILE_M)), s["b_style"]):
            b = shapely.make_valid(Polygon(ring))
            for j in tree.query(b, predicate="intersects"):
                both = b.intersection(keep[j][0]).area
                if both > .5 * b.area and both > .4 * keep[j][0].area:
                    p = b.representative_point()
                    replaces.append((p.x, p.y))
                    break
    xy = np.array([f[0].centroid.coords[0] for f in keep])
    release = re.search(r"\d{4}-\d\d-\d\d", (ROOT / "pipeline" / "config.py").read_text().split("OVERTURE_RELEASE")[1])[0]
    publish(
        "tanks", "Storage tanks", xy, kind=[f[2] for f in keep],
        items={"wide": ("u2", np.rint([f[1] * 10 for f in keep])), "tall": ("u2", np.rint([height(f[2], f[1]) * 10 for f in keep]))},
        sources=[dict(name="OpenStreetMap tanks, silos and cooling towers, through Overture Maps", publisher="OpenStreetMap contributors",
                      url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=release)],
        measured="where each tank stands and how wide it is",
        estimated="heights, roof types, colours and stairs",
        checks=[dict(name=n, lat=lat, lon=lon, within=200, url=SLA) for n, lat, lon in PLACES], replaces=replaces)
    print(np.bincount([f[2] for f in keep]), len(replaces), "mapped buildings replaced")


if __name__ == "__main__":
    main()
