"""Outlines the hand-made landmark models need beyond their footprints. Usage: python pipeline/shapes.py, whenever data/raw changes.

Writes src/engine/shapes.json, in scene metres: the trees of the Supertree Grove, the OCBC Skyway, the Singapore Flyer's terminal, and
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
TERMINAL = "0d5501ed-70e8-4833-9978-00eb8de2fb1e"   # the Flyer's three-storey terminal, a ring round a garden


def load(name, columns):
    t = pq.read_table(RAW / f"{name}.parquet", columns=[*columns, "geometry"])
    return t.drop(["geometry"]).to_pylist(), project(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)))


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
    # Mapped buildings the models stand in for: Jewel's basement, which is under the ground, and a shop inside its dome
    owners, outlines = load("building", ["names", "level"])
    named = {(r["names"] or {}).get("primary"): g for r, g in zip(owners, outlines) if g.distance(shapely.Point(17408, 32)) < 200}
    assert "Jewel Changi Basement" in named and "FairPrice" in named
    inside = [named["Jewel Changi Basement"].difference(shapely.union_all([named["Jewel Changi Airport"], named["Changi Airport Terminal 1"]])).representative_point(), named["FairPrice"].representative_point()]
    gone = np.round([[t[0], t[1]] for t in sorted(trees)] + [[p.x, p.y] for p in inside], 1).ravel().tolist()
    out = dict(gone=gone, trees=[np.round(t, 1).tolist() for t in sorted(trees)], skyway=sky, terminal=sorted(tiers, key=lambda t: t["base"]))
    path = ROOT / "src" / "engine" / "shapes.json"
    path.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"{path.name}: {len(trees)} trees, {len(sky)} skyway pieces, {len(tiers)} terminal floors, {path.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
