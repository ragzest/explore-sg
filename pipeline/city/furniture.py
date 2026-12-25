"""Street furniture: benches, bins, bicycle racks, boards, post boxes, hydrants. Usage: python pipeline/city/furniture.py"""
import collections
import json
import re

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import shapely
from shapely import affinity
from scipy.spatial import cKDTree
from shapely.geometry import Point, box

from common import data_gov, open_data, publish, scene
from linkways import STATIONS
from mapped import HALF_WIDTH, OSM, drawn, layer, roads, settle
from space import Space

RACKS, RECYCLING, PARKS = "d_937424cca6d1617288a82a7aeb89f76d", "d_4dde14826642f49eefff48b7832b90db", "d_14d807e20158338fd578c2913953516e"
# Numbers in p_kind. src/city/furniture/index.ts has the same list
KINDS = ["bench", "waste_basket", "post_box", "drinking_water", "fire_hydrant", "bollard", "board", "map", "guidepost", "rack", "blue_bin", "vending_machine"]
MAPPED = ["bench", "waste_basket", "post_box", "drinking_water", "fire_hydrant", "bollard", "vending_machine", "information", "bicycle_parking"]
APART = {"board": 6, "map": 6, "drinking_water": 6, "rack": 25, "blue_bin": 12}      # metres between two records of one thing
LANE = 40.0                                                                          # a recycling bin needs a lane this near


def rows(path):
    """data.gov.sg files converted from KML keep their columns in an HTML table."""
    for f in json.loads(path.read_text())["features"]:
        if f["geometry"]:
            yield dict(re.findall(r"<th>(\w+)</th> <td>(.*?)</td>", f["properties"]["Description"])), f["geometry"]["coordinates"][:2]


