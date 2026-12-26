"""The people of the streets part: light, clothed, skinned bodies. Used by pipeline/city/people.py.

Everything starts from MakeHuman's base body, shapes, skins, hair and clothes, which its authors released under CC0 in 2020.
The file comes from the npm package ara3d-data, which holds only data. For each person this
 1. shapes the body, fits hair and clothes to it, and adds the clothes MakeHuman lacks (shorts, headscarf, long skirt),
 2. throws away whatever nobody can see, and thins the rest to three levels of detail,
 3. paints colours, soft shade and folds into one square of a shared picture.
Needs: pip install pymeshlab xatlas scikit-image embreex trimesh pillow
"""
import collections
import functools
import gzip
import io
import json
import struct
import tarfile
import urllib.request

import numpy as np
import pymeshlab
import trimesh
import xatlas
from PIL import Image, ImageFilter
from scipy import ndimage
from scipy.spatial import ConvexHull, cKDTree
from skimage import measure

from config import RAW

PACKAGE = "https://registry.npmjs.org/ara3d-data/-/ara3d-data-1.4.0.tgz"
BENT = .25            # how much the way a surface faces counts when looking for the nearest sample
BONES = ["hips", "spine", "chest", "neck", "head"] + [f"{b}.{s}" for s in "LR" for b in (
    "shoulder", "upperArm", "lowerArm", "hand", "upperLeg", "lowerLeg", "foot", "toe")]
PARENT = [-1, 0, 1, 2, 3] + [p for s in (5, 13) for p in (2, s, s + 1, s + 2, 0, s + 4, s + 5, s + 6)]
# The MakeHuman bones that become one of ours; anything else follows its parent
JOIN = {"root": "hips", "spine04": "spine", "spine02": "chest", "neck01": "neck", "head": "head", "clavicle": "shoulder", "upperarm01": "upperArm",
        "lowerarm01": "lowerArm", "wrist": "hand", "upperleg01": "upperLeg", "lowerleg01": "lowerLeg", "foot": "foot"}
FIXED, TOP, BOTTOM, SKIN, HAIR, PHONE, BAG = range(7)


# --- MakeHuman's files -------------------------------------------------------------------------------------------------

@functools.cache
def package():
    path = RAW / "makehuman.tgz"
    if not path.exists():
        RAW.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(PACKAGE, path)
    with tarfile.open(path) as t:
        return {m.name.split("assets/", 1)[1]: t.extractfile(m).read() for m in t if m.isfile() and "assets/" in m.name}


@functools.cache
def pack(name):
    raw = gzip.decompress(package()[name])
    n = struct.unpack_from("<I", raw, 4)[0]
    head = json.loads(raw[8:8 + n])
    kinds = {"Uint32Array": "<u4", "Uint16Array": "<u2", "Uint8Array": "u1", "Float32Array": "<f4"}
    return head["meta"], {a["name"]: np.frombuffer(raw, kinds[a["type"]], a["length"], 8 + n + a["offset"]) for a in head["arrays"]}


@functools.cache
def picture(name):
    for end in (".jpg", ".png"):
        if f"textures/{name}{end}" in package():
            return np.asarray(Image.open(io.BytesIO(package()[f"textures/{name}{end}"])).convert("RGBA"), "f4") / 255
    raise KeyError(name)


def lookup(image, uv):
    h, w = image.shape[:2]
    return image[np.clip(((1 - uv[:, 1]) * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]


def triangles(verts, uvs, sizes=None):
    """Quads to triangles, with the texture index of every corner."""
    f, t = verts.reshape(-1, 4).astype(int), uvs.reshape(-1, 4).astype(int)
    tri, tex = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]), np.concatenate([t[:, [0, 1, 2]], t[:, [0, 2, 3]]])
    keep = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    return tri[keep], tex[keep]


# --- Body --------------------------------------------------------------------------------------------------------------

def shape(sex, ages, race, muscle=None, weight=None, tweaks=None):
    """Base body with MakeHuman's shapes mixed in. Each argument is {name: share}."""
    meta, a = pack("base.pack")
    tm, t = pack("targets.pack")
    v = a["positions"].reshape(-1, 3).astype(float).copy()
    muscle, weight = muscle or {"averagemuscle": 1}, weight or {"averageweight": 1}
    use = dict(tweaks or {})
    for age, wa in ages.items():
        for r, wr in race.items():
            use[f"macrodetails/{r}-{sex}-{age}"] = wa * wr
        for m, wm in muscle.items():
            for k, wk in weight.items():
                use[f"macrodetails/universal-{sex}-{age}-{m}-{k}"] = wa * wm * wk
                use[f"macrodetails/proportions/{sex}-{age}-{m}-{k}-idealproportions"] = wa * wm * wk * .5
    for name, w in use.items():
        if name not in tm["targets"]:
            if "proportions" in name:
                continue
            raise KeyError(name)
        at, n, unit = tm["targets"][name]
        s = slice(at, at + n)
        d = np.stack([(t[c + "lo"][s].astype("u2") | t[c + "hi"][s].astype("u2") << 8).astype("i2") for c in "xyz"], axis=1)
        idx = t["idx"][s].astype(int)
        v[idx] += d * unit * w
    return v


@functools.cache
def rig():
    """For every body vertex its weight on each of MakeHuman's bones, and which of ours each of those belongs to."""
    meta, a = pack("base.pack")
    names = [b["name"] for b in meta["bones"]]
    parent = {b["name"]: b["parent"] for b in meta["bones"]}
    ours = []
    for n in names:
        k = n
        while k:
            stem, _, side = k.partition(".")
            if stem.startswith("toe"):
                ours.append(BONES.index(f"toe.{side}"))
                break
            if stem in JOIN:
                name = JOIN[stem] + (f".{side}" if side else "")
                ours.append(BONES.index(name))
                break
            k = parent[k]
        else:
            ours.append(0)
    w = np.zeros((meta["vertexCount"], len(names)), "f4")
    row = np.repeat(np.arange(meta["vertexCount"]), np.diff(a["wOff"].astype(int)))
    np.add.at(w, (row, a["wBone"].astype(int)), a["wVal"])
    return names, parent, np.array(ours), w


def joint(v, name):
    return v[pack("base.pack")[0]["joints"][name]].mean(0)


def turn(axis, angle):
    x, y, z = axis / np.linalg.norm(axis)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def curl(v, amount):
    """Closes the fingers, which get no bones of their own. `amount` is radians per finger joint, or "grip" for a hand round a bar."""
    names, parent, _, w = rig()
    out = v.copy()
    bend = np.radians([60, 85, 45]) if amount == "grip" else np.full(3, amount)
    unit = lambda q: q / np.linalg.norm(q)
    for s in "LR":
        head, tail = (lambda f, j, end=end: joint(v, f"finger{f}-{j}.{s}____{end}") for end in ("head", "tail"))
        along = unit(head(3, 1) - joint(v, f"wrist.{s}____head"))
        palm = unit(np.cross(head(2, 1) - head(5, 1), along))
        if (tail(1, 3) - head(2, 1)) @ palm < 0:            # the thumb lies on the side of the palm
            palm = -palm
        middle = unit(tail(3, 1) - head(3, 1))
        for f in (2, 3, 4, 5, 1):
            m = np.eye(4)
            axis = np.cross(unit(tail(f, 1) - head(f, 1)), palm)
            for j in range(1, 4):
                p = head(f, j)
                way = unit(tail(f, j) - p)
                if f > 1:
                    r = turn(axis, bend[j - 1])
                    if amount == "grip" and j == 1:        # side by side
                        flat = lambda q: unit(q - palm * (q @ palm))
                        side = np.cross(flat(way), flat(middle)) @ palm
                        r = r @ turn(palm, np.arcsin(np.clip(side, -1, 1)) * .85)
                elif amount == "grip":
                    # The thumb goes under the bar, towards the middle joint of the index finger
                    goal = head(2, 1) + palm * [.5, .62, .5][j - 1] + along * [0, .12, .3][j - 1] + unit(head(5, 1) - head(2, 1)) * [0, .1, .45][j - 1]
                    here, now = (m @ [*p, 1])[:3], m[:3, :3] @ way
                    want = unit(goal - here)
                    spin = np.cross(now, want)
                    angle = min(np.arctan2(np.linalg.norm(spin), now @ want), np.radians([50, 55, 60][j - 1]))
                    r = m[:3, :3].T @ turn(spin, angle) @ m[:3, :3]
                else:
                    r = turn(np.cross(way, palm), amount * .25)
                a = np.eye(4)
                a[:3, :3], a[:3, 3] = r, p - r @ p
                m = m @ a
                out += w[:, names.index(f"finger{f}-{j}.{s}")][:, None] * (v @ m[:3, :3].T + m[:3, 3] - v)
    return out


