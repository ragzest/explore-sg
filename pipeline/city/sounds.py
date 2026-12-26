"""What is heard where. Usage: python pipeline/city/sounds.py, after build.py and pipeline/city/voices.py

Two kinds of data come out: places that make a sound of their own (hawker centres, crossings, building sites, fountains,
bird roosts), and a map of the island that says how loud traffic, sea, forest and so on are at every spot.
"""
import json
import math

import numpy as np
import pyarrow.parquet as pq
import rasterio.features
import shapely
from rasterio.transform import from_origin
from scipy import ndimage, signal
from scipy.spatial import cKDTree
from shapely.geometry import shape

import recordings
import voices
from common import DEST, ROOT, UNIT, data_gov, open_data, publish, scene
from config import OVERTURE_RELEASE, RAW, TERRAIN_BOX, TILE_M
from container import unpack
from play import BASKET, DRAGON, HALF, SEESAW, SMALL
from shopfronts import BLADE, TABLES

HAWKER, CROSSING, SITE, FOUNTAIN, ROOST, PLAY, BALL, COFFEE = range(8)
SETS = {"hawker": "d_4a086da0a5553be1d89383cd90d07ecd", "signals": "d_44cc2bba6131f9057fb92f367eba69ed", "sites": "d_e4aaf26891bfe398666f7a96fe81a972"}
CELL = 50
X0, Y0, X1, Y1 = TERRAIN_BOX
W, H = (X1 - X0) // CELL, (Y1 - Y0) // CELL
TO = from_origin(X0, Y1, CELL, CELL)
# LTA fits sound to about 1,300 crossings (Ministry of Transport, 2022) but does not publish which
AUDIBLE = 1300
# Where NParks says oriental pied hornbills live, https://www.nparks.gov.sg/florafaunaweb/fauna/1/7/174: longitude, latitude, reach in metres, how common (of 10).
# Most are on Pulau Ubin and around Changi Village. The numbers are estimates
HORNBILLS = [(103.960, 1.412, 4000, 10), (103.987, 1.389, 1200, 8), (103.727, 1.446, 1200, 3), (103.812, 1.358, 3500, 2)]
# Vehicles per hour and speed in km/h for one mapped line, by class: expressway, trunk, primary, secondary, tertiary, small,
# service. A divided road is two lines. Rounded guesses, because LTA does not publish counts for each road
FLOW = {0: (5000, 85), 1: (2500, 65), 2: (1500, 50), 3: (1000, 45), 4: (500, 40), 5: (100, 30), 6: (15, 20)}
# Trees where Javan mynas are on record as gathering at dusk
ROOSTS = [("Orchard Road at Paragon", 1.30365, 103.83554), ("Potong Pasir", 1.33130, 103.86900)]
AREA = dict(land=0, far=1, park=2, forest=3, grass=4, water=5, sand=6, wetland=11, golf=12)
OSM = "https://www.openstreetmap.org/#map=18/%s/%s"
# Buildings of that name in OpenStreetMap
CHECKS = [("Newton Food Centre", 1.31212, 103.83955, 80), ("Chomp Chomp Food Centre", 1.36424, 103.86654, 80), ("Old Airport Road Food Centre", 1.30823, 103.88588, 100),
          ("Changi Village Hawker Centre", 1.38908, 103.98820, 100), ("Bukit Panjang Hawker Centre", 1.37759, 103.77253, 80), ("Boon Lay Market", 1.34532, 103.71288, 100)]


def layer(shapes):
    shapes = [g for g in shapes if not g.is_empty]
    return rasterio.features.rasterize(shapes, (H, W), transform=TO, all_touched=True, dtype="u1").astype(bool) if shapes else np.zeros((H, W), bool)


def base_areas(s):
    """Ground areas of the base map by kind, in scene metres."""
    xy, counts, c, r, out = s["a_xy"].reshape(-1, 2).astype(float), s["a_n"].astype(int), 0, 0, {}
    for kind, rings in zip(s["a_kind"].tolist(), s["a_rings"].astype(int)):
        parts = []
        for _ in range(rings):
            parts.append(xy[c:c + counts[r]])
            c += counts[r]
            r += 1
        out.setdefault(kind, []).append(shapely.make_valid(shapely.Polygon(parts[0], parts[1:])))
    return out


def spread(a, metres):
    return ndimage.gaussian_filter(a.astype("f4"), metres / CELL)


def near(mask, metres):
    """1 on the mask, falling to half at `metres` from it."""
    return 1 / (1 + (ndimage.distance_transform_edt(~mask) * CELL / metres) ** 2)


