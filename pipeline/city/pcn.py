"""The surface of park connectors and cycling paths. Usage: python pipeline/city/pcn.py, after nav.py, footing.py and streets.py

Lines are those of public/data/nav, because riders follow them. NParks says which of them are park connectors.
Then run `trees.py clear`, which keeps trunks and shrubs off what is drawn here. See docs/city/pcn.md.
"""
import json

import numpy as np
import shapely
import shapely.ops
from shapely.strtree import STRtree

from common import data_gov, open_data, publish, scene
from config import OUT, OVERTURE_RELEASE, TILE_M
from container import unpack
from space import STREET, Space, polygons
from spans import items, spans

BIKE, BRIDGE, CYCLE = 2, 16, 128                # bits of e_flags in nav.py
RED = 5                                         # p_kind of LTA's red cycling paths, which the street files draw
NEAR = 12                                       # metres between a path and NParks' line, which is only indicative
HALF = {True: 1.5, False: 1.2}                  # metres to each side, for a park connector and for another cycling path. Estimates
LEAST = .5                                      # a narrower gap keeps the plain path that the street files draw
STEP, CELL = 2, .1                              # metres between two looks along a path, and across it
GAP = .15                                       # metres left between the path and a kerb or a wall
TAPER = .12                                     # how fast the width may change
KIND_PCN, KIND_CYCLE = 1, 2
DATASET = "d_a69ef89737379f231d2ae93fd1c5707f"
CHECKS = [("Punggol Waterway Park", 1.4115, 103.9053), ("East Coast Park", 1.3010, 103.9120), ("Bishan-Ang Mo Kio Park", 1.3630, 103.8450),
          ("Ulu Pandan Park Connector", 1.3170, 103.7640)]