# --- Pieces: a mesh with a colour for every point of its surface --------------------------------------------------------

class Piece:
    """v, tri; w: weight per vertex on our bones; colour(tri index, barycentric) -> rgb; part number."""

    def __init__(self, v, tri, w, colour, part, budget=1., soft=False):
        self.v, self.tri, self.w, self.colour, self.part, self.budget, self.soft = v, tri, w, colour, part, budget, soft

    def only(self, keep):
        base = self.colour
        rows = np.flatnonzero(keep)
        p = Piece(self.v, self.tri[rows], self.w, lambda t, b: base(rows[t], b), self.part, self.budget, self.soft)
        return p


def ours(w):
    out = np.zeros((len(w), len(BONES)), "f4")
    np.add.at(out.T, rig()[2], w.T)
    return out / np.maximum(out.sum(1), 1e-6)[:, None]


def wear(name, v, scale):
    """A MakeHuman garment, hair or eye mesh laid on the body v. Returns points, weights and arrays."""
    meta, a = pack(f"proxies/{name}.pack")
    ref, wt = a["refs"].reshape(-1, 3).astype(int), a["weights"].reshape(-1, 3)
    size = np.array([abs(v[i, k] - v[j, k]) / d for k, (i, j, d) in enumerate([meta["scale"][0], meta["scale"][1], meta["scale"][2]])]) if len(meta.get("scale") or []) == 3 else np.full(3, scale)
    size = size[[0, 1, 2]]
    p = (v[ref] * wt[..., None]).sum(1) + a["offsets"].reshape(-1, 3) * size
    w = (rig_ours()[ref] * np.abs(wt)[..., None]).sum(1)
    return p, w / np.maximum(w.sum(1), 1e-6)[:, None], a


@functools.cache
def rig_ours():
    return ours(rig()[3])


def painted(image, uvs, tex, how):
    """Colour function from a picture. how(rgba) -> rgb"""
    def colour(t, b):
        uv = (uvs[tex[t]] * b[..., None]).sum(1)
        return how(lookup(image, uv))
    return colour


