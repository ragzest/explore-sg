"""Vehicles parked in the lots of URA's public car parks, most of them along the kerb.
Usage, after pipeline/nav.py and pipeline/city/traffic.py: python pipeline/city/parked.py

Every lot is measured. Which lots are taken, and by what, is made up in the browser.
"""
import numpy as np
import shapely
from shapely.strtree import STRtree

from common import DEST, data_gov, open_data, publish
from config import OUT, TILE_M
from container import unpack
from lots import KINDS, LOTS, boxes, outlines
from nearroads import Roads
from space import Space

# Middles of streets with kerbside lots, from OpenStreetMap
STREETS = [("Joo Chiat Road", 1.31022, 103.90181), ("Keong Saik Road", 1.28, 103.84154), ("Desker Road", 1.30887, 103.85545),
           ("Tagore Lane", 1.38744, 103.82839), ("Lok Yang Way", 1.32459, 103.69031)]


def driven():
    """The middle of every lane that moving traffic uses."""
    out = []
    for f in sorted((DEST / "traffic").glob("lanes_*.bin")):
        key = f.stem[6:]
        _, s = unpack((OUT / "nav" / f"{key}.bin").read_bytes())
        _, lane = unpack(f.read_bytes())
        pts = s["e_xy"].reshape(-1, 2) / 10 + (np.array([int(v) for v in key.split("_")]) + .5) * TILE_M
        off, at, c = lane["off"].astype(float) / 10 - 12.8, 0, 0
        for i, n in enumerate(s["e_n"]):
            many, k = int(lane["n"][i * 2]) + int(lane["n"][i * 2 + 1]), int(lane["k"][i])
            line = shapely.LineString(pts[at:at + n])
            at += int(n)
            if many and s["e_cls"][i] <= 6 and line.length > 1:
                steps = np.linspace(0, line.length, max(k, int(line.length / 6) + 2))
                xy = shapely.get_coordinates(shapely.line_interpolate_point(line, steps))
                t = np.gradient(xy, axis=0)
                t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
                for row in off[c:c + many * k].reshape(many, k):
                    o = np.interp(steps, np.linspace(0, line.length, k), row) if k > 1 else np.full(len(steps), row[0])
                    out.append(shapely.LineString(xy + np.column_stack([-t[:, 1], t[:, 0]]) * o[:, None]))
            c += many * k
    return np.array(out, object)


def spots(g):
    """The corners of the box round each lot, and points about 1.5 m apart between them, where a wall may stick in."""
    a, b, c, d = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g)).reshape(-1, 5, 2)[:, :4].transpose(1, 0, 2)
    return [a + (b - a) * s + (d - a) * t for s in np.linspace(0, 1, 5) for t in np.linspace(0, 1, 5)]


def main():
    g, kind = outlines()
    xy, way, wide, long = boxes(g)
    roads = Roads()
    # Beside a kerb a vehicle faces the way the traffic goes. In a bay across the road some are reversed in
    near, far = roads.tree.query_nearest(shapely.points(xy), return_distance=True, all_matches=False)
    rng = np.random.default_rng(65)
    turn = np.zeros(len(xy), bool)
    turn[:] = rng.random(len(xy)) < .5
    for i, r in near.T:
        go = roads.beside(xy[i])
        if go is not None and abs(go @ way[i]) > .8:
            turn[i] = go @ way[i] < 0
    way = np.where(turn[:, None], -way, way)
    # Where the mapped road runs through a lot, moving traffic would hit what is parked there
    lanes = STRtree(driven())
    shut = np.zeros(len(xy), np.uint8)
    shut[lanes.query(shapely.points(xy), predicate="dwithin", distance=1.95)[0]] = 1
    shut[lanes.query(shapely.buffer(g, -.3), predicate="intersects")[0]] = 1
    print(f"{shut.mean():.1%} of lots stay empty because traffic passes through them")
    # Nothing parks in a wall, nor in a lot that covers another one: the first of the two stays
    space = Space()
    shut[np.any([space.built(c, -.3) for c in spots(g)], axis=0)] = 1
    i, j = STRtree(g).query(g, predicate="intersects")
    pick = (i < j) & (shut[i] == 0) & (shut[j] == 0)
    i, j = i[pick], j[pick]
    for a, b in zip(*(k[shapely.area(shapely.intersection(g[i], g[j])) > 1] for k in (i, j))):
        shut[b] |= not shut[a]
    print(f"{shut.mean():.1%} with those in buildings and in one another")
    angle = np.arctan2(*way.T) % (2 * np.pi)
    _, date = data_gov(LOTS, "ura_lots.geojson")
    publish(
        "parked", "Kerbside parking", xy, heading=angle, kind=kind,
        items=dict(p_way=("u2", np.rint(angle / (2 * np.pi) * 65536).astype(int) % 65536), p_wide=("u1", np.rint(wide * 20).clip(0, 255)), p_long=("u1", np.rint(long * 10).clip(0, 255)), p_shut=("u1", shut)),
        sources=[open_data("URA Parking Lot", "Urban Redevelopment Authority", LOTS, date)],
        measured="where each lot is, its size, and whether it is for cars, motorcycles, lorries, trailers or coaches",
        estimated="which lots are taken, the vehicles in them and the way they face",
        checks=[dict(name=n, lat=lat, lon=lon, within=120, url=f"https://www.openstreetmap.org/#map=18/{lat}/{lon}") for n, lat, lon in STREETS])


if __name__ == "__main__":
    main()
