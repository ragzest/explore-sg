"""Make the compact road map that journeys are planned on, in public/data/nav/plan-car.bin and plan-bicycle.bin.

Usage: python pipeline/routing.py, after nav.py and footing.py. Run it again whenever either of them has run, because it
points at the edges in their files by number. Needs data/raw/segment.parquet for the turn restrictions.

It is the same network that everybody rides and drives on, not a second one. Edges between two junctions are joined to
one link, and a link lists its edges, so the app can fetch the exact line of a planned journey from public/data/nav.
"""
import collections
import json
import math

import numpy as np
import pyarrow.parquet as pq
import shapely
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from config import ORIGIN_E, ORIGIN_N, RAW
from container import pack
from nav import BACK, BIKE, CAR, CAR_MODES, CLASSES, FWD, NAV, TO_SG
from tours import cost, load

NEAR = 14              # metres that nav.py may have moved a junction by, and a little more
ALIKE = math.radians(35)
NONE = 2 ** 32 - 1
END = 12               # metres of a road that tell which way it points at a junction


def heading(p):
    """Direction of travel, clockwise from north, over the first metres of a line."""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    k = min(int(np.searchsorted(d, END)), len(p) - 1)
    q = p[k] if d[k] <= END or not k else p[k - 1] + (p[k] - p[k - 1]) * (END - d[k - 1]) / (d[k] - d[k - 1])
    return math.atan2(q[0] - p[0][0], q[1] - p[0][1])


def stairs(e):
    """Does a path climb like stairs? Ramps of footbridges rise 1 in 12 or gentler, so 1 in 4 over more than a kerb is no way to ride."""
    rise, run = np.abs(np.diff(e["up"])), np.hypot(*np.diff(e["p"], axis=0).T)
    return bool(rise[rise > run * .25].sum() > 1.2)


def usable(e, bit):
    """(with the line, against it) for a craft. Paths go both ways for whoever may use them, one-way roads bind bicycles too."""
    if not e["flags"] & bit or e["leap"] or e["cls"] > 6 and stairs(e):
        return False, False
    if bit == BIKE and (e["deep"] or e["cls"] > 6):
        return not e["deep"], not e["deep"]
    return bool(e["flags"] & FWD), bool(e["flags"] & BACK)


def links(edges, bit):
    """Runs of edges from one junction to the next, as lists of (edge number, 1 with the line or -1 against it)."""
    way = [usable(e, bit) for e in edges]
    meet = collections.defaultdict(list)
    for i, e in enumerate(edges):
        if any(way[i]):
            meet[e["a"]].append((i, 1))
            meet[e["b"]].append((i, -1))

    def on(i, s):
        """The edge that simply continues this one, in the direction s."""
        at = meet[edges[i]["b" if s > 0 else "a"]]
        if len(at) != 2 or at[0][0] == at[1][0]:
            return None
        j, t = at[0] if at[1][0] == i else at[1]
        return (j, t) if way[j][::t] == way[i][::s] else None

    done, out = set(), []
    for i in range(len(edges)):
        if not any(way[i]) or i in done:
            continue
        run = [(i, 1)]
        done.add(i)
        for s in (1, -1):
            j = on(i, s)
            while j and j[0] not in done:
                done.add(j[0])
                run = [*run, j] if s > 0 else [(j[0], -j[1]), *run]
                j = on(*j)
        # The way that is open comes first
        if not way[i][0]:
            run = [(j, -t) for j, t in run[::-1]]
        out.append((run, all(way[i])))
    return out