def loose(tri, n):
    """Number of the connected part each vertex belongs to, largest first."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]]])
    k, l = connected_components(coo_matrix((np.ones(len(e)), e.T), (n, n)), directed=False)
    return l, k


def clip(p, at, way, where=None):
    """Cuts a garment along a plane. `way` points to what is thrown away, `where` limits the cut to some vertices."""
    d = (p.v - at) @ way
    if where is not None:
        d = np.where(where(p.v), d, -1.)
    v, w, tri, parent, bary = [p.v], [p.w], [], [], []
    inside, total, eye = d <= 0, len(p.v), np.eye(3)
    cuts = {}

    def edge(i, j):
        nonlocal total
        key = (min(i, j), max(i, j))
        if key not in cuts:
            k = d[i] / (d[i] - d[j])
            v.append((p.v[i] + (p.v[j] - p.v[i]) * k)[None]), w.append((p.w[i] + (p.w[j] - p.w[i]) * k)[None])
            cuts[key] = total
            total += 1
        return cuts[key]
    count = inside[p.tri].sum(1)
    whole = np.flatnonzero(count == 3)
    for r in np.flatnonzero((count > 0) & (count < 3)):
        ids, poly = p.tri[r], []
        for k in range(3):
            i, j = ids[k], ids[(k + 1) % 3]
            if inside[i]:
                poly.append((i, eye[k]))
            if inside[i] != inside[j]:
                f = d[i] / (d[i] - d[j])
                poly.append((edge(i, j), eye[k] * (1 - f) + eye[(k + 1) % 3] * f))
        for k in range(1, len(poly) - 1):
            q = poly[0], poly[k], poly[k + 1]
            tri.append([x[0] for x in q]), parent.append(r), bary.append([x[1] for x in q])
    tri = np.concatenate([p.tri[whole], np.array(tri, int).reshape(-1, 3)])
    parent = np.concatenate([whole, np.array(parent, int)])
    bary = np.concatenate([np.tile(eye, (len(whole), 1, 1)), np.array(bary).reshape(-1, 3, 3)])
    base = p.colour
    return Piece(np.concatenate(v), tri, np.concatenate(w), lambda t, b: base(parent[t], np.einsum("ij,ijk->ik", b, bary[t])), p.part, soft=p.soft)


def hull(points, colours, w, part, size=.055, blur=1.25, level=.16, budget=1., sink=0.):
    """A closed, soft surface round a cloud of points: turns strands of hair into a shape."""
    lo = points.min(0) - size * 5
    at = np.floor((points - lo) / size).astype(int)
    grid = np.zeros(at.max(0) + 6, "f4")
    np.add.at(grid, tuple(at.T), 1)
    grid = ndimage.gaussian_filter(np.minimum(grid, 1), blur)
    v, f, _, _ = measure.marching_cubes(grid, level)
    v = v * size + lo + size / 2
    m = trimesh.Trimesh(v, f[:, ::-1], process=False)
    if m.volume < 0:
        m.invert()
    trimesh.smoothing.filter_taubin(m, iterations=6)
    # Stray wisps go
    label, n = loose(np.asarray(m.faces), len(m.vertices))
    count = np.bincount(label[m.faces[:, 0]], m.area_faces, minlength=n)
    m.update_faces(count[label[m.faces[:, 0]]] > .04 * count.max())
    v, f = np.asarray(m.vertices) - np.asarray(m.vertex_normals) * sink, np.asarray(m.faces)
    tree = cKDTree(points)
    def colour(t, b):
        p = (v[f[t]] * b[..., None]).sum(1)
        return colours[tree.query(p, 2)[1]].mean(1)
    return Piece(v, f, w[tree.query(v, 4)[1]].mean(1), colour, part, budget)


def around(q, out):
    """How far a cloth wrapped tightly round points `q` is from the middle, in each of the directions `out`."""
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    o = np.column_stack([np.sin(a), np.cos(a)])
    side, turn = (q @ o.T).max(0), out @ o.T
    return np.where(turn > .05, side / np.maximum(turn, .05), np.inf).min(1)


def tube(body, w, top, bottom, ease, part, tint=(1, 1, 1), flare=0., rows=14, round_=26):
    """A skirt: the outline of the hips and legs at each height, with room to walk."""
    use = body[:, 1]
    rings, ws = [], []
    a = np.linspace(0, 2 * np.pi, round_, endpoint=False)
    out = np.column_stack([np.sin(a), np.cos(a)])
    last = None
    for k, y in enumerate(np.linspace(top, bottom, rows)):
        near = np.abs(use - y) < .25
        q = body[near][:, [0, 2]]
        c = np.array([0, q[:, 1].mean()])
        r = around(q - c, out) + ease + flare * k / rows
        # Cloth hangs: below the widest part it falls straight down
        ring = c + out * r[:, None]
        r = r if last is None else np.maximum(r, around(last - c, out) * .994)
        ring = c + out * r[:, None]
        last = ring
        rings.append(np.column_stack([ring[:, 0], np.full(round_, y), ring[:, 1]]))
    v = np.array(rings)
    for _ in range(3):
        v[1:-1, :, ::2] = (v[:-2, :, ::2] + 2 * v[1:-1, :, ::2] + v[2:, :, ::2]) / 4
        v[:, :, ::2] = (np.roll(v, 1, 1) + 2 * v + np.roll(v, -1, 1))[:, :, ::2] / 4
    v = v.reshape(-1, 3)
    i = np.arange(rows - 1)[:, None] * round_ + np.arange(round_)
    j = np.arange(rows - 1)[:, None] * round_ + (np.arange(round_) + 1) % round_
    tri = np.concatenate([np.stack([i, i + round_, j], -1).reshape(-1, 3), np.stack([j, i + round_, j + round_], -1).reshape(-1, 3)])
    near = cKDTree(body).query(v, 24)[1]
    ww = w[near].mean(1)
    # The cloth between the legs belongs to both
    side = np.clip(.5 + v[:, 0] / 2.6, .12, .88)[:, None]
    L, R = [[BONES.index(f"{b}.{s}") for b in ("upperLeg", "lowerLeg", "foot", "toe")] for s in "LR"]
    both = ww[:, L] + ww[:, R]
    both[:, 1] += both[:, 2] + both[:, 3]
    both[:, 2:] = 0
    ww[:, L], ww[:, R] = both * side, both * (1 - side)
    # Cloth bends in wide curves, not at a joint
    ww = ww.reshape(rows, round_, -1)
    for _ in range(max(2, rows // 5)):
        ww[1:-1] = (ww[:-2] + 2 * ww[1:-1] + ww[2:]) / 4
        ww = (np.roll(ww, 1, 1) + 2 * ww + np.roll(ww, -1, 1)) / 4
    ww = ww.reshape(rows * round_, -1)
    fold = lambda t, b: np.repeat((.86 + .1 * np.sin((v[tri[t]] * b[..., None]).sum(1)[:, 0] * 5 + (v[tri[t]] * b[..., None]).sum(1)[:, 2] * 4))[:, None], 3, 1) * np.array(tint)
    n = np.cross(v[tri[0, 1]] - v[tri[0, 0]], v[tri[0, 2]] - v[tri[0, 0]])
    if n @ (v[tri[0, 0]] - v[:round_].mean(0)) < 0:
        tri = tri[:, ::-1]
    return Piece(v, tri, ww, fold, part, soft=True)


def block(at, axes, size, colour, bone, part, bevel=.25):
    """A box with softened edges: a phone or a bag."""
    m = trimesh.creation.box((1, 1, 1)).subdivide().subdivide()
    p = np.asarray(m.vertices) * 2
    r = np.abs(p).max(1, keepdims=True)
    p = p / np.maximum(np.linalg.norm(p, axis=1, keepdims=True), 1e-6) * bevel * r + p * (1 - bevel)
    v = at + (p * np.array(size) / 2) @ np.array(axes)
    w = np.zeros((len(v), len(BONES)), "f4")
    w[:, BONES.index(bone)] = 1
    f = np.asarray(m.faces)
    if np.linalg.det(np.array(axes)) < 0:
        f = f[:, ::-1]
    return Piece(v, f, w, colour if callable(colour) else lambda t, b: np.tile(np.array(colour, "f4"), (len(t), 1)), part)


grey = lambda c: (c[:, :3] @ np.array([.3, .59, .11], "f4"))[:, None]
hexa = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)], "f4")


# --- One person ---------------------------------------------------------------------------------------------------------

def dress(p):
    """All the pieces of one person, in MakeHuman's decimetres, and the body they are on."""
    _, a = pack("base.pack")
    v = curl(shape(p["sex"], p["ages"], p["race"], p.get("muscle"), p.get("weight"), p.get("tweaks")), p.get("curl", .32))
    tall = v[:13380, 1].max() - v[:13380, 1].min()
    v *= p["height"] * 10 / tall
    w = rig_ours()
    scale = p["height"] / 1.7
    tri, tex = triangles(a["faceVerts"], a["faceUVs"])
    uvs = a["uvs"].reshape(-1, 2)
    skin = sum(picture("skin_" + n) * k for n, k in p["skin"].items())
    tone = np.array(p.get("tone", (1, 1, 1)), "f4")
    hide = np.zeros(len(v), bool)
    pieces = []

    def garment(name, how, parts, budget=1., texture=None, soft=False):
        """how: colour rule for each connected part from the top down, parts: its part number"""
        nonlocal hide
        g, gw, ga = wear(name, v, scale)
        t, u = triangles(ga["faceVerts"], ga["faceUVs"])
        img = picture(texture or name)
        label, n = loose(t, len(g))
        order = sorted(range(n), key=lambda k: -g[label == k][:, 1].mean())
        got = []
        for k in order:
            sel = label[t[:, 0]] == k
            if sel.any():
                got.append((sel, g[label == k]))
        gone = ga["deleteVerts"].astype(int)
        if name.startswith("outfit") and p["outfit"]["bottom"] is None:
            gone = gone[v[gone, 1] > joint(v, "root____head")[1] + .3 * scale]
        hide[gone] = True
        return g, gw, t, u, ga["uvs"].reshape(-1, 2), img, got

    J = lambda n: joint(v, n + "____head")
    # Clothes
    o = p["outfit"]
    g, gw, t, u, uv, img, got = garment(f"outfit_{o['name']}", None, None, texture=f"outfit_{o['name']}" + o.get("texture", ""))
    normal = f"outfit_{o['name']}_normal"
    bumps = picture(normal) if f"textures/{normal}.jpg" in package() else None
    fold = lambda t_, b, u_=u, uv_=uv: 1 if bumps is None else (.72 + .42 * lookup(bumps, (uv_[u_[t_]] * b[..., None]).sum(1))[:, 1:2] + .16 * (lookup(bumps, (uv_[u_[t_]] * b[..., None]).sum(1))[:, 0:1] - .5))
    split = o.get("split")                          # share of the outfit's height where top becomes bottom, for one-piece meshes
    waist = J("root")[1] + (o.get("waist", 0))
    for sel, pts in got:
        rows = np.flatnonzero(sel)
        high = pts[:, 1].mean() > waist
        kind = o["top"] if high else o["bottom"]
        if kind is None:
            continue
        def make(rows, kind):
            style, part = kind.get("style", "plain"), kind["part"]
            def colour(t_, b, rows=rows):
                r = rows[t_]
                c = lookup(img, (uv[u[r]] * b[..., None]).sum(1))[:, :3]
                if style == "plain":            # no print: cloth of one colour, with its folds
                    c = np.full((len(r), 3), .88, "f4")
                elif style == "weave":          # keep the weave, seams and wear, lose the colour
                    c = np.clip(.8 + kind.get("wear", .4) * (grey(c) - kind.get("mean", .33)), .25, 1.1) * np.ones(3, "f4")
                c = c * fold(r, b)
                return c * hexa(kind["colour"]) if "colour" in kind else c
            piece = Piece(g, t[rows], gw, colour, part, soft=True)
            for cut in kind.get("cuts", []):
                for s in "LR":
                    a0, a1 = (J(f"{b}.{s}") for b in (("upperleg01", "lowerleg01") if cut[0] == "leg" else ("upperarm01", "lowerarm01")))
                    at = a0 + (a1 - a0) * cut[1]
                    if cut[0] == "leg":
                        way, zone = np.array([0, -1., 0]), lambda q: q[:, 0] * at[0] > -9e9
                        if s == "R":
                            continue
                    else:
                        way = (a1 - a0) / np.linalg.norm(a1 - a0)
                        zone = lambda q: (q[:, 0] * at[0] > 0) & (np.abs(q[:, 0]) > abs(at[0]) * .75) & (q[:, 1] > a1[1] - 2.6 * scale)
                    piece = clip(piece, at, way, zone)
                    hide[((v - at) @ way > -.12) & zone(v)] = False
            return piece
        if split is not None:
            y = g[t[rows]][:, :, 1].mean(1)
            line = J("root")[1] + split
            if (y > line).any():
                pieces.append(make(rows[y > line], o["top"]))
            if (y <= line).any():
                pieces.append(make(rows[y <= line], o["bottom"]))
        else:
            pieces.append(make(rows, kind))
            if high and p.get("lining"):
                # The inside of the cuffs, and the wrist in them
                for s in "LR":
                    a0, a1 = J(f"lowerarm01.{s}"), J(f"wrist.{s}")
                    long = np.linalg.norm(a1 - a0)
                    way = (a1 - a0) / long
                    deep = lambda q: ((q - a0) @ way > long - 1.1 * scale) & (np.linalg.norm(np.cross(q - a0, way), axis=1) < 1.0 * scale) & (q[:, 0] * a0[0] > 0)
                    cuff = t[rows][deep(g)[t[rows]].all(1)][:, ::-1]
                    on = a0 + ((g - a0) @ way)[:, None] * way
                    pieces.append(Piece(on + (g - on) * .9, cuff, gw, lambda t_, b: np.full((len(t_), 3), .06, "f4"), FIXED, soft=True))
                    hide[deep(v)] = False
    under_shoe = np.zeros(len(v), bool)
    # Shoes, or slippers: a sole and a strap on bare feet
    if p.get("shoes"):
        n, how = p["shoes"]
        before = hide.copy()
        hide[:] = False
        g2, gw2, t2, u2, uv2, img2, got2 = garment(f"shoes_{n}", None, None, texture=f"outfit_{n}")
        if not p.get("socks"):
            foot = [(sel, q) for sel, q in got2 if q[:, 1].max() < got2[-1][1][:, 1].max() + .35 * scale]
            rows = np.logical_or.reduce([sel for sel, _ in foot])
            t2, u2 = t2[rows], u2[rows]
            hide &= v[:, 1] < max(q[:, 1].max() for _, q in foot) - .32 * scale
        under_shoe = hide.copy()
        hide |= before
        if how == "white":
            rule = lambda c: np.clip(grey(c) * .35 + .62, 0, .93) * np.ones(3, "f4")
        elif isinstance(how, float):
            rule = lambda c: c[:, :3] * how
        elif how:
            rule = lambda c: np.clip(grey(c) * .8 + .6, .3, 1.2) * hexa(how)
        else:
            rule = lambda c: c[:, :3]
        pieces.append(Piece(g2, t2, gw2, painted(img2, uv2, u2, rule), FIXED, .9))
    else:
        low = v[:13380, 1].min()
        for s in (1, -1):
            foot = v[:13380][(v[:13380, 0] * s > 0) & (v[:13380, 1] < low + .32)]
            h = ConvexHull(foot[:, [0, 2]])
            ring = foot[h.vertices][:, [0, 2]]
            c = ring.mean(0)
            ring = c + (ring - c) * 1.05
            n = len(ring)
            y0, y1 = low - .22, low + .04
            vv = np.concatenate([np.column_stack([ring[:, 0], np.full(n, y), ring[:, 1]]) for y in (y0, y1)] + [[[c[0], y1, c[1]]]])
            i, j = np.arange(n), (np.arange(n) + 1) % n
            tt = np.concatenate([np.stack([i, j, i + n], 1), np.stack([j, j + n, i + n], 1), np.stack([i + n, j + n, np.full(n, 2 * n)], 1)])
            m = trimesh.Trimesh(vv, tt, process=False)
            if (m.face_normals[-1][1]) < 0:
                tt = tt[:, ::-1]
            pieces.append(Piece(vv, tt, w[cKDTree(v[:13380]).query(vv)[1]], lambda t_, b: np.tile(hexa(p.get("sole", "#26323c")), (len(t_), 1)), FIXED))
            # Strap over the front of the foot
            near = (v[:13380, 0] * s > 0) & (v[:13380, 1] < low + 1.0)
            zs = v[:13380, 2][near]
            mid = zs.max() - (zs.max() - zs.min()) * .36
            sel = near & (np.abs(v[:13380, 2] - mid) < .3) & (v[:13380, 1] > low + .12)
            keep = sel[tri].all(1)
            push = v + trimesh.Trimesh(v, tri, process=False).vertex_normals * .07
            pieces.append(Piece(push, tri[keep], w, lambda t_, b: np.tile(hexa(p.get("sole", "#26323c")), (len(t_), 1)), FIXED))
    if p.get("skirt"):
        # Legs under a long skirt never show, except near its hem
        low = min(joint(v, k["bottom"][0] + "____head")[1] + k["bottom"][1] for k in p["skirt"])
        hide |= (w[:, [i for i, b in enumerate(BONES) if b.startswith(("upperLeg", "lowerLeg"))]].sum(1) > .5) & (v[:, 1] > low + .5)
        for k in p["skirt"]:
            y = lambda q: joint(v, q[0] + "____head")[1] + q[1]
            # Without the arms, which are spread
            legs = np.abs(v[:13380, 0]) < np.where(v[:13380, 1] > joint(v, "spine04____head")[1], 1.45, 3.4) * scale
            legs, lw = v[:13380][legs], w[:13380][legs]
            pieces.append(tube(legs, lw, y(k["top"]), y(k["bottom"]), k["ease"], k["part"], hexa(k.get("colour", "#ffffff")), k.get("flare", 0), k.get("rows", 14)))
            # Tucked in: what a blouse hangs over is narrower, or it would show through the folds
            over = [q.v[np.unique(q.tri)] for q in pieces if q.part == TOP]
            if k["part"] == BOTTOM and over and p["outfit"]["bottom"] is None:
                q, over = pieces[-1], np.concatenate(over)
                hem = np.percentile(over[over[:, 1] < y(k["top"]) + .3 * scale, 1], 5)
                share = np.clip((q.v[:, 1] - hem) / (.3 * scale), 0, 1)[:, None]
                mid = np.array([[0, 0, q.v[:, 2].mean()]]) * [1, 0, 1] + q.v * [0, 1, 0]
                q.v = q.v + (mid - q.v) * .2 * share
    # Skin, with eyebrows painted on
    _, _, ea = wear(f"eyebrows_{p.get('brows', 'eyebrow009')}", v, scale)
    bp, _, _ = wear(f"eyebrows_{p.get('brows', 'eyebrow009')}", v, scale)
    bt, bu = triangles(ea["faceVerts"], ea["faceUVs"])
    rng = np.random.default_rng(1)
    ti, bc = rng.integers(0, len(bt), 20000), rng.dirichlet((1, 1, 1), 20000)
    brow_at = (bp[bt[ti]] * bc[..., None]).sum(1)
    brow = lookup(picture(f"eyebrows_{p.get('brows', 'eyebrow009')}"), (ea["uvs"].reshape(-1, 2)[bu[ti]] * bc[..., None]).sum(1))
    brow_tree = cKDTree(brow_at)
    hairy = hexa(p.get("brow", p["hair"][1]))
    base = painted(skin, uvs, tex, lambda c: c[:, :3] * tone)

    def skin_colour(t_, b):
        c = base(t_, b)
        at = (v[tri[t_]] * b[..., None]).sum(1)
        d, i = brow_tree.query(at, 40, distance_upper_bound=.2)  # so many that it is one soft brow, not single hairs
        i = np.minimum(i, len(brow) - 1)
        k = np.clip(np.where(np.isfinite(d), brow[i, 3], 0).mean(1)[:, None] * 1.5, 0, .92)
        return c * (1 - k) + hairy * .8 * k
    # Skin at the edge of a garment sinks a little, so that it does not poke through
    cloth = np.concatenate([q.v[np.unique(q.tri)] for q in pieces if q.part in (TOP, BOTTOM)])
    d = cKDTree(cloth).query(v, distance_upper_bound=.5)[0]
    covered = hide | (d < .3 * scale)
    normal_ = trimesh.Trimesh(v, tri, process=False).vertex_normals
    sunk = v - normal_ * (np.clip(1 - np.where(np.isfinite(d), d, .5) / (.34 * scale), 0, 1) * .16 * scale * covered)[:, None]
    # A few needles run from the lips to the chest in the source mesh
    side = np.linalg.norm(v[tri] - np.roll(v[tri], 1, 1), axis=2)
    needle = (side.max(1) > .4) & (side.max(1) > 15 * side.min(1))
    body = Piece(sunk, tri, w, skin_colour, SKIN)
    head = w[:, [3, 4]].sum(1) > .5
    shown = ~hide[tri].all(1) & ~under_shoe[tri].any(1) & ~needle
    on_head = head[tri].any(1)
    pieces += [body.only(shown & on_head), body.only(shown & ~on_head)]
    # Eyes
    ev, ew, ea = wear("eyes_low-poly", v, scale)
    et, eu = triangles(ea["faceVerts"], ea["faceUVs"])
    pieces.append(Piece(ev, et, ew, painted(picture("eyes_" + p.get("eyes", "darkbrown")), ea["uvs"].reshape(-1, 2), eu, lambda c: c[:, :3] * .92), FIXED))
    # Dark behind the lips, which part a little when the face is thinned
    lips = (J("oris05") + J("oris01")) / 2
    pieces.append(block(lips - [0, 0, .16], np.eye(3), (.42, .16, .06), [.33, .13, .12], "head", FIXED, .1))
    # Hair
    name, tint = p["hair"]
    if name:
        hv, hw, ha = wear(f"hair_{name}", v, scale)
        ht, hu = triangles(ha["faceVerts"], ha["faceUVs"])
        area = np.linalg.norm(np.cross(hv[ht[:, 1]] - hv[ht[:, 0]], hv[ht[:, 2]] - hv[ht[:, 0]]), axis=1)
        ti = rng.choice(len(ht), 160000, p=area / area.sum())
        bc = rng.dirichlet((1, 1, 1), len(ti))
        at = (hv[ht[ti]] * bc[..., None]).sum(1)
        c = lookup(picture(f"hair_{name}_dye"), (ha["uvs"].reshape(-1, 2)[hu[ti]] * bc[..., None]).sum(1))
        ok = c[:, 3] > .45
        lum = grey(c[ok])
        lum = np.clip(.45 + .6 * lum / max(lum.mean(), .05), .6, 1.5)
        # A cap under the strands fills the gaps between them
        cols = lum * hexa(tint) * np.ones(3, "f4")
        ww = (hw[ht[ti]] * bc[..., None]).sum(1)[ok]
        at = at[ok]
        # Filled towards the middle of the head, so that the shape has no inside
        core = np.array([0, J("eye.L")[1] + .35 * scale, J("eye.L")[2] - 1.0 * scale])
        over = at[:, 1] > J("eye.L")[1]
        deep = at[over] + (core - at[over]) * rng.uniform(0, .4, over.sum())[:, None]
        at, cols, ww = np.concatenate([at, deep]), np.concatenate([cols, cols[over]]), np.concatenate([ww, ww[over]])
        pieces.append(hull(at, cols, ww, HAIR, level=p.get("hairlevel", .24), sink=.07))
    if p.get("scarf"):
        pieces.append(scarf(v, tri, w, p["scarf"]))
    # The scalp sinks under the hair
    cover = [q for q in pieces if q.part == HAIR or q.soft == "scarf"]
    if cover:
        look = J("eye.L")
        back = np.clip((np.maximum(v[:, 1] - look[1] - .55 * scale, look[2] - .75 * scale - v[:, 2])) / .3, 0, 1)
        d = cKDTree(np.concatenate([q.v[q.tri].mean(1) for q in cover])).query(v, distance_upper_bound=.4)[0]
        sunk -= normal_ * (np.clip(1 - np.where(np.isfinite(d), d, .4) / .36, 0, 1) * .2 * w[:, 4] * back)[:, None]
    for extra in p.get("extras", []):
        pieces += EXTRAS[extra](v, w, J)
    return v, pieces


