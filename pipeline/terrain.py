"""Bare-earth terrain for the scene. Usage, after build.py and waters.py: python pipeline/terrain.py

Official 20 m contours fix the shape of the hills. Between them, and on low ground where there are
none, the Copernicus 30 m surface model fills in, trusted only where no building or forest covers it.
"""
import json

import numpy as np
import rasterio
import scipy.ndimage as ndi
import scipy.sparse as sp
import scipy.sparse.linalg as spl
import shapely
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

from build import TO_SG
from config import CANOPY_M, CRS_SG, ORIGIN_E, ORIGIN_N, OUT, RAW, TERRAIN_BOX, TERRAIN_M, TILE_M
from container import pack, unpack
from waters import published

X0, Y0, X1, Y1 = TERRAIN_BOX
W, H = (X1 - X0) // TERRAIN_M + 1, (Y1 - Y0) // TERRAIN_M + 1   # nodes; row 0 is the north edge
FINE = 15   # raster cell used for masks
LAND, FOREST, WATER = 0, 3, 5
RIVER_M = .5   # drawn level of the Marina Reservoir waterways


def contours():
    """[(level, points)] in scene metres. Levels below zero are quarry pits, now lakes or filled in."""
    out = []
    for f in json.loads((RAW / "national_map_line.geojson").read_text())["features"]:
        if f["properties"]["FOLDERPATH"] != "Layers/Contour_250K" or int(f["properties"]["NAME"]) <= 0:
            continue
        g = f["geometry"]
        for line in [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]:
            a = np.array([p[:2] for p in line])
            e, n = TO_SG.transform(a[:, 0], a[:, 1])
            out.append((int(f["properties"]["NAME"]), np.column_stack([e - ORIGIN_E, n - ORIGIN_N])))
    return out


def densify(c, step):
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    t = np.linspace(0, d[-1], max(2, int(d[-1] / step) + 1))
    return np.column_stack([np.interp(t, d, c[:, 0]), np.interp(t, d, c[:, 1])])


def surface():
    """Surface model on the node grid. A low percentile of nearby cells sees past trees and roofs."""
    s = TERRAIN_M / 2
    to = from_origin(X0 - s / 2 + ORIGIN_E, Y1 + s / 2 + ORIGIN_N, s, s)
    fine = np.zeros((H * 2 - 1, W * 2 - 1), "f4")
    for lon in (103, 104):
        with rasterio.open(RAW / f"dsm_e{lon}.tif") as src:
            part = np.full_like(fine, np.nan)
            reproject(rasterio.band(src, 1), part, dst_transform=to, dst_crs=CRS_SG,
                      resampling=Resampling.bilinear, dst_nodata=np.nan)
        fine = np.where(np.isnan(part), fine, part)
    return ndi.percentile_filter(fine, 25, size=3)[::2, ::2]


def packed_polygons(s, p, scale=1.0, origin=(0, 0)):
    """(i, rings) for every polygon in a published asset."""
    xy = s[f"{p}_xy"].reshape(-1, 2) * scale + np.asarray(origin, float)
    ends, r = np.r_[0, np.cumsum(s[f"{p}_n"].astype(int))], 0
    for i, n in enumerate(s[f"{p}_rings"].tolist()):
        yield i, [xy[ends[k]:ends[k + 1]] for k in range(r, r + n)]
        r += n


def burn(polys, values=None):
    """Rasterise onto cells of FINE metres that are centred on the nodes."""
    k = TERRAIN_M // FINE
    shape = (H * k, W * k)
    to = from_origin(X0 - TERRAIN_M / 2, Y1 + TERRAIN_M / 2, FINE, FINE)
    geoms = [dict(type="Polygon", coordinates=[np.vstack([r, r[:1]]).tolist() for r in rings]) for rings in polys]
    if not geoms:
        return np.zeros(shape, "i4")
    return rasterize(zip(geoms, values if values is not None else [1] * len(geoms)), shape, transform=to, dtype="i4")


