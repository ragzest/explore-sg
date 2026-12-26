"""Garden shelters, beach huts, and the palms and umbrellas on Sentosa's beaches. Usage: python pipeline/city/pavilions.py

Small mapped buildings without a use, a height or a name of their own would be drawn as plain boxes. In Gardens by the Bay
they become open shelters, and on the beaches huts under thatch. Their outlines are mapped, the rest is made up.
Run it again after the building tiles, the streets or the trees change. See docs/city/pavilions.md.
"""
import json
import re

import numpy as np
import pyarrow.parquet as pq
import shapely

from common import DEST, RAW, ROOT, UNIT, publish
from config import OUT, TILE_M
from container import unpack
from sentosa import ATTRACTIONS, table
from shore import drawn
from space import Space, polygons

EXITS = "https://data.gov.sg/datasets/d_b39d3a0871985372d7e1637193335da5/view"
CHECKS = [dict(name="Gardens by the Bay, by the Singapore Tourism Board", lon=103.863613, lat=1.282, within=100, url=f"https://data.gov.sg/datasets/{ATTRACTIONS}/view"),
          dict(name="Bayfront station, exit B, by LTA", lon=103.859759, lat=1.282705, within=250, url=EXITS),
          dict(name="Gardens by the Bay station, exit 1, by LTA", lon=103.868587, lat=1.280371, within=250, url=EXITS)]
SHELTER, HUT, CLOSED, PALM, SHADE, LODGE, TOWER, LATTICE, FLORAL = range(9)
BUNGY = "24480fe4"                      # AJ Hackett's tower, mapped as one outline with the building at its foot
PLAZA = {"d2de4165": LATTICE, "d803e3a3": FLORAL, "18bc1b2f": FLORAL}    # the SG50 Lattice, Floral Fantasy and Bayfront Pavilion
LOW = 5.2                               # metres, the top of a lodge. names.py hangs its name below that
GARDENS = shapely.box(3000, -9200, 3900, -8300)
SENTOSA = shapely.box(-2700, -13300, -200, -11350)
SIGNS = ("names", "shopfronts", "shopnames", "mallfronts", "stations", "hawkers")     # parts that draw on the walls of a building
STEP = .2                               # metres per unit of p_w and p_l


def standing(parts):
    """Where the items of other parts are, near the gardens and the beaches."""
    out = [np.empty((0, 2))]
    for part in parts:
        for tile in json.loads((DEST / part / "manifest.json").read_text())["tiles"]:
            t = np.array([int(v) for v in tile.split("_")])
            if -3 <= t[0] <= 2 and -10 <= t[1] <= -5:
                _, s = unpack((DEST / part / f"{tile}.bin").read_bytes())
                out.append(s["p_xy"].reshape(-1, 2) * UNIT + (t + .5) * TILE_M)
    xy = np.concatenate(out)
    return shapely.STRtree(shapely.points(xy))


def estimated_tall():
    """Ids of buildings on Sentosa without a mapped height, use or number of floors that the app draws higher than one floor."""
    index, shapes, tops = json.loads((OUT / "index.json").read_text())["tiles"], [], []
    for i, (tx, ty, *_) in enumerate(index):
        if -2 <= tx <= -1 and -9 <= ty <= -8:
            _, s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())
            shapes += list(polygons(s["b_xy"].reshape(-1, 2) / 10, s["b_n"], s["b_rings"], (np.array([tx, ty]) + .5) * TILE_M))
            tops += list(s["b_top"] / 10)
    tree, tops, out = shapely.STRtree(shapes), np.array(tops), set()
    for r, g in zip(*table("building", ["id", "class", "height", "num_floors"])):
        if r["class"] in (None, "retail") and not r["height"] and not r["num_floors"] and 28 < g.area < 1300:
            hit = tree.query(g.representative_point(), predicate="intersects")
            if len(hit) and tops[hit].max() > 6:
                out.add(r["id"])
    return out


def frame(g):
    """Middle, heading of the long side, width and length of the smallest box round an outline."""
    c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))
    a, b = c[1] - c[0], c[2] - c[1]
    long, short = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a)
    return c[:4].mean(0), np.arctan2(*long) % np.pi, np.hypot(*short), np.hypot(*long)