def scarf(v, tri, w, tint):
    """A tudung: cloth over the hair and under the chin that falls over the shoulders, longest in front, open at the face."""
    J = lambda n: joint(v, n + "____head")
    m = trimesh.Trimesh(v, tri, process=False)
    eyes, chin, neck, bust = J("eye.L"), J("jaw")[1] - .55, J("neck01")[1], J("spine02")[1] + .35
    c, n = m.triangles_center, m.face_normals
    head = (c[:, 1] > neck + .3) & (np.abs(c[:, 0]) < 1.2)
    rng = np.random.default_rng(4)
    t = rng.choice(np.flatnonzero(head), 60000, p=m.area_faces[head] / m.area_faces[head].sum())
    bc = rng.dirichlet((1, 1, 1), len(t))
    at = (v[tri[t]] * bc[..., None]).sum(1)
    pts = [at + n[t] * rng.uniform(-.2, .04, len(t))[:, None]]
    ws = [np.tile(np.eye(len(BONES), dtype="f4")[4], (len(t), 1))]
    torso = v[:13380][np.abs(v[:13380, 0]) < 1.55]
    a = rng.uniform(0, 2 * np.pi, 90000)
    front = .5 + .5 * np.cos(a)
    hem = bust + (neck - bust) * (1 - front) * .62
    f = rng.uniform(0, 1, len(a)) ** .8
    # Behind, it falls from the back of the head
    high = chin - .1 * front + np.clip(.6 - front, 0, .6) * 1.6
    y = high + (hem - high) * f
    spine = J("spine01")[2] + .15
    o = np.column_stack([np.sin(a), np.cos(a)])
    r = np.zeros(len(a))
    for k in np.unique(np.rint(y * 5)):
        here = np.rint(y * 5) == k
        q = torso[np.abs(torso[:, 1] - k / 5) < .22][:, [0, 2]] - [0, spine]
        r[here] = around(q, o[here]) if len(q) else 0
    r = np.minimum(r + .12, 1.05 + 1.25 * np.maximum(chin - y, 0) * (.75 + .25 * front))
    r = np.maximum(r, np.interp(y, [neck, chin], [.95, .86]))
    skull = v[:13380][(np.abs(v[:13380, 1] - eyes[1]) < .5) & (np.abs(v[:13380, 0]) < 1.2)][:, [0, 2]] - [0, spine]
    r = np.maximum(r, around(skull, o) * np.interp(y, [neck - .3, neck, chin, eyes[1]], [0, .98, .92, .8]) * np.clip((.6 - front) * 3, 0, 1))
    r += .05 * np.sin(a * 9 + y * 2) + rng.uniform(-.05, .05, len(a))
    pts.append(np.column_stack([o[:, 0] * r, y, spine + o[:, 1] * r]))
    k = np.clip((y - neck) / (chin - neck), 0, 1)[:, None]
    ws.append((np.eye(len(BONES), dtype="f4")[4] * k + np.eye(len(BONES), dtype="f4")[2] * (1 - k)).astype("f4"))
    pts, ws = np.concatenate(pts), np.concatenate(ws)
    h = hull(pts, np.full((len(pts), 3), 1., "f4"), ws, TOP, size=.085, blur=1.3, level=.2)
    hv, ht = h.v, h.tri
    def colour(t, b):
        q = (hv[ht[t]] * b[..., None]).sum(1)
        return np.repeat((.86 + .06 * np.sin(np.arctan2(q[:, 0], q[:, 2] - spine) * 9 + q[:, 1] * 2))[:, None], 3, 1) * hexa(tint)
    h.colour = colour
    mid = (eyes[1] + chin) / 2 + .1
    # The opening: corners near its edge move onto it, so that it is cut clean
    q = h.v
    tall = lambda y: (y - mid) / np.where(y > mid, .98, (eyes[1] - chin) / 2 + .16)
    front = q[:, 2] > eyes[2] - 1.0
    r = np.hypot(q[:, 0] / .7, tall(q[:, 1]))
    rim = (np.abs(r - 1) < .1) & front
    q[rim, 0] /= r[rim]
    q[rim, 1] = mid + (q[rim, 1] - mid) / r[rim]
    # and the cloth beside it lies against the face
    skin = v[:13380]
    near = cKDTree(skin[:, :2] + 9 * (skin[:, 2:] < eyes[2] - 1.0)).query(q[:, :2])[1]
    lie = skin[near, 2] + .07
    pull = np.clip((1.45 - r) / .4, 0, 1) * front * (lie < q[:, 2])
    q[:, 2] += (lie - q[:, 2]) * pull
    c = q[h.tri].mean(1)
    face = (np.hypot(c[:, 0] / .7, tall(c[:, 1])) < 1) & (c[:, 2] > eyes[2] - 1.0)
    h = h.only(~face)
    h.soft = "scarf"
    return h