def share(mask):
    """Fraction of each node's square covered by a fine mask."""
    k = TERRAIN_M // FINE
    return (mask > 0).reshape(H, k, W, k).mean(axis=(1, 3))


def solve(land, prior, weight, lines, bend=6.0):
    """Smoothest surface through the contour lines, pulled towards `prior` by `weight`. Sea is 0."""
    ids = np.full((H, W), -1)
    ids[land] = np.arange(land.sum())
    n = land.sum()
    rows, rhs = [], []

    def equations(cells, coef, value):
        """cells: k arrays of (row, col), coef: k arrays."""
        m = len(value)
        i = np.concatenate([np.arange(m)] * len(cells))
        j = np.concatenate([ids[r, c] for r, c in cells])
        v = np.concatenate(coef)
        ok = j >= 0
        rows.append(sp.csr_matrix((v[ok], (i[ok], j[ok])), (m, n)))
        rhs.append(value)

    for v, c in lines:
        p = densify(c, TERRAIN_M / 3)
        x, y = (p[:, 0] - X0) / TERRAIN_M, (Y1 - p[:, 1]) / TERRAIN_M
        ok = (x >= 0) & (y >= 0) & (x < W - 1) & (y < H - 1)
        x, y = x[ok], y[ok]
        j, i = x.astype(int), y.astype(int)
        fx, fy = x - j, y - i
        near = land[i, j] & land[i + 1, j] & land[i, j + 1] & land[i + 1, j + 1]
        i, j, fx, fy = i[near], j[near], fx[near], fy[near]
        equations([(i, j), (i, j + 1), (i + 1, j), (i + 1, j + 1)],
                  [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], np.full(len(i), float(v)))
    r, c = np.nonzero(land & (weight > 0))
    w = np.sqrt(weight[r, c])
    equations([(r, c)], [w], w * prior[r, c])
    r, c = np.nonzero(land)
    one, k = np.ones(len(r)), np.sqrt(bend) / 4
    equations([(r, c), (r - 1, c), (r + 1, c), (r, c - 1), (r, c + 1)],
              [4 * k * one] + [-k * one] * 4, np.zeros(len(r)))
    A, b = sp.vstack(rows).tocsr(), np.concatenate(rhs)
    N = (A.T @ A + 1e-5 * sp.eye(n)).tocsc()
    out = np.zeros((H, W))
    out[land] = spl.spsolve(N, A.T @ b, permc_spec="MMD_AT_PLUS_A")
    return out


