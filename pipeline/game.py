"""Make the places and routes of Game Mode. Usage: python pipeline/game.py, after nav.py, footing.py, waters.py and tours.py.

game.json lists what there is to find and says where the map has it: the id of a landmark, or a label of search.json, or a latitude and longitude.
A place counts as found within `r` metres of it, which reaches at least to the nearest road, path or water that leads there.
Everything lands in src/game/data/places.json, which only Game Mode loads.
"""
import json
import math

import numpy as np
import shapely
from pyproj import Transformer

import tours
from config import ROOT
from nav import BIKE, CAR, CYCLE, NAV

DATA, OUT = ROOT / "public" / "data", ROOT / "src" / "game" / "data" / "places.json"
SEE = {"landmark": 70, "estate": 70, "park": 90, "neighbourhood": 260, "hidden": 35, "waters": 90}   # metres from which it counts as found
FAR = 320                                         # a place farther from any road than this is left out
GATE = 700                                        # metres between two gates of a route, roughly


def scene(lat, lon):
    x, y = Transformer.from_crs(4326, 3414, always_xy=True).transform(lon, lat)
    return x - 28000, y - 38000


def tag(name):
    return "".join(c if c.isalnum() else "-" for c in name.lower()).strip("-")


def thin(points, tolerance=1.5):
    """Fewer points on the same line, in half metres, each as the difference from the one before."""
    line = shapely.simplify(shapely.linestrings(points), tolerance)
    q = np.round(shapely.get_coordinates(line) * 2).astype(int)
    return np.vstack([q[:1], np.diff(q, axis=0)]).ravel().tolist()


def gates(points):
    """Places to pass, evenly spaced, with the end last."""
    line = shapely.linestrings(points)
    n = max(3, min(14, round(line.length / GATE)))
    at = [line.interpolate(k / n, normalized=True) for k in range(1, n + 1)]
    return [[round(p.x), round(p.y)] for p in at]


def main():
    spec = json.loads((ROOT / "pipeline" / "game.json").read_text())
    index, rows = json.loads((DATA / "index.json").read_text()), json.loads((DATA / "search.json").read_text())
    waters = json.loads((DATA / "waters.json").read_text())
    marks, found = {m["id"]: m for m in index["landmarks"]}, {}
    for kind, label, x, y, *_ in rows:
        found.setdefault(label, (kind, x, y))
    hoods = {label: (kind, x, y) for kind, label, x, y, *_ in rows if kind == "h"}
    areas = [(a["name"], shapely.polygons(np.reshape(a["outline"], (-1, 2)))) for a in index["areas"]]
    edges = tours.load()

    # Where a car and a bicycle can really get to
    reach = {}
    for bit in (CAR, BIKE):
        hub = tours.connected(tours.graph(edges, bit))
        reach[bit] = shapely.STRtree([shapely.linestrings(e["p"]) for e in edges if e["flags"] & bit and not e["deep"] and (e["a"] in hub or e["b"] in hub)])

    places, missing = [], []

    def add(kind, id, name, x, y, note="", clue=""):
        at = shapely.points(x, y)
        r, how = SEE[kind], []
        if kind == "waters":
            how = ["b"]
        else:
            for bit, key in ((CAR, "c"), (BIKE, "y")):
                tree = reach[bit]
                gap = float(shapely.distance(at, tree.geometries[tree.nearest(at)]))
                if gap <= FAR:
                    how.append(key)
                    if key == "y" or "y" not in how:
                        r = max(r, math.ceil(gap + 25))
        if not how:
            missing.append(f"{name}: no road within {FAR} m")
            return
        near = min(areas, key=lambda a: float(shapely.distance(a[1], at)))
        places.append(dict(id=id, kind=kind, name=name, x=round(x), y=round(y), r=r, by="".join(how), area="" if kind == "waters" else near[0], **({"note": note} if note else {}), **({"clue": clue} if clue else {})))

    for kind in ("landmark", "estate", "hidden"):
        for id, *rest in spec[kind]:
            if not rest:
                m = marks[id]
                add(kind, id, m["name"], m["x"], m["y"], m["note"])
                continue
            name, label, note, *clue = rest
            if isinstance(label, list):               # latitude and longitude, where the map has no label
                add(kind, id, name, *scene(*label), note, *clue)
                continue
            if label not in found:
                missing.append(f"{name}: {label} is not in search.json")
                continue
            add(kind, id, name, *found[label][1:], note, *clue)
    for kind in ("park", "neighbourhood"):
        for entry in spec[kind]:
            name, label = entry if isinstance(entry, list) else (entry, entry)
            at = (hoods if kind == "neighbourhood" and name == label else found).get(label)
            if not at:
                missing.append(f"{name}: not in search.json")
                continue
            add(kind, f"{kind[0]}-{tag(name)}", name, *at[1:])
    piers = {p["id"]: p for p in waters["places"]}
    for id, in spec["waters"]:
        add("waters", f"w-{id}", piers[id]["name"], piers[id]["x"], piers[id]["y"])

    routes = []
    planned = json.loads((NAV / "tours.json").read_text())
    extra = tours.plan(spec["routes"], edges)
    for mode in ("bicycle", "car"):
        for t in planned[mode] + extra[mode]:
            p = np.reshape(t["points"], (-1, 2))
            step = np.hypot(*np.diff(p, axis=0).T)
            limit = np.array(t["limits"][1:]) / 3.6 if t["limits"] else None
            # Seconds at the speed limit. A bicycle has none here, so its pace is set in the app
            free = round(float((step / np.maximum(4, limit)).sum())) if limit is not None else 0
            d = p[min(len(p) - 1, 3)] - p[0]
            routes.append(dict(id=t["id"], mode=mode, name=t["name"], m=round(float(step.sum())), free=free, heading=round(math.atan2(*d), 2), start=np.round(p[0]).astype(int).tolist(), gates=gates(p), line=thin(p)))
    for t in waters["routes"]:
        p = np.reshape(t["line"], (-1, 2)) / 2
        d = p[3] - p[0]
        routes.append(dict(id=t["id"], mode="boat", boat=t["boat"], name=t["name"], m=round(float(np.hypot(*np.diff(p, axis=0).T).sum())), free=0, heading=round(math.atan2(*d), 2), start=np.round(p[0]).astype(int).tolist(), gates=gates(p), line=thin(p)))

    ids = [p["id"] for p in places]
    assert len(set(ids)) == len(ids), sorted(i for i in ids if ids.count(i) > 1)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    lines = lambda key, items: f'"{key}": [\n' + ",\n".join(json.dumps(i, ensure_ascii=False, separators=(",", ":")) for i in items) + "\n]"
    OUT.write_text("{\n" + lines("places", places) + ",\n" + lines("routes", routes) + "\n}\n")
    print(*missing, sep="\n")
    count = {k: sum(p["kind"] == k for p in places) for k in SEE}
    print(count, f"{OUT.stat().st_size / 1e3:.0f} KB")
    print([(r["id"], r["mode"], r["m"], r["free"], len(r["gates"])) for r in routes])
    print("wide:", [(p["name"], p["r"]) for p in places if p["r"] > SEE[p["kind"]] + 60])
    has = {p["area"] for p in places}
    print("areas without a place:", [a for a, _ in areas if a not in has])


if __name__ == "__main__":
    main()
