"""How far each piece of water is from land, how shallow it is and how muddy. Usage, after build.py: python pipeline/shoremap.py

Makes public/data/shore.webp, which only colours the water. Red is distance to land, green is reefs, flats and beaches from
the NParks habitat map. Blue is mud on water, and on land how brightly the buildings there would light the water at night. The map in waters.py, which decides where boats may go, is separate and exact.
"""
import json

import numpy as np
import rasterio.features
import scipy.ndimage as ndi
import shapely
import shapely.geometry
from PIL import Image
from rasterio.transform import from_origin

from build import project
from config import OUT, RAW
from container import unpack

CELL = 40
X0, Y1, W, H = -33000, 24000, 1650, 1200     # keep in step with SHORE in src/engine/water.ts
FAR = 2000                                   # metres of distance that red can hold, as a square root
# How much of the bottom shows through, and how much mud is stirred up
SHALLOW = {"Coral Reef Slope": .75, "Coral Rubble with Seagrass and Algae": .8, "Mudflat": .9, "Sand and Rubble": .9, "Sandflat": 1, "Sandy Beach": 1,
           "Seagrass Meadow": .7, "Seagrass and Algae": .7, "Shallow Water": .7, "Coral on Rock Bund": .5, "Rocky Shore": .8}
MUDDY = {"Mudflat", "Mangrove"}
FINE = 4


def burn(shapes, fine=FINE):
    c = CELL / fine
    return rasterio.features.rasterize(shapes, (H * fine, W * fine), transform=from_origin(X0, Y1, c, c), dtype="u1") if shapes else np.zeros((H * fine, W * fine), "u1")


def mean(a, k=FINE):
    return a.reshape(a.shape[0] // k, k, a.shape[1] // k, k).mean((1, 3))


def main():
    _, s = unpack((OUT / "overview.bin").read_bytes())
    xy, counts, land, lakes, c, r = s["a_xy"].reshape(-1, 2), s["a_n"].astype(int), [], [], 0, 0
    for kind, rings in zip(s["a_kind"], s["a_rings"].astype(int)):
        parts = []
        for _ in range(rings):
            parts.append(xy[c:c + counts[r]].astype(float))
            c += counts[r]
            r += 1
        if kind in (0, 1, 5):
            (lakes if kind == 5 else land).append(shapely.make_valid(shapely.Polygon(parts[0], parts[1:])))
    dry = burn(land).astype(bool)
    wet = burn(lakes).astype(bool)
    d = np.where(dry & ~wet, 0, ndi.distance_transform_edt(~dry | wet) * CELL / FINE)
    d = d.reshape(H, FINE, W, FINE).mean((1, 3))

    rows = [f for f in json.loads((RAW / "coastal_habitat.geojson").read_text())["features"] if f["geometry"] and f["properties"]["HABITAT_TYPE"] in SHALLOW.keys() | MUDDY]
    shapes = project(shapely.force_2d(np.array([shapely.geometry.shape(f["geometry"]) for f in rows])))
    kinds = [f["properties"]["HABITAT_TYPE"] for f in rows]
    shallow = np.zeros((H, W), "f4")
    for k, v in SHALLOW.items():
        shallow = np.maximum(shallow, mean(burn([g for g, q in zip(shapes, kinds) if q == k])) * v)
    # the survey stops at the low tide line, the bottom does not
    shallow = np.maximum(shallow, ndi.gaussian_filter(shallow, 1.2) * 1.2)

    # the strait behind the main island is closed by the Causeway and fed by rivers, so it is greener and browner than the south
    main = ndi.label(mean(burn([g for g, k in zip(land, s["a_kind"][np.isin(s["a_kind"], (0, 1))]) if k == 0])) > .5)[0]
    main = main == np.argmax(np.bincount(main.ravel())[1:]) + 1
    top = np.where(main.any(0), main.argmax(0), H)
    north = np.zeros((H, W), "f4")
    cols = np.flatnonzero(main.any(0))
    for j in range(W):
        k = min(max(j, cols[0]), cols[-1])
        north[:top[k], j] = 1
    east = X0 + (np.arange(W) + .5) * CELL
    north *= np.clip((26000 - east) / 6000, 0, 1)
    mud = np.maximum(ndi.gaussian_filter(north, 25) * .7, np.minimum(1, ndi.gaussian_filter(mean(burn([g for g, k in zip(shapes, kinds) if k in MUDDY])), 6) * 2.5))

    # tall and dense buildings light up the water in front of them
    xy, counts, shapes, c, r = s["b_xy"].reshape(-1, 2), s["b_n"].astype(int), [], 0, 0
    for rings, top, base in zip(s["b_rings"].astype(int), s["b_top"], s["b_base"]):
        n = counts[r]
        if n > 2:
            shapes.append((shapely.Polygon(xy[c:c + n].astype(float)), int(min(255, max(1, top / 2)))))
        c += counts[r:r + rings].sum()
        r += rings
    lights = np.minimum(1, ndi.gaussian_filter(mean(burn(shapes).astype("f4")), 1.5) / 16)
    dark = d < 1
    mud = np.where(dark, lights, mud)

    out = np.dstack([np.sqrt(np.minimum(d / FAR, 1)), np.minimum(shallow, 1), mud])
    Image.fromarray(np.rint(out * 255).astype("u1")).save(OUT / "shore.webp", quality=92, method=6)
    print("shore.webp", (OUT / "shore.webp").stat().st_size // 1000, "KB")


if __name__ == "__main__":
    main()