def banned(edges, nodes, chains, bit):
    """What a sign forbids, as (way in, road in the middle or NONE, way out), each twice the number of a link, plus one against its line, from the restrictions in OpenStreetMap."""
    t = pq.read_table(RAW / "segment.parquet", columns=["id", "subtype", "class", "connectors", "prohibited_transitions", "geometry"])
    g = shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False))
    rows = {}
    for r, line in zip(t.drop(["geometry"]).to_pylist(), g):
        if r["subtype"] == "road" and r["class"] in CLASSES and CLASSES[r["class"]][0] <= 6:
            rows[r["id"]] = r, line
    lines = {}

    def line_of(i):
        if i not in lines:
            c = np.asarray(rows[i][1].coords)
            p = np.column_stack(TO_SG.transform(c[:, 0], c[:, 1])) - [ORIGIN_E, ORIGIN_N]
            # Connectors are given as a share of the length in degrees
            lines[i] = shapely.LineString(p)
        return lines[i]

    def at(i, connector):
        return next((c["at"] for c in rows[i][0]["connectors"] if c["connector_id"] == connector), None)

    def leaves(i, share, s):
        """Direction in which a segment leaves one of its connectors, seen from there."""
        line = line_of(i)
        a = share * line.length
        b = min(line.length, max(0, a + s * END))
        if abs(a - b) < 1:
            return None
        p, q = line.interpolate(a), line.interpolate(b)
        return math.atan2(q.x - p.x, q.y - p.y)

    # Ways into and out of every junction: link, direction, heading there
    arrive, leave = collections.defaultdict(list), collections.defaultdict(list)
    for k, c in enumerate(chains):
        for d in (0, 1) if c["both"] else (0,):
            leave[c["ab"][d]].append((2 * k + d, c["out"][d]))
            arrive[c["ab"][1 - d]].append((2 * k + d, c["out"][1 - d]))
    keys = list(leave.keys() | arrive.keys())
    tree = cKDTree(np.array([nodes[n] for n in keys]))
    apart = lambda a, b: abs((a - b + math.pi) % (2 * math.pi) - math.pi)
    modes = CAR_MODES if bit == CAR else {"bicycle", "vehicle"}
    out, stats = set(), collections.Counter()
    for i, (r, _) in rows.items():
        for ban in r["prohibited_transitions"] or []:
            w = ban["when"] or {}
            if w.get("during") or w.get("vehicle") or w.get("using") or (w.get("mode") and not modes & set(w["mode"])):
                stats["only sometimes"] += 1
                continue
            step = ban["sequence"]
            if len(step) > 2 or any(q["segment_id"] not in rows for q in step):
                stats["over three roads or more"] += len(step) > 2
                continue
            # The way in, perhaps one road in the middle, and the way out
            (c, j), (last, z) = ((q["connector_id"], q["segment_id"]) for q in (step[0], step[-1]))
            a, b, b2 = at(i, c), at(j, c), at(z, last)
            if a is None or b is None or b2 is None:
                continue
            into, away = leaves(i, a, -1 if w.get("heading") != "backward" else 1), leaves(z, b2, 1 if ban["final_heading"] != "backward" else -1)
            if into is None or away is None:
                continue
            p, best = line_of(i).interpolate(a, normalized=True), None
            if len(step) == 2:
                over = at(j, last)
                mid = None if over is None or over == b else leaves(j, b, 1 if over > b else -1)
                if mid is None:
                    continue
                q = line_of(z).interpolate(b2, normalized=True)
            elif i == j and apart(into, away) < .2:
                continue
            for n in tree.query_ball_point([p.x, p.y], NEAR):
                n = keys[n]
                x = [(apart(h, into), k) for k, h in arrive[n] if apart(h, into) < ALIKE]
                if not x:
                    continue
                # Where each link that leaves here ends
                ways = [(None, n, 0)] if len(step) == 1 else [(k, chains[k >> 1]["ab"][1 - (k & 1)], apart(h, mid)) for k, h in leave[n] if apart(h, mid) < ALIKE]
                for via, m, off in ways:
                    if via is not None and math.dist(nodes[m], (q.x, q.y)) > NEAR:
                        continue
                    y = [(apart(h, away), k) for k, h in leave[m] if apart(h, away) < ALIKE]
                    if y:
                        score = min(x)[0] + min(y)[0] + off + math.dist(nodes[n], (p.x, p.y)) / NEAR
                        if best is None or score < best[0]:
                            best = score, min(x)[1], via, min(y)[1]
            # Most say only that one can't enter a one-way street from its far end, which the links know
            if best and best[1] != best[3] ^ 1:
                out.add((best[1], NONE if best[2] is None else best[2], best[3]))
    print("  restrictions left out:", dict(stats))
    return sorted(out)


