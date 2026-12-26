"""Outlines the hand-made landmark models need beyond their footprints. Usage: python pipeline/shapes.py, whenever data/raw changes.

Writes src/engine/shapes.json, in scene metres: the trees of the Supertree Grove, the OCBC Skyway, the Singapore Flyer's terminal,
the halls, arcade and pavilions of Marina Bay Sands, two shops beside the Merlion, two memorials and three bridges, and
`gone`: points inside mapped buildings that are not drawn because a model stands there.
Source: Overture Maps, from OpenStreetMap (ODbL 1.0).
"""
import json

import numpy as np
import pyarrow.parquet as pq
import shapely

from build import project
from config import RAW, ROOT

GREEN = "#76C82E"                                   # the colour every mapped piece of a Supertree has
GROVE = (3410, -8624, 90)                           # x, y, reach
# The other six trees, three each in the Silver and the Golden Garden: x, y, top, radius at the foot. The silver ones are mapped
# as plain round buildings, 26 to 30 m high. The golden ones are not mapped: they stand in the middle of the three circles that
# make up a building's outline, where satellite heights show three peaks. Their heights are estimates.
SILVER = [(3340.2, -8356.6, 26, 2.6), (3363.3, -8352.5, 26, 2.6), (3367.6, -8375.2, 30, 3)]
GOLDEN = [(3599.3, -8556.6, 26, 2.6), (3631.1, -8562.8, 32, 3), (3614.5, -8589.6, 30, 2.8)]
TERMINAL = "0d5501ed-70e8-4833-9978-00eb8de2fb1e"   # the Flyer's three-storey terminal, a ring round a garden
LOBBIES = ["w827847308", "w827847309"]              # the hotel's glass halls between its towers
MEMORIALS = ("06800cfb-5853-4ecf-a208-c37426f168c1", "67b8f41b-936e-42ff-ae17-0f1616ba9a4f")
# Places of worship and a pagoda that are mapped as plain outlines
WORSHIP = dict(thianhock="42e8ba0a-9696-4623-a8e7-e7ac11116d8f", chijmes="f0b46bbf-4994-4dfa-9507-703287f61ef0",
               shepherd="70c1db00-56e1-4642-aca9-9afc1f50f29b", pagoda="853b741b-a775-4f99-b7d6-4389c3befaef")
# From end to end along the middle, x and y: as OpenStreetMap has the paths of Cavenagh and Anderson Bridge and the lanes of Elgin Bridge
BRIDGES = dict(cavenagh=[2103.1, -8085, 2133.1, -8139], anderson=[2165, -8009, 2220, -8053], elgin=[1797, -7808.5, 1761.5, -7864])
KIOSKS = ("069660fb-34ad-4cbb-898c-44cde294378a", "67436c5b-c6c0-4d9e-ab2d-a846343f74b8")


def load(name, columns):
    t = pq.read_table(RAW / f"{name}.parquet", columns=[*columns, "geometry"])
    return t.drop(["geometry"]).to_pylist(), project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))


def axis(g):
    """Middle of the smallest box round an outline, and the direction of its longer side: x, y, east, north."""
    box = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g))
    side = max((box[1] - box[0], box[2] - box[1]), key=lambda v: np.hypot(*v))
    return [*np.round((box[0] + box[2]) / 2, 1).tolist(), *np.round(side / np.hypot(*side), 4).tolist()]