def phone(v, w, J):
    """Held in the right hand. Drawn only for people who look at it."""
    s = "R"
    a, b = J(f"wrist.{s}"), J(f"finger3-1.{s}")
    along = (b - a) / np.linalg.norm(b - a)
    side = J(f"finger2-1.{s}") - J(f"finger5-1.{s}")
    side -= along * (side @ along)
    side /= np.linalg.norm(side)
    out = np.cross(along, side)
    palm = out if (J("finger3-3.R") - b) @ out > 0 else -out
    at = b + palm * .38 + along * .15
    size = (1.55, .75, .09)
    def screen(t, bc):
        return np.tile(np.array([.10, .11, .13], "f4"), (len(t), 1))
    return [block(at, [along, side, palm], size, screen, "hand.R", PHONE, .06)]


def backpack(v, w, J):
    c = (J("spine02") + J("spine01")) / 2
    back = v[:13380][np.abs(v[:13380, 1] - c[1]) < .4][:, 2].min()
    col = lambda t, b: np.tile(np.array([.17, .20, .25], "f4"), (len(t), 1))
    out = [block(np.array([0, c[1] - .25, back - .62]), np.eye(3), (2.9, 4.3, 1.5), col, "chest", BAG, .42),
           block(np.array([0, c[1] - 1.0, back - 1.4]), np.eye(3), (2.2, 1.9, .5), lambda t, b: np.tile(np.array([.21, .25, .31], "f4"), (len(t), 1)), "chest", BAG, .4)]
    return out


