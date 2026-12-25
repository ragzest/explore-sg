"""Paints the wall textures in public/textures. Usage: python pipeline/walls.py

Made from noise like the street textures, so there is nothing to license. Each is grey, where 128 changes nothing:
src/engine/walls.ts adds the colour and reads the slopes as relief.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import textures
from textures import noise, tiled

N = textures.N = 512
rng = textures.rng


def save(name, grey):
    path = textures.OUT / f"{name}.webp"
    Image.fromarray(np.clip(grey, 0, 255).astype(np.uint8)).save(path, quality=80, method=6)
    print(name, path.stat().st_size // 1000, "KB")


def plaster():
    """Painted cement render, 3 m across: trowel marks, pits, hairline cracks and repairs."""
    img = Image.new("L", (N, N), 128)
    d = ImageDraw.Draw(img)
    for _ in range(9):
        at = np.array([rng.uniform(0, N), rng.uniform(0, N)])
        a, line = rng.uniform(0, 2 * np.pi), []
        for _ in range(int(rng.uniform(8, 26))):
            line.append(tuple(at))
            a += rng.normal(0, .5)
            at = at + 6 * np.array([np.cos(a), np.sin(a)])
        tiled(d, line, 92, 1)
    out = np.asarray(img.filter(ImageFilter.GaussianBlur(.5)), float)
    pits = noise(2.2, n=N)
    out = out + 7 * noise(1.3, n=N) + 4 * noise(9, 1.3, n=N) + 2.5 * noise(60, 1.5, n=N)
    out[pits < -2.3] -= 26
    save("plaster", out)


def brick():
    """Facing brick in stretcher bond, 2.4 m across and 32 courses high."""
    rows, cols = 32, 10
    yy, xx = np.mgrid[:N, :N]
    ch, cw = N / rows, N / cols
    row = (yy / ch).astype(int)
    x = (xx + (row % 2) * cw / 2) % N
    col = (x / cw).astype(int) % cols
    gap = np.minimum(np.minimum(x % cw, cw - x % cw), np.minimum(yy % ch, ch - yy % ch))
    out = 124 + rng.normal(0, 17, (rows, cols))[row, col] + 9 * noise(1.4, n=N) + 5 * noise(8, 1.3, n=N)
    joint = np.exp(-((gap / 1.35) ** 2))
    save("brick", out * (1 - joint) + (186 + 6 * noise(1.5, n=N)) * joint)


def granite():
    """Flamed granite and terrazzo, 1.2 m across: dark, grey and pale grains."""
    a, b, c = noise(2.6, n=N), noise(3.4, n=N), noise(1.8, n=N)
    out = 128 + 6 * noise(40, 1.4, n=N) + 5 * noise(1.2, n=N)
    out[a > .9] += 26
    out[b > 1.15] -= 38
    out[c > 1.7] -= 22
    save("granite", np.asarray(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6)), float))


if __name__ == "__main__":
    for paint in (plaster, brick, granite):
        paint()