def main():
    rows, shapes = load("building_part", ["height", "min_height", "facade_color", "building_id"])
    trees = []                                      # x, y, top, radius at the foot
    x, y, reach = GROVE
    for r, g in zip(rows, shapes):
        if r["facade_color"] != GREEN or not shapely.dwithin(g, shapely.Point(x, y), reach):
            continue
        c, size = g.envelope.centroid, max(np.ptp(shapely.get_coordinates(g), axis=0)) / 2
        near = next((t for t in trees if np.hypot(t[0] - c.x, t[1] - c.y) < 5), None)
        if near is None:
            trees.append([c.x, c.y, r["height"], size])
        else:
            near[2], near[3] = max(near[2], r["height"]), min(near[3], size)
    assert len(trees) == 12, f"the grove has twelve trees, found {len(trees)}"
    tiers = []                                      # the floors differ by the building's part, not its id: one part of the wheel shares it
    for r, g in zip(rows, shapes):
        if r["building_id"] == TERMINAL and shapely.get_num_interior_rings(g):
            rings = [shapely.get_exterior_ring(g), shapely.get_interior_ring(g, 0)]
            tiers.append(dict(base=r["min_height"] or 0, top=r["height"], rings=[np.round(shapely.get_coordinates(q.simplify(.2))[:-1], 1).ravel().tolist() for q in rings]))
    assert len(tiers) == 3
    ways, lines = load("segment", ["names"])
    sky = [g for r, g in zip(ways, lines) if (r["names"] or {}).get("primary") == "OCBC Skyway"]
    sky = [np.round(shapely.get_coordinates(g), 1).ravel().tolist() for g in sorted(sky, key=lambda g: -g.length)[:2]]
    # Marina Bay Sands beside the bay: the shopping arcade, three halls with stepped roofs, and two pavilions on the water
    ref = lambda r: r["sources"][0]["record_id"].split("@")[0]
    blocks, areas = load("building", ["id", "sources"])
    by = {ref(r): (r["id"], g) for r, g in zip(blocks, areas) if r["sources"][0]["record_id"] and shapely.dwithin(g, shapely.Point(2850, -8420), 400)}
    flat = lambda ring, tidy=.3: np.round(shapely.get_coordinates(ring.simplify(tidy))[:-1], 1).ravel().tolist()
    outer = lambda g, tidy=.3: flat(shapely.get_exterior_ring(shapely.orient_polygons(g)), tidy)
    arcade, halls = by["r2298319"][1], [by[k] for k in ("w172014440", "w172014442", "w172014438")]
    steps = [(r["height"], g) for r, g in zip(rows, shapes) if r["building_id"] in {h[0] for h in halls} and r["height"] > 25]
    edge = shapely.get_coordinates(shapely.get_exterior_ring(arcade).simplify(1))[:-1]
    near = lambda x, y: int(np.hypot(*(edge - (x, y)).T).argmin())
    i, j = near(2966, -8168), near(2653, -8607)     # the two ends of the front on the bay
    ways = [np.roll(edge, -i, axis=0)[:(j - i) % len(edge) + 1], np.roll(edge[::-1], i + 1, axis=0)[:(i - j) % len(edge) + 1]]
    front = min(ways, key=lambda w: w[:, 0].mean())
    sands = dict(arcade=outer(arcade), oculus=flat(shapely.get_interior_ring(arcade, 0), .5), front=np.round(front, 1).ravel().tolist(),
                 halls=[outer(g) for _, g in halls], steps=[dict(h=h, ring=outer(g)) for h, g in steps],
                 atria=[outer(by[k][1]) for k in LOBBIES],
                 crystal=outer(by["w172013197"][1]), apple=np.round([*by["w821764692"][1].centroid.coords[0]], 1).tolist())
    stood = [arcade.difference(shapely.union_all([g for _, g in halls])), *[g for _, g in steps], by["w172013197"][1], by["w821764692"][1]]
    stood += [by[k][1] for k in LOBBIES]
    stood += [g.difference(shapely.union_all([q for _, q in steps] + [arcade])) for _, g in halls]

    # Two small shops beside the Merlion, mapped without a height
    kiosks = [g for r, g in zip(blocks, areas) if r["id"] in KIOSKS]
    assert len(kiosks) == 2
    stood += kiosks

    # Mapped buildings the models stand in for: Jewel's basement, which is under the ground, and a shop inside its dome
    owners, outlines = load("building", ["names", "level"])
    named = {(r["names"] or {}).get("primary"): g for r, g in zip(owners, outlines) if g.distance(shapely.Point(17408, 32)) < 200}
    assert "Jewel Changi Basement" in named and "FairPrice" in named
    inside = [named["Jewel Changi Basement"].difference(shapely.union_all([named["Jewel Changi Airport"], named["Changi Airport Terminal 1"]])).representative_point(), named["FairPrice"].representative_point()]
    # The Civilian War Memorial and the Cenotaph, and the ends of three bridges over the Singapore River
    owners, outlines = load("building", ["id"])
    ids = {r["id"]: g for r, g in zip(owners, outlines) if r["id"] in (*MEMORIALS, *WORSHIP.values())}
    assert len(ids) == len(MEMORIALS) + len(WORSHIP)
    memorials = [ids[k] for k in MEMORIALS]
    pieces, areas = load("building_part", ["building_id"])
    for k, g in ids.items():                        # a mapped building is drawn as its parts, and as what is left between them
        parts = [q for r, q in zip(pieces, areas) if r["building_id"] == k]
        rest = g.difference(shapely.union_all(parts))
        stood += parts + ([rest] if rest.area > 1 else [])
    civic = dict(worship={k: axis(ids[v]) for k, v in WORSHIP.items()}, memorials=[outer(g, .5) for g in memorials], bridges=BRIDGES)

    gone = np.round([[t[0], t[1]] for t in sorted(trees)] + [[t[0], t[1]] for t in SILVER] + [[p.x, p.y] for p in inside + [shapely.Point(2196.6, -8149.6)] + [g.representative_point() for g in stood]], 1).ravel().tolist()
    out = dict(gone=gone, sands=sands, kiosks=[outer(g) for g in kiosks], trees=[np.round(t, 1).tolist() for t in sorted(trees)], sisters=[*SILVER, *GOLDEN], skyway=sky, civic=civic, terminal=sorted(tiers, key=lambda t: t["base"]))
    path = ROOT / "src" / "engine" / "shapes.json"
    path.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"{path.name}: {len(trees)} trees, {len(sky)} skyway pieces, {len(tiers)} terminal floors, {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