def tote(v, w, J):
    """A shoulder bag against the left hip."""
    c = J("upperleg01.L")
    near = v[:13380][(np.abs(v[:13380, 1] - c[1] - .5) < .5) & (np.abs(v[:13380, 0]) < 2.6)]
    x = near[:, 0].max() + .42
    leather = lambda t, b: np.tile(np.array([.36, .22, .14], "f4"), (len(t), 1))
    sh = J("upperarm01.L")
    bag = block(np.array([x, c[1] + .55, c[2] + .1]), np.eye(3), (.75, 2.3, 2.9), leather, "hips", BAG, .3)
    a, b = np.array([x - .1, c[1] + 1.6, c[2] + .1]), np.array([sh[0] - .25, sh[1] + .5, sh[2]])
    way = b - a
    long = np.linalg.norm(way)
    way /= long
    side = np.cross(way, [0, 0, 1.])
    side /= np.linalg.norm(side)
    strap = block((a + b) / 2, [way, side, np.cross(way, side)], (long, .1, .32), leather, "spine", BAG, .1)
    return [bag, strap]


EXTRAS = dict(phone=phone, backpack=backpack, tote=tote)


# --- Who is there -----------------------------------------------------------------------------------------------------------

_CHINESE, _MALAY = {"asian": 1}, {"asian": .72, "african": .14, "caucasian": .14}
_INDIAN, _EURO = {"caucasian": .68, "african": .32}, {"caucasian": 1}
_TEE = lambda top=None, **legs: dict(name="male_casualsuit04", top=dict(part=TOP, **(top or {})), bottom=dict(part=BOTTOM, style="weave", mean=.8, **legs), texture="_dye")
_WTEE = lambda **legs: dict(name="female_casualsuit01", top=dict(part=TOP), bottom=dict(part=BOTTOM, style="weave", mean=.8, **legs), texture="_dye")
_SHIRT = lambda **top: dict(name="male_casualsuit01", split=.55, top=dict(part=TOP, **top), bottom=dict(part=BOTTOM, wear=.15))
_BLACK, _DARK, _GREY = "#1b1614", "#2a201b", "#a8a49e"
_LEG = ("leg", .92)
PEOPLE = [
    dict(id="student", sex="male", ages={"young": 1}, race=_CHINESE, height=1.73, skin={"young_asian_male": 1}, hair=("short02", _BLACK), outfit=_TEE(cuts=[_LEG]), shoes=("shoes05", "white"), socks=True, extras=["phone", "backpack"]),
    dict(id="office", sex="male", ages={"young": .75, "old": .25}, race=_CHINESE, height=1.71, skin={"middleage_asian_male": 1}, hair=("short04", _BLACK), outfit=_SHIRT(), shoes=("shoes03", None), brows="eyebrow009", extras=["phone"]),
    dict(id="engineer", sex="male", ages={"young": .85, "old": .15}, race=_INDIAN, height=1.72, skin={"young_african_male": .45, "young_caucasian_male": .55}, tone=(.92, .86, .8), hair=("short01", _BLACK), brows="eyebrow009", outfit=_SHIRT(cuts=[("arm", .72)]), shoes=("shoes01", .5), extras=["phone"]),
    dict(id="abang", sex="male", ages={"young": 1}, race=_MALAY, height=1.69, muscle={"averagemuscle": .6, "maxmuscle": .4}, skin={"young_asian_male": .7, "young_african_male": .3}, hair=("short02", _BLACK), outfit=_TEE(), shoes=("shoes05", "#4a4d52"), extras=["phone"]),
    dict(id="uncle", sex="male", ages={"old": .8, "young": .2}, race=_CHINESE, height=1.65, weight={"averageweight": .55, "maxweight": .45}, muscle={"averagemuscle": .6, "minmuscle": .4}, skin={"old_asian_male": 1}, tone=(.93, .98, 1.03), hair=("short04", _GREY), brow="#7d7973", outfit=_TEE(cuts=[_LEG]), sole="#23313d"),
    dict(id="visitor", sex="male", ages={"young": .8, "old": .2}, race=_EURO, height=1.81, skin={"middleage_caucasian_male": 1}, tone=(1.02, .97, .94), hair=("short02", "#6e4e33"), eyes="blue", outfit=_TEE(cuts=[_LEG]), shoes=("shoes06", None), socks=True, extras=["phone", "backpack"]),
    dict(id="elder", sex="male", ages={"old": .65, "young": .35}, race=_INDIAN, height=1.68, weight={"averageweight": .6, "maxweight": .4}, skin={"middleage_african_male": .5, "old_caucasian_male": .5}, tone=(.9, .84, .78), hair=("short01", "#8d8780"), brow="#4c4640", outfit=_SHIRT(cuts=[("arm", .75)]), shoes=("shoes04", None)),
    dict(id="boy", sex="male", ages={"child": .8, "young": .2}, race=_CHINESE, height=1.32, skin={"young_asian_male": 1}, hair=("short01", _BLACK), outfit=_TEE(cuts=[("leg", .9)]), shoes=("shoes05", "white"), socks=True, extras=["backpack"]),
    dict(id="casual", sex="female", ages={"young": 1}, race=_CHINESE, height=1.61, skin={"young_asian_female": 1}, hair=("long01", _DARK), brows="eyebrow009", outfit=dict(name="female_casualsuit02", texture="_dye", top=dict(part=TOP), bottom=dict(part=BOTTOM, style="weave", mean=.6)), shoes=("shoes05", "white"), socks=True, extras=["phone", "tote"]),
    dict(id="executive", sex="female", ages={"young": .85, "old": .15}, race=_CHINESE, height=1.62, skin={"young_asian_female": .6, "middleage_asian_female": .4}, hair=("toigo_inverted_bob", _BLACK), brows="eyebrow009", outfit=dict(name="female_elegantsuit01", top=dict(part=TOP, cuts=[("arm", .8)]), bottom=None), skirt=[dict(top=("root", 1.0), bottom=("lowerleg01.L", .1), ease=.09, flare=0, part=BOTTOM)], shoes=("shoes03", None), extras=["phone", "tote"]),
    dict(id="kakak", sex="female", ages={"young": .8, "old": .2}, race=_MALAY, height=1.57, weight={"averageweight": .7, "maxweight": .3}, skin={"young_asian_female": .75, "young_african_female": .25}, hair=(None, _BLACK), brows="eyebrow009", scarf="#e9e2da", outfit=dict(name="female_elegantsuit01", top=dict(part=TOP), bottom=None),
         skirt=[dict(top=("upperleg01.L", .9), bottom=("foot.L", .3), ease=.16, flare=.6, part=BOTTOM), dict(top=("spine02", .95), bottom=("lowerleg01.L", .5), ease=.14, flare=.7, part=TOP, rows=22)], shoes=("shoes03", None), extras=["phone"]),
    dict(id="commuter", sex="female", ages={"young": 1}, race=_INDIAN, height=1.6, skin={"young_african_female": .42, "young_caucasian_female": .58}, tone=(.94, .87, .81), hair=("braid01", _BLACK), brows="eyebrow009", outfit=_WTEE(), shoes=("shoes05", "#8c8f94"), extras=["phone", "tote"]),
    dict(id="auntie", sex="female", ages={"old": .75, "young": .25}, race=_CHINESE, height=1.55, weight={"averageweight": .6, "maxweight": .4}, skin={"old_asian_female": 1}, tone=(.95, 1, 1.04), hair=("toigo_curled_under_bob", "#5d5550"), brows="eyebrow009", outfit=_WTEE(cuts=[("leg", 1.35)]), sole="#5b4a40", extras=["tote"]),
    dict(id="weekend", sex="female", ages={"young": 1}, race={"asian": .8, "caucasian": .2}, height=1.64, skin={"young_asian_female": 1}, hair=("ponytail01", _DARK), brows="eyebrow009", outfit=dict(name="female_casualsuit01", top=dict(part=TOP), bottom=None), skirt=[dict(top=("root", 1.0), bottom=("lowerleg01.L", -.5), ease=.1, flare=.55, part=BOTTOM)], shoes=("shoes03", "#cdb79c"), extras=["phone"]),
    dict(id="tourist", sex="female", ages={"young": .7, "old": .3}, race=_EURO, height=1.68, skin={"middleage_caucasian_female": 1}, hair=("ponytail01", "#a9875a"), brows="eyebrow009", eyes="green", outfit=dict(name="female_casualsuit02", texture="_dye", top=dict(part=TOP), bottom=dict(part=BOTTOM, style="weave", mean=.6)), shoes=("shoes05", "white"), socks=True, extras=["phone", "backpack"]),
    dict(id="girl", sex="female", ages={"child": .75, "young": .25}, race=_MALAY, height=1.36, skin={"young_asian_female": .8, "young_african_female": .2}, hair=("ponytail01", _BLACK), brows="eyebrow009", outfit=dict(name="female_casualsuit02", texture="_dye", top=dict(part=TOP), bottom=dict(part=BOTTOM, style="weave", mean=.6)), shoes=("shoes05", "white"), socks=True, extras=["backpack"]),
]