def apart(xy, gap):
    """Keeps points that are at least `gap` metres from every point kept before."""
    keep = []
    for p in xy:
        if all(np.hypot(*(p - q)) >= gap for q in keep):
            keep.append(p)
    return np.array(keep).reshape(-1, 2)


def main():
    rng = np.random.default_rng(65)
    rows, shapes = table("land", ["class", "names"])
    sand = shapely.union_all([g for r, g in zip(rows, shapes) if r["class"] in ("beach", "sand") and g.intersects(SENTOSA)])
    ground = drawn()
    dry = shapely.difference(shapely.intersection(sand, ground[0]), shapely.union_all([ground[5]]))
    sea = shapely.boundary(ground[0])
    signs, porches = standing(SIGNS), standing(("gardens",))          # those are roofs over a way in
    rows, points = table("infrastructure", ["class"])
    toilets = shapely.STRtree(points[[r["class"] == "toilets" for r in rows]])
    fronts = standing(("shopfronts",))
    tall = estimated_tall()
    items, replaces, left, lodges = [], [], 0, []           # kind, x, y, heading, width, length
    for r, g in zip(*table("building", ["id", "class", "subtype", "height", "num_floors", "names"])):
        if g.geom_type != "Polygon":
            continue
        name, spot = (r["names"] or {}).get("primary"), g.representative_point()
        plain = 9 < g.area < 420 and not r["height"] and not r["num_floors"] and r["class"] in (None, "roof")
        garden, beach = GARDENS.contains(spot) and (r["class"] or name in (None, "Gardens By The Bay")), not name and sand.distance(g) < 12 and SENTOSA.contains(spot)
        mid, turn, w, l = frame(g)
        taken = len(signs.query(g, predicate="dwithin", distance=1.5)) or len(porches.query(g, predicate="dwithin", distance=5))
        if plain and (garden or beach) and g.area >= .8 * w * l and l <= 30 and not taken:
            closed = len(toilets.query(g, predicate="dwithin", distance=4)) > 0
            items.append((CLOSED if closed else SHELTER if garden else HUT, *mid, turn, w, l))
        # Restaurants and shops beside the sand that the map gives no height would be drawn like offices of three to six floors
        elif r["id"][:8] in PLAZA:
            lodges.append((g, spot.coords[0]))
            items.append((PLAZA[r["id"][:8]], *spot.coords[0], 0, 0, len(lodges) - 1))
        elif garden and not r["height"] and not r["class"] and w < 8 and l > 40:
            pass                        # traced from the air: Dragonfly Bridge and a boardwalk, which other parts draw
        elif garden and not r["height"] and not r["num_floors"] and not r["class"] and g.area >= 420:
            lodges.append((g, spot.coords[0]))
            items.append((LODGE, *spot.coords[0], 0, len(fronts.query(g, predicate="dwithin", distance=1.5)) > 0, len(lodges) - 1))
        elif r["id"].startswith(BUNGY) or r["id"] in tall and sand.distance(g) < 25 and SENTOSA.contains(spot):
            lodges.append((g, spot.coords[0]))
            items.append((TOWER if r["id"].startswith(BUNGY) else LODGE, *spot.coords[0], 0, len(fronts.query(g, predicate="dwithin", distance=1.5)) > 0, len(lodges) - 1))
        else:
            left += bool(plain and (garden or beach) and taken)
            continue
        replaces.append(spot.coords[0])
    print(f"{len(items)} buildings, {left} left alone because something is drawn on their walls")

    space, trees = Space(without=False), standing(("trees",))
    replaces = np.array(replaces)[space.built(replaces)]        # the smallest ones never made it into the tiles
    free = lambda p, wall, road: p[~space.built(p, wall) & ~space.road(p, road) & ~space.cycling(p, -road)]
    inside = lambda p, sea_from, sea_to: p[shapely.contains_xy(dry, p) & (shapely.distance(sea, shapely.points(p)) > sea_from) & (shapely.distance(sea, shapely.points(p)) < sea_to)]
    alone = lambda p, gap: p[np.isin(np.arange(len(p)), trees.query(shapely.points(p), predicate="dwithin", distance=gap)[0], invert=True)]
    # Umbrellas in short rows along the water, the way beach clubs put them out
    lines = []
    for line in shapely.get_parts(shapely.line_merge(shapely.intersection(shapely.boundary(shapely.buffer(sea, 15)), dry))):
        if line.geom_type != "LineString" or line.length < 40:
            continue
        s = np.arange(12, line.length - 4, 5.2)
        s = s[(s // 5.2) % 17 < 6]              # six side by side, then a gap
        for off in (0, 1):
            a, b = (shapely.get_coordinates(shapely.line_interpolate_point(line, s + d)) for d in (0, .5))
            t = (b - a) / np.maximum(np.hypot(*(b - a).T), 1e-6)[:, None]
            n = np.column_stack([-t[:, 1], t[:, 0]])
            n *= np.where(shapely.distance(sea, shapely.points(a + n)) < shapely.distance(sea, shapely.points(a)), 1, -1)[:, None]
            lines.append(np.column_stack([a - n * off * 5, np.arctan2(n[:, 0], n[:, 1])]))
    sets = np.concatenate(lines)
    keep = shapely.contains_xy(dry, sets[:, :2]) & ~space.built(sets[:, :2], 3) & ~space.road(sets[:, :2], 2) & ~space.cycling(sets[:, :2], -2)
    keep &= np.isin(np.arange(len(sets)), trees.query(shapely.points(sets[:, :2]), predicate="dwithin", distance=3)[0], invert=True)
    sets = sets[keep]
    chosen = []
    for q in sets:
        if all(np.hypot(*(q[:2] - c[:2])) > 4.2 for c in chosen):
            chosen.append(q)
    items += [(SHADE, *q[:2], q[2] % (2 * np.pi), 0, 0) for q in chosen]
    # Palms in loose groups, off the wet sand
    x0, y0, x1, y1 = dry.bounds
    centres = apart(inside(rng.uniform((x0, y0), (x1, y1), (60000, 2)), 16, 90), 19)
    palms = np.concatenate([centres + rng.normal(0, 3.2, centres.shape) for _ in range(3)])
    palms = apart(alone(free(inside(palms, 12, 120), 2.5, 2), 5), 3.6)
    shade = shapely.STRtree(shapely.points(np.array([c[:2] for c in chosen])))
    palms = palms[np.isin(np.arange(len(palms)), shade.query(shapely.points(palms), predicate="dwithin", distance=2.6)[0], invert=True)]
    items += [(PALM, *p, rng.uniform(0, 2 * np.pi), 0, 0) for p in palms]
    a = np.array(items, float)
    print({n: int((a[:, 0] == k).sum()) for k, n in enumerate(("shelters", "huts", "closed", "palms", "umbrellas", "lodges", "towers", "lattices", "halls"))})
    release = re.search(r"\d{4}-\d\d-\d\d", (ROOT / "pipeline" / "config.py").read_text().split("OVERTURE_RELEASE")[1])[0]
    return a, replaces, release, lodges


def write(a, replaces, release, lodges):
    rings = [shapely.get_coordinates(shapely.orient_polygons(g).exterior.simplify(.3))[:-1] for g, _ in lodges]
    size = np.where(a[:, 0] >= LODGE, 1, STEP)                 # a lodge has its outline in a file of its own, and p_l says which
    publish(
        "pavilions", "Shelters and beach huts", a[:, 1:3], heading=a[:, 3], kind=a[:, 0].astype(int),
        items={"p_w": ("u1", np.rint(a[:, 4] / size)), "p_l": ("u1", np.rint(a[:, 5] / size))},
        extra={"lodges.bin": dict(o_n=("u2", [len(q) for q in rings]), o_xy=("f4", np.concatenate(rings).ravel()), o_in=("f4", np.array([q for _, q in lodges]).ravel()))},
        sources=[dict(name="Building outlines and beaches in Overture Maps, from OpenStreetMap", publisher="OpenStreetMap contributors",
                      url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=release)],
        measured="the size of the SG50 Lattice (almost 50 m wide, 16 m tall, by its award entry), where the shelters, huts and beaches are, and the size of each shelter and hut",
        estimated="what the shelters and huts look like, how high they are, and every palm and umbrella",
        checks=CHECKS, replaces=replaces, stands="any")


if __name__ == "__main__":
    write(*main())
