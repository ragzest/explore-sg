"""Moves the piers of flyovers off the roads and paths beneath them.

Where the real piers stand is in no open dataset: decks.py puts one at every third point of a deck, about 30 m apart, and
keeps them off the middle of the roads below. This step looks at the whole foot of each pier and at the network that
people ride. A pier in the way goes to the nearest point of the same deck that is clear, at most two points along. If
none is, that span simply is longer.

Changes public/data/decks.bin in place, so it can run again at any time. Run it after nav.py and footing.py:
    python deckpiers.py
"""
import numpy as np
import shapely
from shapely import STRtree

from container import pack, unpack
from placement import BRIDGE, OUT, base, carried, footpaths, network

PIER, ROOM = 4, .3      # the bit in d_fit, and the metres kept free beside a path
LOW = 3.2               # no pier under a deck lower than this, as in decks.py


def feet(s):
    """The foot of a pier at each point of every deck, as src/engine/decks.ts draws it."""
    n = s["d_n"].astype(int)
    of = np.repeat(np.arange(len(n)), n)
    xy, l, r = s["d_xy"].reshape(-1, 2) / 10, s["d_left"] / 10, s["d_right"] / 10
    i = np.arange(len(xy))
    a, b = np.maximum(i - 1, 0), np.minimum(i + 1, len(xy) - 1)
    a, b = np.where(of[a] == of, a, i), np.where(of[b] == of, b, i)
    t = xy[b] - xy[a]
    t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    side = np.column_stack([-t[:, 1], t[:, 0]])
    mid, wide = xy + side * ((l - r) / 2)[:, None], np.minimum(1.7, (l + r) * .16)
    ring = np.stack([mid + t * (.8 * u) + side * (wide * v)[:, None] for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], axis=1)
    return shapely.polygons(ring), of


def ways():
    """What a pier may not stand on: asphalt at ground level, and the room of every path on the ground, for riders and for people."""
    lines, flags, _, level, half = network()
    ground = ((flags & 3) == 2) & ((flags & BRIDGE) == 0) & (level == 0)
    walk, kind = footpaths()
    return np.concatenate([carried(), shapely.buffer(walk[kind != 9], .6, cap_style="flat"), shapely.buffer(lines[ground], np.minimum(half[ground], 1.5) + ROOM, cap_style="flat")])


def clear(s, blocked, water=()):
    """The new d_fit, how many piers moved and how many went. None moves into the water, where boats have the way."""
    fit, foot, of = s["d_fit"].copy(), *feet(s)
    tree, wet, lift, moved, gone = STRtree(blocked), STRtree(np.asarray(water, object)), s["d_lift"] / 100, 0, 0
    free = lambda k: 0 <= k < len(fit) and lift[k] > LOW and not fit[k] & PIER and not len(tree.query(foot[k], predicate="intersects")) and not len(wet.query(foot[k], predicate="intersects"))
    had = np.flatnonzero(fit & PIER)
    for k in np.unique(had[tree.query(foot[had], predicate="intersects")[0]]):
        fit[k] &= ~PIER & 255
        to = next((k + d for d in (1, -1, 2, -2) if 0 <= k + d < len(fit) and of[k + d] == of[k] and free(k + d)), None)
        if to is None:
            gone += 1
        else:
            fit[to] |= PIER
            moved += 1
    return fit, moved, gone


def main():
    path = OUT / "decks.bin"
    meta, s = unpack(path.read_bytes())
    had = int((s["d_fit"] & PIER > 0).sum())
    fit, moved, gone = clear(s, ways(), base()[1])
    kinds = {k: v.dtype.str.lstrip("<|") for k, v in s.items()}
    path.write_bytes(pack({**{k: (kinds[k], v) for k, v in s.items()}, "d_fit": ("u1", fit)}))
    print(f"piers: {had}, moved {moved}, taken away {gone}")


if __name__ == "__main__":
    main()
