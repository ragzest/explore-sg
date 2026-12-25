"""The coloured MRT and LRT lines of the map, rail.bin, and the list of stations, stations.json. Usage: python pipeline/lines.py

Kept apart from build.py, so they can be put right without rebuilding every tile. The track itself is in city/rail.py.
"""
import json
import sys

import numpy as np

import build
from config import OUT, ROOT
from container import pack

sys.path.insert(0, str(ROOT / "pipeline" / "city"))
from rail import land  # noqa: E402


# West, south, east, north: the end of the Thomson-East Coast and Downtown lines, which opened on 26 December 2026.
# The map data is older and still has this track as being built
OPENED = (11500, -5600, 15300, -2700)


def main():
    zone = land()
    _, rails = build.build_transport(zone)
    new = lambda r, g: "KTM" not in str(r["names"]) and OPENED[0] < g.bounds[0] and OPENED[1] < g.bounds[1] and g.bounds[2] < OPENED[2] and g.bounds[3] < OPENED[3]
    rails = [(dict(r, **{"class": "subway"}), g, up, False) if building and new(r, g) else (r, g, up, building) for r, g, up, building in rails]
    lines, stations = build.build_rail(rails, zone)
    (OUT / "stations.json").write_text(json.dumps(stations, separators=(",", ":"), ensure_ascii=False))
    out = build.Shapes((0, 0), 1)
    for line, up, g in lines:
        out.add_line(np.asarray(g.simplify(.7).coords)[:, :2], line=line, up=int(up))
    (OUT / "rail.bin").write_bytes(pack(out.sections("r", dict(line="u1", up="u1"), lines=True)))
    km = {up: round(sum(g.length for n, u, g in lines if u == up and n != 9) / 1000, 1) for up in (True, False)}
    print(f"{len(lines)} lines, {km[True]} km of track up, {km[False]} km on the ground or below,", build.report["rail_links_routed"], "links,", build.report["stations"], build.report["rail_links_failed"],
          (OUT / "rail.bin").stat().st_size // 1000, "KB")


if __name__ == "__main__":
    main()
