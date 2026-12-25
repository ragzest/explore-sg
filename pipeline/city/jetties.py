"""Pipes, loading arms and lights on the jetties of oil depots and refineries. Usage, after piers.py: python pipeline/city/jetties.py

The jetties themselves are drawn by `piers`. See docs/city/jetties.md.
"""
import sys

import numpy as np
import shapely

from common import publish, scene
from piers import FIXED, WIDTH, sides
from shore import drawn

from build import load, name_of
from config import OVERTURE_RELEASE

# Keep in step with src/city/jetties/index.ts
PIPES, ARM, MAST = 1, 2, 3
STEP = 9                      # metres of pipe rack in one piece
TANK_M, TANKS = 700, 6        # an oil jetty has this many large tanks within this distance
TRESTLE = 14                  # metres. Wider than this is a platform where ships load
# Positions published to a tenth of a minute, which is 185 m
PORT = "https://file.go.gov.sg/spi2025may1.pdf"         # Singapore Port Information 2025, Maritime and Port Authority
CHECKS = [("Singapore Refining Company, VLCC Jetty 1", 1.22500, 103.67667, "https://src.com.sg/wp-content/uploads/2021/08/VLCCJETTY1-compressed.pdf"),
          ("SPECS VLCC Jetty", 1.22667, 103.68000, PORT), ("Stolthaven Terminal Jetty", 1.27667, 103.66333, PORT), ("Petrochemical Corporation of Singapore, Sakra Basin", 1.26500, 103.71667, PORT)]


def out_of(face):
    return np.array([np.sin(face), np.cos(face)])


def racks(p, deck):
    """Pieces of pipe rack along one side of every narrow stretch of a jetty."""
    for at, face, size in sides(p.simplify(.5), STEP):
        # Two sides face each other across the deck: keep the one that faces north or west
        if size < 5 or not (face < np.pi / 2 or face >= 1.5 * np.pi):
            continue
        n = out_of(face)
        across = shapely.LineString([at - .1 * n, at - 40 * n]).intersection(p)
        wide = max((q.length for q in shapely.get_parts(across) if q.distance(shapely.Point(at)) < .3), default=0)
        spot = at - min(1.1, wide / 3) * n
        if 3 <= wide <= TRESTLE + 4 and deck.contains(shapely.Point(spot)):
            yield *spot, face, PIPES, size


def berth(q, land):
    """Loading arms on the side of a platform that faces open water, and a light mast behind them."""
    edges = [e for e in sides(q.simplify(1)) if e[2] >= 11]
    if not edges:
        return
    at, face, long = max(edges, key=lambda e: land.distance(shapely.Point(e[0] + 25 * out_of(e[1]))) + e[2])
    n = out_of(face)
    along = np.array([n[1], -n[0]])
    across = shapely.LineString([at - .1 * n, at - 80 * n]).intersection(q)
    deep = max((w.length for w in shapely.get_parts(across) if w.distance(shapely.Point(at)) < .3), default=0)
    mid = at - n * deep / 2
    arms = 4 if long > 24 else 3
    gap = min(4.2, (long - 3) / arms)
    fits = lambda xy: q.buffer(-.3).contains(shapely.Point(xy))
    spots = [at - 2 * n + along * (k - (arms - 1) / 2) * gap for k in range(arms)]
    spots = [xy for xy in spots if fits(xy)]
    if len(spots) < 2:
        return
    for xy in spots:
        yield *xy, face, ARM, 1
    if deep > 6:                                      # the pipe that joins the arms
        yield *(at - 4.6 * n), face, PIPES, min(arms * gap, long - 2)
    for xy in [mid + along * side * (long / 2 - f) - n * back for back in (max(0, deep / 2 - 2), 0) for f in (2, 5) for side in (1, -1)]:
        if fits(xy):
            yield *xy, face, MAST, 1
            break


def main():
    ground = drawn()
    land = ground[0].difference(ground[5])
    shapely.prepare(land)
    t, g = load("division_area", ["country", "subtype", "geometry"])
    home = shapely.union_all([q for r, q in zip(t.to_pylist(), g) if r["country"] == "SG" and r["subtype"] == "country"])
    shapely.prepare(home)
    t, g = load("infrastructure", ["class", "names", "source_tags", "geometry"])
    rows = t.to_pylist()
    tanks = shapely.STRtree([q.centroid for r, q in zip(rows, g) if r["class"] == "storage_tank" and q.area > 150])
    items, jetties, berths = [], 0, 0
    for r, q in zip(rows, g):
        if r["class"] != "pier" or q.geom_type == "Point" or not home.intersects(q) or "Explosive" in (name_of(r["names"]) or ""):
            continue
        if len(tanks.query(q, predicate="dwithin", distance=TANK_M)) < TANKS or q.length < 60:
            continue
        found = []
        if "Line" in q.geom_type:
            # The line steps aside at every loading platform
            c = shapely.get_coordinates(q)
            d = np.hypot(*np.diff(c, axis=0).T)
            for k in range(1, len(d) - 1):
                if 12 < d[k] < 70 and d[k - 1] < 22 and d[k + 1] < 22:
                    u = (c[k + 1] - c[k]) / d[k]
                    if abs(u @ (c[k + 2] - c[k + 1])) < .5 * d[k + 1]:
                        found.append(shapely.LineString([c[k], c[k + 1]]).buffer(2, cap_style="flat"))
            q = q.buffer(float(dict(r["source_tags"] or []).get("width") or WIDTH[FIXED]) / 2, cap_style="flat", join_style="mitre")
        else:
            # Platforms are where the deck widens. How wide a trestle is differs from jetty to jetty, so try several widths
            for half in (TRESTLE / 2, 10, 13):
                for w in shapely.get_parts(q.buffer(-half).buffer(half, join_style="mitre").intersection(q)):
                    if w.geom_type == "Polygon" and 250 < w.area < 6000 and not any(w.intersects(f) for f in found):
                        found.append(w)
        p = shapely.make_valid(q).difference(shapely.clip_by_rect(land, *q.buffer(30).bounds))
        shapely.prepare(p)
        pieces = [i for w in shapely.get_parts(p) if w.geom_type == "Polygon" and w.area > 40 for i in racks(w, p)]
        ends = [i for w in found if land.distance(w) > 25 for i in berth(w, land)]
        if pieces:
            jetties += 1
            berths += sum(any(i[3] == ARM for i in berth(w, land)) for w in found)
            items += pieces + ends
    a = np.array(items, float)
    print(f"{jetties} jetties, {berths} berths, {(a[:, 3] == ARM).sum()} arms, {a[a[:, 3] == PIPES, 4].sum() / 1000:.1f} km of pipe rack")
    publish(
        "jetties", "Oil jetties", a[:, :2], heading=a[:, 2], kind=a[:, 3].astype(int), items={"p_len": ("u1", np.rint(a[:, 4] * 8).clip(1, 255))},
        sources=[dict(name="Piers and storage tanks", publisher="OpenStreetMap contributors, through Overture Maps", url="https://overturemaps.org", licence="ODbL 1.0", date=OVERTURE_RELEASE[:10])],
        measured="where the jetties and their loading platforms are",
        estimated="which jetties carry oil (those beside at least six large tanks), the pipes, the number of loading arms and the light masts",
        stands="any",
        checks=[dict(name=n, lat=y, lon=x, within=300, url=u) for n, y, x, u in CHECKS])
    return a


if __name__ == "__main__":
    sys.exit(main() is None)