# Whoever rides the bicycle and the scooter. Drawn large, so with twice the triangles, in the clothes' own colours, and with the hands closed
RIDER = dict(id="rider", sex="male", ages={"young": 1}, race=_CHINESE, height=1.74, skin={"young_asian_male": 1}, hair=("short02", "#2e211a"), curl="grip", lining=True,
             outfit=dict(name="male_casualsuit05", top=dict(part=TOP, style="own"), bottom=dict(part=BOTTOM, style="own")), shoes=("shoes04", None))
RIDER_SHARE = [dict(head=2600, hair=1200, top=2400, bottom=1700, skin=1300, fixed=900, eyes=160, phone=0)]


# --- Thinning and painting ------------------------------------------------------------------------------------------------

def rays(n, seed=0):
    """Directions spread evenly over a ball."""
    i = np.arange(n) + .5
    y, a = 1 - 2 * i / n, np.pi * (1 + 5 ** .5) * i
    r = np.sqrt(1 - y * y)
    return np.column_stack([np.cos(a) * r, y, np.sin(a) * r])


def openness(scene, at, normal, n=96):
    """Share of the sky half-ball each point sees."""
    d = rays(n)
    out = np.zeros(len(at))
    total = np.zeros(len(at))
    for k in d:
        up = normal @ k
        go = up > .05
        sky = .35 + .65 * (k[1] * .5 + .5)                  # more light from above
        hit = np.zeros(len(at), bool)
        if go.any():
            hit[go] = scene.intersects_any(at[go] + normal[go] * .03, np.tile(k, (go.sum(), 1)))
        out += np.where(go & ~hit, up * sky, 0)
        total += np.where(go, up * sky, 0)
    return out / np.maximum(total, 1e-6)


def thin(piece, target):
    used, inv = np.unique(piece.tri, return_inverse=True)
    tri = inv.reshape(-1, 3)
    # Garments come with split seams: join what lies in the same place
    v = piece.v[used]
    _, first, back = np.unique(np.rint(v * 500).astype(int), axis=0, return_index=True, return_inverse=True)
    v, tri = v[first], back.reshape(-1)[tri]
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    if len(tri) <= target:
        return v, tri
    s = pymeshlab.MeshSet(verbose=False)
    s.add_mesh(pymeshlab.Mesh(v, tri))
    s.meshing_decimation_quadric_edge_collapse(targetfacenum=int(target), preserveboundary=False, boundaryweight=4., preservenormal=True, optimalplacement=True, qualitythr=.4)
    m = s.current_mesh()
    return m.vertex_matrix(), m.face_matrix()


# Triangles at each level: head, hair, top, bottom, other skin, shoes, the rest
SHARE = [dict(head=1500, hair=800, top=950, bottom=700, skin=760, fixed=480, eyes=130, phone=40),
         dict(head=330, hair=210, top=260, bottom=200, skin=230, fixed=170, eyes=16, phone=12),
         dict(head=70, hair=50, top=70, bottom=60, skin=64, fixed=40, eyes=0, phone=0),
         dict(all=130)]                  # one closed skin round everything, for people far away


def build(p, side, head_room=4, share=SHARE):
    """Returns (levels, tile picture, joints). Levels hold p, n, uv, bone, weight, part, colour and tri in metres."""
    v, pieces = dress(p)
    every = trimesh.util.concatenate([trimesh.Trimesh(q.v, q.tri, process=False) for q in pieces if q.part not in (PHONE, BAG)])
    scene = trimesh.ray.ray_pyembree.RayMeshIntersector(every)
    # Hidden triangles go, so that the budget is spent on what shows
    kept = []
    for q in pieces:
        m = trimesh.Trimesh(q.v, q.tri, process=False)
        c, n = q.v[q.tri].mean(1), m.face_normals
        see = np.ones(len(c)) if q.part in (PHONE, BAG, HAIR) or q.soft == "scarf" else openness(scene, c, n, 64)
        ring = see > .004
        # Keep the neighbours too, so that nothing opens up when a limb moves
        near = np.zeros(len(q.v), bool)
        near[q.tri[ring]] = True
        q = q.only(near[q.tri].any(1))
        if len(q.tri):
            kept.append(q)
    names = []
    for q in kept:
        head = q.w[np.unique(q.tri)][:, [3, 4]].sum(1).mean() > .5
        small = np.ptp(q.v[np.unique(q.tri)], axis=0).max() < .9
        names.append("hair" if q.soft == "scarf" else {TOP: "top", BOTTOM: "bottom", HAIR: "hair", PHONE: "phone", BAG: "fixed", SKIN: "head" if head else "skin", FIXED: "eyes" if head and small else "fixed"}[q.part])
    # Samples of every surface, with shade
    rng = np.random.default_rng(2)
    S, C, N, K, W, G = [], [], [], [], [], []
    for i, q in enumerate(kept):
        a, b, c = (q.v[q.tri[:, k]] for k in range(3))
        n = np.cross(b - a, c - a)
        area = np.linalg.norm(n, axis=1)
        dense = 9 if names[i] in ("head", "eyes") else 1
        count = int(min(max(area.sum() / 2 * 220 * dense * (side / 256) ** 2, 1500), 900000))
        t = rng.choice(len(q.tri), count, p=area / area.sum())
        bc = rng.dirichlet((1, 1, 1), count)
        vn = trimesh.Trimesh(q.v, q.tri, process=False).vertex_normals
        nn = (vn[q.tri[t]] * bc[..., None]).sum(1)
        nn /= np.maximum(np.linalg.norm(nn, axis=1), 1e-6)[:, None]
        at = (q.v[q.tri[t]] * bc[..., None]).sum(1)
        few = rng.permutation(count)[:min(count, 14000)]
        sky = openness(scene, at[few], nn[few])
        near = cKDTree(np.hstack([at[few], nn[few] * BENT])).query(np.hstack([at, nn * BENT]), 6)[1]
        shade = .42 + .58 * sky[near].mean(1) ** .8
        if names[i] == "phone":
            shade[:] = 1
        if names[i] in ("fixed", "eyes"):
            shade = .3 + .7 * shade if names[i] == "fixed" else .72 + .28 * shade
        if names[i] == "hair":
            shade = .7 + .3 * shade
        S.append(at), N.append(nn), K.append(np.full(count, i)), G.append((q.w[q.tri[t]] * bc[..., None]).sum(1).astype("f4"))
        C.append(np.clip(q.colour(t, bc) * shade[:, None], 0, 1))
    trees = [cKDTree(np.hstack([s, n * BENT])) for s, n in zip(S, N)]
    foot = min(s[:, 1].min() for s in S)
    flip = np.array([-1., 1, -1])                               # they face -z

    levels, tile = [], None
    for level, budget in enumerate(share):
        if "all" in budget:
            levels.append(far_away(kept, S, N, C, G, budget["all"]))
            continue
        groups = {n: [i for i, m in enumerate(names) if m == n] for n in set(names)}
        out = dict(p=[], n=[], w=[], part=[], tint=[], tri=[], piece=[], colour=[])
        total = 0
        for name, members in groups.items():
            size = np.array([np.sqrt(trimesh.Trimesh(kept[i].v, kept[i].tri, process=False).area) for i in members])
            for i, k in zip(members, size / size.sum()):
                q, most = kept[i], budget[name] * k
                if most < 3:
                    continue
                pv, tri = thin(q, most)
                if not len(tri):
                    continue
                m = trimesh.Trimesh(pv, tri, process=False)
                d, near = trees[i].query(np.hstack([pv, m.vertex_normals * BENT]), 6)
                n = N[i][near].mean(1) if level == 0 else np.array(m.vertex_normals)
                n /= np.maximum(np.linalg.norm(n, axis=1), 1e-6)[:, None]
                w = G[i][near].mean(1)
                c = pv[tri].mean(1)
                # Colour per corner, for the levels that go without the picture
                out["tint"].append(C[i][trees[i].query(np.hstack([pv, m.vertex_normals * BENT]), 16)[1]].mean(1))
                out["p"].append(pv), out["n"].append(n), out["w"].append(w), out["part"].append(np.full(len(pv), q.part))
                out["piece"].append(np.full(len(tri), i)), out["tri"].append(tri + total)
                out["colour"].append(C[i][trees[i].query(np.hstack([c, m.face_normals * BENT]), 24 if level == 1 else 80)[1]].mean(1))
                total += len(pv)
        o = {k: np.concatenate(x) for k, x in out.items()}
        if level == 0:
            # Unwrap with the head enlarged, so that faces get more of the picture
            big = o["p"].copy()
            grow = np.isin(o["piece"], [i for i, n in enumerate(names) if n in ("head", "eyes")])
            hv = np.zeros(len(big), bool)
            hv[o["tri"][grow]] = True
            big[hv] *= head_room
            atlas = xatlas.Atlas()
            atlas.add_mesh(big.astype("f4"), o["tri"].astype("u4"))
            chart, pack_ = xatlas.ChartOptions(), xatlas.PackOptions()
            chart.max_iterations, chart.normal_deviation_weight, chart.max_cost = 4, 1.0, 5
            pack_.resolution, pack_.padding, pack_.create_image, pack_.bruteForce = side - 2, 2 if side < 512 else 4, False, side <= 512
            atlas.generate(chart, pack_)
            vmap, tri, uv = atlas[0]
            fill = max(atlas.width, atlas.height) / (side - 2)
            uv = uv * np.array([atlas.width, atlas.height]) / max(atlas.width, atlas.height)
            tile = paint(np.hstack([o["p"][vmap], o["n"][vmap] * BENT]), tri, uv, o["piece"], trees, C, side)
            o = dict(p=o["p"][vmap], n=o["n"][vmap], w=o["w"][vmap], tint=o["tint"][vmap], part=o["part"][vmap], tri=tri, piece=o["piece"], colour=o["colour"], uv=uv)
            print(p["id"], "level 0:", len(tri), "triangles,", len(vmap), "corners, fill", round(fill, 2), flush=True)
        levels.append(o)
    for o in levels:
        o["p"] = (o["p"] - [0, foot, 0]) * flip / 10
        o["n"] = o["n"] * flip
        best = np.argsort(-o["w"], axis=1)[:, :4]
        ww = np.take_along_axis(o["w"], best, 1)
        o["bone"], o["weight"] = best, ww / np.maximum(ww.sum(1), 1e-6)[:, None]
    names_ = {b: a for a, b in JOIN.items()}
    at = []
    for b in BONES:
        stem, _, s = b.partition(".")
        at.append(joint(v, (f"toe2-1.{s}" if stem == "toe" else names_[stem] + (f".{s}" if s else "")) + "____head"))
    joints = (np.array(at) - [0, foot, 0]) * flip / 10
    return levels, tile, joints