def fit(p, turn, n):
    """The most places of a rack, up to n, that do not run into a building, and the way it then faces."""
    while True:
        rows, k = -(-n // 14), min(14, n)
        for t in (turn, turn + np.pi / 2):
            r = affinity.rotate(box(-k * .3, -rows * 1.45, k * .3, rows * 1.45), -np.degrees(t), origin=(0, 0))
            if n <= 4 or not drawn(affinity.translate(r, p.x, p.y)):
                return n, t
        n = n * 2 // 3


def clear(o, space, said):
    """Moves what stands on the asphalt to the nearest free spot, makes racks smaller that reach into a road, and drops the rest."""
    for k, name in enumerate(KINDS):
        i = np.flatnonzero(o[:, 3] == k)
        # A bollard closes a path at one point, so it moves less. The spot of a recycling bin is a guess anyway
        xy, good = settle(o[i, :2], space, reach={"bollard": 1.5, "blue_bin": 14}.get(name, 5))
        moved = np.hypot(*(xy - o[i, :2]).T) > 0
        # Not onto a thing that already stands there
        o[i, :2] = xy
        if moved.any():
            far, who = cKDTree(o[:, :2]).query(xy[moved], k=2)
            other = np.where(who[:, 0] == i[moved], far[:, 1], far[:, 0])
            good[moved] &= other > .6
        o[i[~good], 3] = -1
        said[f"{name} moved off a road"] += int((moved & good).sum())
        said[f"{name} dropped"] += int((~good).sum())
    o = o[o[:, 3] >= 0]
    left = np.flatnonzero((o[:, 3] == KINDS.index("rack")) & (o[:, 4] > 4))
    while len(left):
        n = o[left, 4]
        wide, deep = np.minimum(14, n) * .3, np.ceil(n / 14) * 1.45
        a, b = (v.ravel() for v in np.meshgrid(np.linspace(-1, 1, 7), np.linspace(-1, 1, 5)))
        s, c = np.sin(o[left, 2]), np.cos(o[left, 2])
        x, y = wide[:, None] * a, deep[:, None] * b
        p = o[left, :2][:, None] + np.stack([x * c[:, None] + y * s[:, None], y * c[:, None] - x * s[:, None]], -1)
        bad = space.road(p.reshape(-1, 2)).reshape(len(left), -1).any(1)
        left = left[bad]
        o[left, 4] = o[left, 4] * 2 // 3
        said["rack made smaller"] += len(left)
        left = left[o[left, 4] > 4]
    return o


def main():
    streets, street_tree = roads()
    lanes, lane_tree = roads(("service", "residential", "unclassified", "living_street"))
    paths = [r["shape"] for r in layer("segment", ["class"], lambda t: pc.is_in(t["class"], pa.array(["footway", "cycleway", "path", "pedestrian"])))]
    path_tree = shapely.STRtree(paths)
    out, said = [], collections.Counter()
    placed = collections.defaultdict(dict)          # kind -> grid cell -> points, to find doubles

    def double(kind, x, y):
        d = APART.get(kind, 1)
        cx, cy = int(x // d), int(y // d)
        cells = placed[kind]
        if any(np.hypot(x - a, y - b) < d for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in cells.get((cx + i, cy + j), ())):
            return True
        cells.setdefault((cx, cy), []).append((x, y))
        return False

    def add(kind, p, n=1, roof=False):
        if not drawn(p, 400):
            return
        if drawn(p, .3):
            said[f"{kind} in a building"] += 1
        elif any(streets[i]["shape"].distance(p) < HALF_WIDTH[streets[i]["class"]] - 1.5 for i in street_tree.query(p.buffer(16))):
            said[f"{kind} on a road"] += 1
        elif double(kind, p.x, p.y):
            said[f"{kind} twice"] += 1
        else:
            # Faces the path beside it
            line = paths[path_tree.nearest(p)]
            q = line.interpolate(line.project(p))
            if p.distance(q) < .4:                  # stands on the line itself: look along it
                q = line.interpolate(min(line.length, line.project(p) + 3))
            turn = np.arctan2(q.x - p.x, q.y - p.y)
            if kind == "rack":
                n, turn = fit(p, turn, min(n, 42))
            out.append((p.x, p.y, turn % (2 * np.pi), KINDS.index(kind), n, roof))

    # ---- the official registers first, so they win over a double in OpenStreetMap
    path, rack_date = data_gov(RACKS, "racks.geojson")
    for a, at in rows(path):
        add("rack", Point(scene(*at)[0]), int(a["RACK_CNT"] or 0) or 10, a["SHLTR_IND"] == "Yes")
    path, park_date = data_gov(PARKS, "parkfac.geojson")
    for f in json.loads(path.read_text())["features"]:
        kind = {"NOTICEBOARD": "board", "MAPBOARD": "map", "DRINKING FOUNTAIN": "drinking_water"}.get(f["properties"]["CLASS"])
        if kind and f["geometry"]:
            add(kind, Point(scene(*f["geometry"]["coordinates"][:2])[0]))
    for r in layer("infrastructure", ["class", "source_tags"], lambda t: pc.is_in(t["class"], pa.array(MAPPED))):
        t, kind = dict(r["source_tags"] or []), r["class"]
        if t.get("indoor") == "yes" or t.get("level", "0") not in ("0", "1"):
            said[f"{kind} indoors by its tags"] += 1
            continue
        if kind == "information":
            kind = {"board": "board", "map": "map", "guidepost": "guidepost"}.get(t.get("information"))
        if kind == "bicycle_parking":
            kind = "rack"
        if kind:
            add(kind, r["shape"].centroid, int(t["capacity"]) if kind == "rack" and t.get("capacity", "").isdigit() else 10, t.get("covered") == "yes")
    # ---- one blue bin for each HDB block in NEA's list. The list gives the block, so the bin goes beside its nearest lane
    path, bin_date = data_gov(RECYCLING, "recycling.geojson")
    blocks = 0
    for a, at in rows(path):
        p = Point(scene(*at)[0])
        home = drawn(p)
        if not home:
            said["blue_bin without a block"] += 1
            continue
        lane = lanes[lane_tree.nearest(home[0])]["shape"]
        if lane.distance(home[0]) > LANE:
            said["blue_bin without a lane"] += 1
            continue
        blocks += 1
        wall, kerb = shapely.shortest_line(home[0], lane).coords
        v = np.array(kerb) - np.array(wall)
        gap = np.hypot(*v)
        add("blue_bin", Point(np.array(wall) + v / (gap or 1) * min(1.4, max(.8, gap - 3.6))))
    o = clear(np.array(out, float), Space(), said)
    publish("furniture", "Street furniture", o[:, :2], heading=o[:, 2], kind=o[:, 3].astype(int), items={"p_n": ("u1", o[:, 4]), "p_roof": ("u1", o[:, 5])},
            sources=[OSM, open_data("LTA Bicycle Rack", "Land Transport Authority", RACKS, rack_date), open_data("Park Facilities", "National Parks Board", PARKS, park_date),
                     open_data("Recycling Bins", "National Environment Agency", RECYCLING, bin_date)],
            measured="where benches, litter bins, bicycle racks, boards, post boxes, drinking fountains, hydrants, bollards and vending machines stand, the size of the racks, and which HDB blocks have a recycling bin",
            estimated="how everything looks and faces, the parked bicycles, and the exact spot of each recycling bin beside its block. Most benches and litter bins are not mapped yet, so many are missing",
            checks=[dict(name=f"{n} MRT station", lat=a, lon=b, within=300, url=f"https://en.wikipedia.org/wiki/{n}_MRT_station") for n, a, b in STATIONS], stands="land")
    print({k: int((o[:, 3] == i).sum()) for i, k in enumerate(KINDS)}, dict(said))


if __name__ == "__main__":
    main()