def build(edges, bit, name):
    nodes = {}
    for e in edges:
        nodes[e["a"]], nodes[e["b"]] = e["p"][0], e["p"][-1]
    chains = []
    for run, both in links(edges, bit):
        first, last = run[0], run[-1]
        p = np.vstack([edges[i]["p"][::t] for i, t in run])
        p = p[np.r_[True, np.hypot(*np.diff(p, axis=0).T) > .05]]
        if len(p) < 2:
            continue
        chains.append(dict(run=run, both=both, ab=(edges[first[0]]["a" if first[1] > 0 else "b"], edges[last[0]]["b" if last[1] > 0 else "a"]),
                           out=(heading(p), heading(p[::-1])), len=sum(edges[i]["len"] for i, _ in run),
                           cost=sum(cost(edges[i], bit == BIKE) for i, _ in run), cls=min(edges[i]["cls"] for i, _ in run)))
    # Only places that can be reached from everywhere, and left again
    number = {}
    for c in chains:
        c["ab"] = tuple(c["ab"])
        for n in c["ab"]:
            number.setdefault(n, len(number))
    a, b = (np.array([number[c["ab"][k]] for c in chains]) for k in (0, 1))
    both = np.array([c["both"] for c in chains])
    f, t = np.r_[a, b[both]], np.r_[b, a[both]]
    _, part = connected_components(coo_matrix((np.ones(len(f)), (f, t)), shape=(len(number),) * 2), connection="strong")
    main = np.bincount(part).argmax()
    keep = [c for c, x, y in zip(chains, a, b) if part[x] == main and part[y] == main]
    bans = banned(edges, nodes, keep, bit) if bit == CAR else []
    number = {}
    ab = np.array([[number.setdefault(n, len(number)) for n in c["ab"]] for c in keep])
    refs = np.array([2 * i + (t < 0) for c in keep for i, t in c["run"]])
    delta = lambda v: np.diff(np.r_[0, v]).astype("i4")
    angle = lambda k: np.rint(np.array([c["out"][k] for c in keep]) % (2 * math.pi) / (2 * math.pi) * 256).astype(int) % 256
    data = pack({
        "a": ("i4", delta(ab[:, 0])), "b": ("i4", ab[:, 1] - ab[:, 0]), "both": ("u1", [c["both"] for c in keep]), "cls": ("u1", [c["cls"] for c in keep]),
        # Metres, and seconds in a car or metres that feel as long on a bicycle, both in tenths
        "len": ("u4", [round(c["len"] * 10) for c in keep]), "cost": ("u4", [round(c["cost"] * 10) for c in keep]),
        "out": ("u1", angle(0)), "end": ("u1", angle(1)), "n": ("u2", [len(c["run"]) for c in keep]), "refs": ("i4", delta(refs)),
        "count": ("u2", tile_sizes(edges)), "ban": ("u4", np.array(bans, int).reshape(-1))})
    (NAV / f"plan-{name}.bin").write_bytes(data)
    if bans:
        (NAV / "turns.bin").write_bytes(pack({"ban": ("i2", turns(edges, keep, bans))}))
    km = sum(c["len"] for c in keep) / 1000
    print(f"{name}: {len(keep)} links between {len(number)} junctions, {km:.0f} km ({km / sum(c['len'] for c in chains) * 1000:.1%} of what is open), {len(bans)} forbidden turns, {len(data) / 1e6:.2f} MB")


def turns(edges, chains, bans):
    """The same forbidden turns for the traffic, which looks only one edge ahead and does not load the plan: tile x and y and number of the edge
    it comes from, and of the edge it may not go on to. A road in the middle is left out, because traffic passes over the short pieces in a junction."""
    seen, name = collections.Counter(), []
    for e in edges:
        name.append([*(int(v) for v in e["tile"].split("_")), seen[e["tile"]]])
        seen[e["tile"]] += 1
    first = lambda k: chains[k >> 1]["run"][-1 if k & 1 else 0][0]        # an odd number is the link driven against its line
    last = lambda k: chains[k >> 1]["run"][0 if k & 1 else -1][0]
    return np.array(sorted({(*name[last(a)], *name[first(b)]) for a, _, b in bans}), "i2").ravel()


def tile_sizes(edges):
    """How many edges each file in nav/index.json has, in that order."""
    ix = json.loads((NAV / "index.json").read_text())["tiles"]
    n = collections.Counter(e["tile"] for e in edges)
    return [n[t] for t in ix]


def main():
    edges = load()
    for bit, name in ((CAR, "car"), (BIKE, "bicycle")):
        build(edges, bit, name)


if __name__ == "__main__":
    main()