def traffic():
    """Daytime road noise in dB(A), with the published British method (Calculation of Road Traffic Noise, 1988) that Singapore studies also use.

    It gives the level 13.5 m from an endless road. Here every metre of road carries its share, so bends and junctions add up.
    """
    power = np.zeros((H, W))
    root = ROOT / "public" / "data"
    index = json.loads((root / "index.json").read_text())["tiles"]
    # Main roads are in the overview in metres, small ones in the tiles in tenths of a metre from the middle
    sheets = [(unpack((root / "overview.bin").read_bytes())[1], 1, np.zeros(2))]
    sheets += [(unpack((root / "tiles" / f"{i}.bin").read_bytes())[1], .1, (np.array(t[:2]) + .5) * TILE_M) for i, t in enumerate(index)]
    for s, unit, mid in sheets:
        at = 0
        for n, cls in zip(s["l_n"].astype(int), s["l_cls"].tolist()):
            xy = s["l_xy"][at * 2:(at + n) * 2].reshape(-1, 2) * unit + mid
            at += n
            if cls not in FLOW or n < 2:
                continue
            flow, v = FLOW[cls]
            heavy = 1 + 5 * 10 / v
            level = 42.2 + 10 * math.log10(flow) + 33 * math.log10(v + 40 + 500 / v) + 10 * math.log10(heavy) - 68.8
            step = np.hypot(*np.diff(xy, axis=0).T)
            k = np.maximum(1, np.ceil(step / 12).astype(int))
            f = np.concatenate([(np.arange(m) + .5) / m for m in k])
            j = np.repeat(np.arange(len(k)), k)
            p = xy[j] + (xy[j + 1] - xy[j]) * f[:, None]
            col, row = ((p[:, 0] - X0) // CELL).astype(int), ((Y1 - p[:, 1]) // CELL).astype(int)
            ok = (col >= 0) & (col < W) & (row >= 0) & (row < H)
            np.add.at(power, (row[ok], col[ok]), ((step / k)[j] * 10 ** (level / 10) * 13.5 / math.pi)[ok])
    n = 24
    r2 = (np.add.outer(np.arange(-n, n + 1) ** 2, np.arange(-n, n + 1) ** 2)) * CELL ** 2
    # Half a cell of distance on the road itself. Buildings and trees in between take off another 9 dB by 300 m
    kernel = 1 / (r2 + 20 ** 2) * np.exp(-np.sqrt(r2) / 145)
    return 10 * np.log10(np.maximum(signal.fftconvolve(power, kernel, "same"), 1))


def homes_and_people():
    """Floor space per cell: homes, then shops and offices, then factories."""
    s = unpack((ROOT / "public" / "data" / "overview.bin").read_bytes())[1]
    index = json.loads((ROOT / "public" / "data" / "index.json").read_text())["tiles"]
    out = np.zeros((3, H, W), "f4")
    xy, counts, c, r = s["b_xy"].reshape(-1, 2).astype(float), s["b_n"].astype(int), 0, 0
    group = {1: 0, 4: 0, 5: 0, 3: 1, 6: 1, 7: 1, 13: 1, 8: 2}
    for i, rings in enumerate(s["b_rings"].astype(int)):
        ring = xy[c:c + counts[r]]
        c += counts[r:r + rings].sum()
        r += rings
        g = group.get(int(s["b_cat"][i]))
        if g is None:
            continue
        x, y = ring.mean(0)
        col, row = int((x - X0) // CELL), int((Y1 - y) // CELL)
        if 0 <= col < W and 0 <= row < H:
            a = .5 * abs(np.dot(ring[:, 0], np.roll(ring[:, 1], 1)) - np.dot(ring[:, 1], np.roll(ring[:, 0], 1)))
            out[g, row, col] += a * max(1, int(s["b_levels"][i]))
    return out


def clusters(xy, metres):
    """Middle of every group of points that hang together."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    pairs = cKDTree(xy).query_pairs(metres, output_type="ndarray")
    _, k = connected_components(coo_matrix((np.ones(len(pairs)), pairs.T), (len(xy),) * 2), directed=False)
    return np.array([xy[k == i].mean(0) for i in range(k.max() + 1)])


def drawn(part, which):
    """Where another part puts certain things, so that what is heard is also seen. `which` picks them by kind."""
    out = []
    for f in sorted((DEST / part).glob("*_*.bin")):
        s = unpack(f.read_bytes())[1]
        if "p_xy" in s:
            out.append((s["p_xy"].reshape(-1, 2) * UNIT + (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M)[which(s["p_kind"])])
    return np.concatenate(out)


def places():
    out, dates = {}, {}

    def features(key):
        path, dates[key] = data_gov(SETS[key], f"{key}.geojson")
        return [f for f in json.loads(path.read_text())["features"] if f["geometry"]]
    rows = [f for f in features("hawker") if f["properties"]["STATUS"].startswith("Existing")]
    out[HAWKER] = scene(*np.array([f["geometry"]["coordinates"][:2] for f in rows]).T)
    rows = [f for f in features("signals") if "edestrian" in (f["properties"]["TYP_NAM"] or "")]
    crossings = clusters(scene(*np.array([f["geometry"]["coordinates"][:2] for f in rows]).T), 40)
    stations = np.array([(s["x"], s["y"]) for s in json.loads((ROOT / "public" / "data" / "index.json").read_text())["stations"]])
    out[CROSSING] = crossings[np.argsort(cKDTree(stations).query(crossings)[0], kind="stable")[:AUDIBLE]]
    blocks = np.array([shape(f["geometry"]).representative_point().coords[0][:2] for f in features("sites")])
    out[SITE] = clusters(scene(*blocks.T), 120)
    infra = pq.read_table(RAW / "infrastructure.parquet", columns=["class", "geometry"]).to_pylist()
    points = np.array([shapely.from_wkb(r["geometry"]).representative_point().coords[0][:2] for r in infra if r["class"] == "fountain"])
    out[FOUNTAIN] = scene(*points.T)
    out[ROOST] = scene([p[2] for p in ROOSTS], [p[1] for p in ROOSTS])
    out[PLAY] = clusters(drawn("play", lambda k: (k >= SMALL) & (k <= SEESAW) | (k == DRAGON)), 30)
    out[BALL] = clusters(drawn("play", lambda k: (k == BASKET) | (k == HALF)), 30)
    # Coffee shops and the like: rows of tables, one place for every 60 m
    tables = drawn("shopfronts", lambda k: (k < BLADE) & (k & TABLES > 0))
    _, cell, n = np.unique(tables // 60, axis=0, return_inverse=True, return_counts=True)
    out[COFFEE] = np.column_stack([np.bincount(cell.ravel(), axis) / n for axis in tables.T])
    # The two ends of every runway long enough for airliners or jets, east and north
    runways = []
    for r in infra:
        g = shapely.from_wkb(r["geometry"])
        if r["class"] == "runway" and g.geom_type == "LineString":
            a, b = scene(*np.array(g.coords)[[0, -1], :2].T)
            # Sembawang, in the north, is a helicopter base
            if np.hypot(*(b - a)) > 1200 and not (-6000 < a[0] < -500 and a[1] > 8000):
                runways.append([*a, *b])
    return out, dates, np.array(runways), len(crossings)


def main():
    if not (RAW / "infrastructure.parquet").exists():
        import download
        RAW.mkdir(parents=True, exist_ok=True)
        download.overture("infrastructure", "base/infrastructure", download.s3())
    found, dates, runways, crossings = places()
    print({k: len(v) for k, v in found.items()}, "of", crossings, "crossings;", len(runways), "runways")
    s = unpack((ROOT / "public" / "data" / "overview.bin").read_bytes())[1]
    kinds = base_areas(s)
    mask = {k: layer(kinds.get(v, [])) for k, v in AREA.items()}
    sea = ~(mask["land"] | mask["far"])
    # The sea is where a wave has room: narrow inlets and river mouths are left out
    sea = ndimage.binary_opening(sea, iterations=3)
    home, shops, works = homes_and_people()
    noise = traffic()

    def full(a, top):
        return np.clip(a / top, 0, 1)
    maps = {
        "traffic": np.clip((noise - 35) / 50, 0, 1),                                                    # 35 to 85 dB(A)
        "sea": near(sea, 70) * np.where(ndimage.binary_dilation(mask["sand"], iterations=2), 1, .45),    # beaches are louder than sea walls
        "water": full(spread(mask["water"] & ~sea, 40), .8),
        "forest": full(spread(mask["forest"] | mask["wetland"], 90), .9),
        "garden": full(spread(mask["park"] | mask["grass"] | mask["golf"] | mask["forest"], 80) + .25 * full(spread(home, 80), 3000), .8),
        "marsh": near(mask["wetland"], 60),
        "homes": full(spread(home, 70), 6000),
        "shops": full(spread(shops, 60), 9000),
        "works": full(spread(works, 80), 3000),
    }
    grid = {k: ("u1", np.rint(v * 31).astype("u1").ravel() * 8) for k, v in maps.items()}
    grid["box"] = ("i4", np.array([X0, Y1, W, H, CELL]))
    grid["hornbills"] = ("i4", np.column_stack([np.rint(scene(*np.array(HORNBILLS)[:, :2].T)), np.array(HORNBILLS)[:, 2:]]).astype(int).ravel())
    grid["runways"] = ("i4", np.rint(runways).astype(int).ravel())
    xy = np.concatenate([found[k] for k in sorted(found)])
    kind = np.concatenate([np.full(len(found[k]), k) for k in sorted(found)])

    def gov(name, who, key):
        return open_data(name, who, SETS[key], dates[key])
    publish(
        "sounds", "Sounds of the city", xy, kind=kind, extra={"map.bin": grid, **voices.files(), **recordings.files()}, stands="any",
        sources=[gov("Hawker Centres", "National Environment Agency", "hawker"), gov("LTA Traffic Signal Aspect", "Land Transport Authority", "signals"),
                 gov("HDB Under Construction Buildings", "Housing & Development Board", "sites"),
                 dict(name="OpenStreetMap", publisher="OpenStreetMap contributors, through Overture Maps", url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10]),
                 *recordings.SOURCES],
        measured="where hawker centres, signalled crossings, HDB building sites, fountains, playgrounds, basketball courts, HDB blocks with shops, runways, roads, coast, forest and water are",
        estimated=voices.ESTIMATED,
        checks=[dict(name=n, lat=a, lon=b, within=w, url=OSM % (a, b)) for n, a, b, w in CHECKS])
    (DEST / "sounds" / "LICENCE.txt").write_text(recordings.notice())
    return maps, noise


if __name__ == "__main__":
    main()