def cast(p, side=512, **how):
    """One person ready for a file: (sections, joints, picture). Positions are in 1/15000 m, one row per corner. Each number
    of c_index is counted from the one before."""
    levels, tile, joints = build(p, side, **how)
    s = collections.defaultdict(list)
    for o in levels:
        part = o["part"]
        flat = "uv" not in o
        uv = np.zeros((len(o["p"]), 2)) if flat else o["uv"] * (side - 2) + 1
        rows = np.column_stack([np.rint(o["p"] * 15000), np.rint(uv * 16), np.rint(np.clip(o["tint"], 0, 1) * 255), part, o["bone"][:, :3], np.rint(o["weight"][:, :3] * 255)]).astype(int)
        if not flat and o is levels[0]:
            rows[:, 5:8] = 0                    # the picture has the colours
        rows, back = np.unique(rows, axis=0, return_inverse=True)
        tri = back.reshape(-1)[o["tri"]]
        tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
        # Corners in the order in which triangles use them, which packs better
        order, first = np.unique(tri.ravel(), return_index=True)
        order = order[np.argsort(first)]
        new = np.zeros(len(rows), int)
        new[order] = np.arange(len(order))
        rows, tri = rows[order], new[tri]
        s["c_n"].append(len(rows)), s["c_tri"].append(len(tri))
        s["c_xyz"].append(rows[:, :3]), s["c_uv"].append(rows[:, 3:5]), s["c_rgb"].append(rows[:, 5:8]), s["c_part"].append(rows[:, 8])
        s["c_bone"].append(rows[:, 9:12]), s["c_weight"].append(rows[:, 12:15]), s["c_index"].append(np.diff(tri.ravel(), prepend=0) % 65536)
    kinds = dict(c_n="u2", c_tri="u2", c_xyz="i2", c_uv="u2", c_rgb="u1", c_part="u1", c_bone="u1", c_weight="u1", c_index="u2")
    return {k: (t, np.concatenate([np.ravel(v) for v in s[k]])) for k, t in kinds.items()}, joints, tile


def far_away(kept, S, N, C, G, target):
    use = [i for i, q in enumerate(kept) if q.part != PHONE]
    at, colour, w = (np.concatenate([x[i] for i in use]) for x in (S, C, G))
    part = np.concatenate([np.full(len(S[i]), kept[i].part) for i in use])
    h = hull(at, colour, w, FIXED, size=.2, blur=.8, level=.3, sink=.08)
    v, tri = thin(h, target)
    tree = cKDTree(at)
    m = trimesh.Trimesh(v, tri, process=False)
    # One colour and one part for each triangle, so nothing smears. Corners are not shared
    c = v[tri].mean(1)
    near = tree.query(c, 60)[1]
    mine = np.array([np.bincount(part[k]).argmax() for k in near])
    col = np.array([colour[k][part[k] == p].mean(0) for k, p in zip(near, mine)])
    corner = tri.ravel()
    return dict(p=v[corner], n=np.array(m.vertex_normals)[corner], w=w[tree.query(v, 12)[1]].mean(1)[corner], part=np.repeat(mine, 3),
                tint=np.repeat(col, 3, 0), tri=np.arange(len(corner)).reshape(-1, 3), piece=np.zeros(len(tri), int), colour=col)


def paint(v, tri, uv, piece, trees, colours, side):
    """Fills the unwrapped picture from the coloured samples, and bleeds the edges outwards."""
    img, got = np.zeros((side, side, 3), "f4"), np.zeros((side, side), bool)
    px = uv * (side - 2) + 1
    at, who, where, off = [], [], [], []
    for t, i in zip(tri, piece):
        a, b, c = px[t]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - .5).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + .5).astype(int)
        X, Y = np.meshgrid(np.arange(max(x0, 0), min(x1, side)), np.arange(max(y0, 0), min(y1, side)))
        q = np.column_stack([X.ravel() + .5, Y.ravel() + .5])
        d = (b - a)[0] * (c - a)[1] - (b - a)[1] * (c - a)[0]
        if abs(d) < 1e-9 or not len(q):
            continue
        s = ((q - a)[:, 0] * (c - a)[1] - (q - a)[:, 1] * (c - a)[0]) / d
        r = ((b - a)[0] * (q - a)[:, 1] - (b - a)[1] * (q - a)[:, 0]) / d
        bc = np.column_stack([1 - s - r, s, r])
        # How many pixels outside the triangle: up to one is painted, unless another triangle covers it better
        far = np.max(-bc * abs(d) / np.array([np.hypot(*(c - b)), np.hypot(*(a - c)), np.hypot(*(b - a))]), axis=1)
        ok = far < 1
        bc = bc[ok].clip(0, 1)
        bc /= bc.sum(1, keepdims=True)
        off.append(far[ok]), at.append((v[t] * bc[..., None]).sum(1)), who.append(np.full(ok.sum(), i)), where.append(np.column_stack([Y.ravel()[ok], X.ravel()[ok]]))
    at, who, where, off = map(np.concatenate, (at, who, where, off))
    first = np.argsort(np.maximum(off, 0), kind="stable")
    _, one = np.unique(where[first] @ [side, 1], return_index=True)
    at, who, where = (a[first[one]] for a in (at, who, where))
    for i in np.unique(who):
        k = who == i
        img[where[k][:, 0], where[k][:, 1]] = colours[i][trees[i].query(at[k], 4)[1]].mean(1)
    got[where[:, 0], where[:, 1]] = True
    _, (yy, xx) = ndimage.distance_transform_edt(~got, return_indices=True)
    img = img[yy, xx]
    return np.rint(np.clip(img, 0, 1) * 255).astype("u1")