def network():
    """Paths for bicycles on the ground: lines, and whether they are mapped as cycleways."""
    out, cycle = [], []
    for f in sorted((OUT / "nav").glob("*_*.bin")):
        s, mid = unpack(f.read_bytes())[1], (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M
        n = s["e_n"].astype(int)
        g = shapely.linestrings(s["e_xy"].reshape(-1, 2) / 10 + mid, indices=np.repeat(np.arange(len(n)), n))
        use = (s["e_cls"] == 7) & (s["e_flags"] & BIKE > 0) & (s["e_flags"] & BRIDGE == 0) & (s["e_level"] == 5)
        out.append(g[use])
        cycle.append(s["e_flags"][use] & CYCLE > 0)
    return np.concatenate(out), np.concatenate(cycle)


def official():
    path, date = data_gov(DATASET, "park_connectors.geojson")
    rows = [shapely.geometry.shape(f["geometry"]) for f in json.loads(path.read_text())["features"] if f["geometry"]]
    return shapely.transform(shapely.get_parts(np.array(rows, object)), lambda c: scene(*c[:, :2].T)), date


def alongside(line, tree):
    """Share of each line that runs within NEAR metres of an official one, in the same direction."""
    many = np.maximum(3, np.ceil(shapely.length(line) / 8).astype(int))
    own = np.repeat(np.arange(len(line)), many)
    t = (np.arange(len(own)) - np.repeat(np.cumsum(many) - many, many) + .5) / many[own]
    at = shapely.line_interpolate_point(line[own], t, normalized=True)
    way = lambda g, p: shapely.get_coordinates(shapely.line_interpolate_point(g, shapely.line_locate_point(g, p) + .5)) - shapely.get_coordinates(shapely.line_interpolate_point(g, np.maximum(shapely.line_locate_point(g, p) - .5, 0)))
    i, j = tree.query(at, predicate="dwithin", distance=NEAR)
    a, b = way(line[own[i]], at[i]), way(tree.geometries[j], at[i])
    same = np.abs((a * b).sum(1)) > .8 * np.hypot(*a.T) * np.hypot(*b.T)
    hit = np.zeros(len(at), bool)
    hit[i[same]] = True
    return np.bincount(own, hit, len(line)) / many


def surfaces(section, step, folder, keep):
    out = []
    for f in sorted((OUT / folder).glob("*_*.bin")):
        s = unpack(f.read_bytes())[1]
        g = polygons(s[f"{section}_xy"].reshape(-1, 2) / step, s[f"{section}_n"], s[f"{section}_rings"], (np.array([int(v) for v in f.stem.split("_")]) + .5) * TILE_M)
        out.append(g[np.isin(s[f"{section}_kind"], keep)])
    return np.concatenate(out)


def water():
    """Lakes, rivers and canals as drawn, small ones from the tiles and large ones from the overview."""
    out = []
    index = json.loads((OUT / "index.json").read_text())["tiles"]
    for i, (tx, ty, *_) in enumerate(index):
        s = unpack((OUT / "tiles" / f"{i}.bin").read_bytes())[1]
        out.append(polygons(s["a_xy"].reshape(-1, 2) / 10, s["a_n"], s["a_rings"], (np.array([tx, ty]) + .5) * TILE_M)[np.isin(s["a_kind"], (5, 8))])
    s = unpack((OUT / "overview.bin").read_bytes())[1]
    out.append(polygons(s["a_xy"].reshape(-1, 2).astype(float), s["a_n"], s["a_rings"], np.zeros(2))[np.isin(s["a_kind"], (5, 8))])
    return np.concatenate(out)


def widths(line, half, space, wet, red):
    """For a point every STEP metres along each line: which line, metres along, and the free width to the left and to the right."""
    many = np.maximum(2, np.ceil(shapely.length(line) / STEP).astype(int) + 1)
    own = np.repeat(np.arange(len(line)), many)
    along = (np.arange(len(own)) - np.repeat(np.cumsum(many) - many, many)) / (many[own] - 1) * shapely.length(line)[own]
    p = lambda d: shapely.get_coordinates(shapely.line_interpolate_point(line[own], d))
    at = p(along)
    way = p(np.minimum(along + .5, shapely.length(line)[own])) - p(np.maximum(along - .5, 0))
    way /= np.maximum(np.hypot(*way.T), 1e-6)[:, None]
    left = np.column_stack([-way[:, 1], way[:, 0]])

    def blocked(q, margin):
        out = space.built(q, margin) | space.road(q, margin)
        g = shapely.points(q)
        out[wet.query(g, predicate="dwithin", distance=margin)[0]] = True
        out[red.query(g, predicate="intersects")[0]] = True
        return out

    free = []
    for side in (1, -1):
        room, open_ = np.zeros(len(at)), np.ones(len(at), bool)
        for o in np.arange(0, max(HALF.values()) + CELL / 2, CELL * 3):
            i = np.flatnonzero(open_ & (o <= half[own] + 1e-6))
            bad = blocked(at[i] + left[i] * side * o, GAP)
            open_[i[bad]] = False
            room[i[~bad]] = o
        free.append(np.minimum(room, half[own]))
    return own, along, np.array(free)


def main():
    line, cycle = network()
    park, date = official()
    share = alongside(line, STRtree(park))
    pcn = share > .6
    use = pcn | cycle
    line, pcn = line[use], pcn[use]
    # Pieces that meet end to end become one line, so that joints and the centre line run on
    whole, kinds = [], []
    for flag in (True, False):
        g = shapely.get_parts(shapely.line_merge(shapely.union_all(line[pcn == flag])))
        whole.append(g[shapely.length(g) > 2])
        kinds.append(np.full(len(whole[-1]), flag))
    line, pcn = np.concatenate(whole), np.concatenate(kinds)
    half = np.where(pcn, HALF[True], HALF[False])
    own, along, free = widths(line, half, Space(), STRtree(water()), STRtree(surfaces("p", STREET, "streets", (RED,))))
    print("lines", len(line), {"park connectors km": round(shapely.length(line[pcn]).sum() / 1000), "other km": round(shapely.length(line[~pcn]).sum() / 1000)}, flush=True)

    rows, kind, size, start = [], [], [], []
    first = np.r_[0, np.flatnonzero(np.diff(own)) + 1, len(own)]
    for k, (a, b) in enumerate(zip(first, first[1:])):
        d, w = along[a:b], free[:, a:b].copy()
        ok = w.min(0) >= LEAST
        cut = np.flatnonzero(np.diff(np.r_[False, ok, False].astype(int)))
        for i, j in zip(cut[::2], cut[1::2]):       # each stretch with room
            if d[j - 1] - d[i] < 2:
                continue
            e, v = d[i:j], w[:, i:j]
            for s in (slice(None), slice(None, None, -1)):     # ease in and out of narrow spots
                f, r = np.abs(e[s] - e[s][0]), v[:, s]
                for m in range(1, len(f)):
                    r[:, m] = np.minimum(r[:, m], r[:, m - 1] + TAPER * (f[m] - f[m - 1]))
            g = shapely.ops.substring(line[k], e[0], e[-1])
            if g.geom_type != "LineString":
                continue
            # A new piece where the width bends, and at every corner of the line
            bend = e[1:-1][(np.abs(np.diff(v, 2, axis=1)) > .02).any(0)] - e[0] if len(e) > 2 else []
            cuts = spans(shapely.get_coordinates(g.simplify(.08)), lambda t: t, 14, bend)
            for s in cuts:
                at = e[0] + np.array(s[2:4])
                rows.append((s[0], s[1], 0, 0, s[4], s[5]))
                size.append([np.interp(q, e, side) for q in at for side in v])
                start.append(at[0])
                kind.append(KIND_PCN if pcn[k] else KIND_CYCLE)
    size = np.rint(np.array(size) * 50).astype(int)
    s = items(rows)
    del s["p_za"], s["p_zb"]
    s |= {"p_la": ("u1", size[:, 0]), "p_ra": ("u1", size[:, 1]), "p_lb": ("u1", size[:, 2]), "p_rb": ("u1", size[:, 3]), "p_u": ("u2", np.rint(np.array(start) * 10) % 60000)}
    publish(
        "pcn", "Park connectors", np.array([r[0] for r in rows]), kind=kind, items=s,
        measured="where park connectors and cycling paths run",
        estimated="how wide each one is, what it is paved with, its joints and its painted lines",
        sources=[open_data("Park Connector Loop", "National Parks Board", DATASET, date),
                 dict(name="Paths, through Overture Maps", publisher="OpenStreetMap contributors", url="https://www.openstreetmap.org/copyright", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])],
        checks=[dict(name=n, lat=a, lon=o, within=250, url=f"https://www.openstreetmap.org/#map=17/{a}/{o}") for n, a, o in CHECKS])


if __name__ == "__main__":
    main()
