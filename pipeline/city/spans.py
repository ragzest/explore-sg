"""Cuts lines into short straight spans that a part can stream as items. Used by walkways.py and linkways.py."""
import numpy as np

UNIT = .025


def spans(xy, z, step, breaks=()):
    """[(middle, half vector, z at start, z at end, joint angle at start, joint angle at end)] along a line.

    z       function of the distance along the line
    joint   radians the end face is turned from square, so that neighbours meet without a gap
    """
    xy = np.asarray(xy, float)
    keep = np.r_[True, np.hypot(*np.diff(xy, axis=0).T) > .05]
    xy = xy[keep]
    if len(xy) < 2:
        return []
    at = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
    cuts = np.unique(np.round(np.r_[at, [b for b in breaks if .3 < b < at[-1] - .3]], 3))
    stops = [0.0]
    for a, b in zip(cuts, cuts[1:]):
        n = max(1, int(np.ceil((b - a) / step)))
        stops += list(a + (b - a) * np.arange(1, n + 1) / n)
    stops = np.array(stops)
    p = np.column_stack([np.interp(stops, at, xy[:, k]) for k in (0, 1)])
    d = np.diff(p, axis=0)
    turn = np.arctan2(d[:, 1], d[:, 0])
    bend = (np.diff(turn) + np.pi) % (2 * np.pi) - np.pi
    bend = np.clip(np.where(np.abs(bend) < 2.2, bend, 0), -1.8, 1.8) / 2
    return [((p[i] + p[i + 1]) / 2, d[i] / 2, float(z(stops[i])), float(z(stops[i + 1])), bend[i - 1] if i else 0., bend[i] if i < len(d) - 1 else 0.)
            for i in range(len(d))]


def items(rows):
    """Sections for publish(), from the tuples of spans()."""
    half = np.array([r[1] for r in rows]) / UNIT
    joint = np.array([[r[4], r[5]] for r in rows])
    return dict(p_dx=("i2", np.rint(half[:, 0])), p_dy=("i2", np.rint(half[:, 1])),
                p_za=("u1", np.clip(np.rint([r[2] * 10 for r in rows]), 0, 255)), p_zb=("u1", np.clip(np.rint([r[3] * 10 for r in rows]), 0, 255)),
                p_ja=("u1", np.rint(joint[:, 0] * 100 + 128)), p_jb=("u1", np.rint(joint[:, 1] * 100 + 128)))
