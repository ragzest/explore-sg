"""The coloured MRT and LRT lines of the map: public/data/rail.bin. Usage: python pipeline/lines.py

Kept apart from build.py, so the lines can be put right without rebuilding every tile. The track itself is in city/rail.py.
"""
import sys

import numpy as np

import build
from config import OUT, ROOT
from container import pack

sys.path.insert(0, str(ROOT / "pipeline" / "city"))
from rail import land  # noqa: E402


def main():
    zone = land()
    _, rails = build.build_transport(zone)
    lines, _ = build.build_rail(rails, zone)
    out = build.Shapes((0, 0), 1)
    for line, up, g in lines:
        out.add_line(np.asarray(g.simplify(.7).coords)[:, :2], line=line, up=int(up))
    (OUT / "rail.bin").write_bytes(pack(out.sections("r", dict(line="u1", up="u1"), lines=True)))
    km = {up: round(sum(g.length for n, u, g in lines if u == up and n != 9) / 1000, 1) for up in (True, False)}
    print(f"{len(lines)} lines, {km[True]} km of track up, {km[False]} km on the ground or below,", build.report["rail_links_routed"], "links,",
          (OUT / "rail.bin").stat().st_size // 1000, "KB")


if __name__ == "__main__":
    main()