def clip_to_bands(h, land, lines):
    """Ground between two contour lines cannot be higher or lower than them."""
    k = TERRAIN_M // FINE
    level = np.zeros((H * k, W * k), "i4")
    for v, c in lines:
        p = densify(c, FINE / 3)
        j, i = ((p[:, 0] - X0 + TERRAIN_M / 2) / FINE).astype(int), ((Y1 + TERRAIN_M / 2 - p[:, 1]) / FINE).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < H * k) & (j < W * k)
        level[i[ok], j[ok]] = v
    region, n = ndi.label(level == 0)
    grown = ndi.grey_dilation(region, size=(3, 3)), -ndi.grey_dilation(-np.where(region, region, n + 1), size=(3, 3))
    touch = np.zeros((n + 2, 10), bool)
    line = level > 0
    for g in grown:
        touch[g[line], level[line] // 20] = True
    mid = region[k // 2::k, k // 2::k]
    out, flat = h.copy(), mid.ravel()
    order = np.argsort(flat, kind="stable")
    for idx in np.split(order, np.flatnonzero(np.diff(flat[order])) + 1):
        t = np.flatnonzero(touch[flat[idx[0]]]) * 20
        if flat[idx[0]] == 0 or not len(t):
            continue
        idx = idx[land.ravel()[idx]]
        if not len(idx):
            continue
        v = h.ravel()[idx]
        lo, hi = t[0], t[-1]
        if lo == hi:   # a hilltop or a hollow: the surface model says which
            lo, hi = (lo, lo + 20) if np.median(v) >= lo else (lo - 20, lo)
        out.ravel()[idx] = np.clip(v, lo, hi)
    return out


def rivers():
    """Nodes round the navigable Marina Reservoir waterways. They are one still sheet of water behind a barrage, but the
    surface model sees the towers and trees beside them, and at 60 m it cannot tell the two apart."""
    g = published()["marina"]
    r, c = np.nonzero(g.m > 0)
    j, i = ((g.x0 + c * g.cell - X0) // TERRAIN_M).astype(int), ((Y1 - g.y1 + r * g.cell) // TERRAIN_M).astype(int)
    out = np.zeros((H, W), bool)
    for di in (0, 1):
        for dj in (0, 1):
            out[i + di, j + dj] = True    # all four corners of every wet cell, so the cell is level
    return out


def settle(h, exact, tol=1.0, step=4):
    """Make nearly flat blocks exactly bilinear, so the browser can draw each as one cell with no cracks. `exact` nodes keep
    their height."""
    out = h.copy()
    f = np.linspace(0, 1, step + 1)
    flat = np.zeros(((H - 1) // step, (W - 1) // step), "u1")
    for i in range(flat.shape[0]):
        for j in range(flat.shape[1]):
            y, x = i * step, j * step
            b = h[y:y + step + 1, x:x + step + 1]
            fit = (b[0, 0] * np.outer(1 - f, 1 - f) + b[0, -1] * np.outer(1 - f, f)
                   + b[-1, 0] * np.outer(f, 1 - f) + b[-1, -1] * np.outer(f, f))
            if np.abs(fit - b).max() <= (.04 if exact[y:y + step + 1, x:x + step + 1].any() else tol):
                flat[i, j] = 1
                out[y:y + step + 1, x:x + step + 1] = fit
    return out, flat


def still(ov):
    """Outlines of water that lies still: ponds, quarry lakes and reservoirs, but not canals and rivers, which may slope."""
    for i, rings in packed_polygons(ov, "a"):
        if ov["a_kind"][i] == WATER:
            p = shapely.make_valid(shapely.Polygon(rings[0], rings[1:]))
            if p.area > 2000 and (p.area / p.length > 22 or p.area * 4 * np.pi / p.length ** 2 > .1):
                yield p


def level_lakes(h, flat, lakes, step=4):
    """Lays every lake flat: all four corners of each cell it touches get one height, a low one, because the surface model
    and the contours see the banks and the cliffs above the water. Changes h and flat."""
    before, x, y = h.copy(), X0 + np.arange(W) * TERRAIN_M, Y1 - np.arange(H) * TERRAIN_M
    done = np.zeros(h.shape, bool)
    lakes = sorted(lakes, key=lambda p: -p.area)     # where two meet, the larger one wins
    for p in lakes:
        a, b, c, d = p.bounds
        j0, j1, i0, i1 = int((a - X0) // TERRAIN_M), int((c - X0) // TERRAIN_M), int((Y1 - d) // TERRAIN_M), int((Y1 - b) // TERRAIN_M)
        j, i = (v.ravel() for v in np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)))
        ok = (i >= 0) & (j >= 0) & (i < H - 1) & (j < W - 1)
        i, j = i[ok], j[ok]
        shapely.prepare(p)
        wet = shapely.intersects(p, shapely.box(x[j], y[i + 1], x[j + 1], y[i]))
        i, j = i[wet], j[wet]
        if not len(i):
            continue
        gx, gy = np.meshgrid(np.arange(a, c, 15), np.arange(b, d, 15))
        inside = shapely.contains_xy(p, gx.ravel(), gy.ravel())
        rows, cols = np.r_[i, i + 1, i, i + 1], np.r_[j, j, j + 1, j + 1]
        seen = ndi.map_coordinates(before, [(Y1 - gy.ravel()[inside]) / TERRAIN_M, (gx.ravel()[inside] - X0) / TERRAIN_M], order=1) if inside.any() else before[rows, cols]
        level, met = round(max(.5, float(np.percentile(seen, 10))), 1), h[rows, cols][done[rows, cols]]
        if len(met) and abs(met - level).min() < 4:  # one sheet of water, mapped in pieces
            level = met[abs(met - level).argmin()]
        free = (before[rows, cols] > 0) & ~done[rows, cols]          # the sea stays at 0
        h[rows[free], cols[free]] = level
        done[rows[free], cols[free]] = True
    for r, c in {(r, c) for i, j in zip(*np.nonzero(np.abs(h - before) > .01)) for r in {i // step, (i - 1) // step} for c in {j // step, (j - 1) // step}}:
        if 0 <= r < flat.shape[0] and 0 <= c < flat.shape[1]:
            b = h[r * step:r * step + step + 1, c * step:c * step + step + 1]
            flat[r, c] = np.ptp(b) < .01


def main():
    _, ov = unpack((OUT / "overview.bin").read_bytes())
    index = json.loads((OUT / "index.json").read_text())
    kinds = {LAND: [], FOREST: [], WATER: []}
    for i, rings in packed_polygons(ov, "a"):
        if ov["a_kind"][i] in kinds:
            kinds[ov["a_kind"][i]].append(rings)
    roofs = []
    for t, (tx, ty, *_) in enumerate(index["tiles"]):
        _, s = unpack((OUT / "tiles" / f"{t}.bin").read_bytes())
        roofs += [r for _, r in packed_polygons(s, "b", .1, ((tx + .5) * TILE_M, (ty + .5) * TILE_M))]
    dsm = surface()
    land = share(burn(kinds[LAND])) >= .5
    land[[0, -1]] = land[:, [0, -1]] = False
    built, wood = share(burn(roofs)), share(burn(kinds[FOREST]))
    lakes = [r for r in kinds[WATER] if np.ptp(r[0], axis=0).min() > 90]
    lake = burn(lakes, range(1, len(lakes) + 1))[TERRAIN_M // FINE // 2::TERRAIN_M // FINE, TERRAIN_M // FINE // 2::TERRAIN_M // FINE]
    prior = np.maximum(dsm - CANOPY_M * np.clip(wood * 1.5, 0, 1), .5)
    weight = .25 * np.clip(1 - built * 4, .02, 1) * np.where(wood > .1, .08, 1)
    for i in np.unique(lake[lake > 0]):   # still water is level
        m = lake == i
        lo, mid, hi = np.percentile(dsm[m], [10, 50, 90])
        prior[m] = mid if hi - lo < 4 else dsm[m]
        weight[m] = 20
    level = rivers() & land
    prior[level], weight[level] = RIVER_M, 20
    lines = contours()
    h = clip_to_bands(solve(land, prior, weight, lines), land, lines)
    for i in np.unique(lake[lake > 0]):
        m = lake == i
        lo, mid, hi = np.percentile(dsm[m], [10, 50, 90])
        if hi - lo < 4:
            h[m & land] = mid
    h = np.where(land, np.maximum(h, .5), 0)
    h[level] = RIVER_M
    h, flat = settle(h, level)
    level_lakes(h, flat, still(ov))
    dm = np.rint(h * 10).astype(int)
    (OUT / "terrain.bin").write_bytes(pack({
        "grid": ("i4", [X0, Y1, TERRAIN_M, W, H]),
        "h_delta": ("i2", np.diff(dm, axis=1, prepend=0).ravel()),   # decimetres, west to east
        "flat": ("u1", flat.ravel())}))
    print(json.dumps(dict(nodes=[W, H], land_nodes=int(land.sum()), highest_m=round(float(h.max()), 1),
                          median_m=round(float(np.median(h[land])), 1),
                          flat_blocks=round(float(flat[land[:-1:4, :-1:4][:flat.shape[0], :flat.shape[1]]].mean()), 2),
                          kb=round((OUT / "terrain.bin").stat().st_size / 1000))))
    return h


if __name__ == "__main__":
    main()
