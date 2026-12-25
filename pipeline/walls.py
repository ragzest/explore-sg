"""Makes the wall textures in public/textures. Usage: python pipeline/walls.py

Render and brick are scans of real walls from Poly Haven (CC0). Granite is made from noise. Each picture holds three
things, so that a wall costs one texture read: red and green are the slope along and up the wall, blue is how light the
wall is, where half changes nothing. src/engine/walls.ts adds the colour.
"""
import json
import urllib.request

import numpy as np
from PIL import Image, ImageFilter

import textures
from config import RAW
from textures import noise

N = 512
AGENT = {"User-Agent": "Mozilla/5.0 (map data pipeline)"}


def save(name, slope, light):
    """slope: along and up, from -1 to 1. light: 0 to 1, with .5 as the average."""
    path = textures.OUT / f"{name}.webp"
    out = np.dstack([slope * .5 + .5, light]).clip(0, 1) * 255
    Image.fromarray(out.astype(np.uint8)).save(path, quality=82, method=6)
    print(name, path.stat().st_size // 1000, "KB")


def scan(name, asset, contrast):
    """A photographed wall: its normal map, and its brightness without the slow changes that would show as a pattern."""
    folder = RAW / "polyhaven"
    folder.mkdir(parents=True, exist_ok=True)
    maps = {}
    for kind in ("Diffuse", "nor_gl"):
        path = folder / f"{asset}_{kind}.jpg"
        if not path.exists():
            def get(url):
                return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=60).read()
            path.write_bytes(get(json.loads(get(f"https://api.polyhaven.com/files/{asset}"))[kind]["1k"]["jpg"]["url"]))
        maps[kind] = Image.open(path)
    grey = np.asarray(maps["Diffuse"].convert("L"), float) / 255
    f = np.fft.fft2(grey)
    y, x = np.meshgrid(*(np.fft.fftfreq(n) * n for n in grey.shape), indexing="ij")
    slow = np.fft.ifft2(f * np.exp(-(x ** 2 + y ** 2) / 8)).real
    save(name, np.asarray(maps["nor_gl"].convert("RGB"), float)[..., :2] / 127.5 - 1, .5 + (grey / slow - 1) * contrast)


def granite():
    """Flamed granite and terrazzo, 1.2 m across: dark, grey and pale grains."""
    a, b, c = noise(2.6, n=N), noise(3.4, n=N), noise(1.8, n=N)
    out = 128 + 6 * noise(40, 1.4, n=N) + 5 * noise(1.2, n=N)
    out[a > .9] += 26
    out[b > 1.15] -= 38
    out[c > 1.7] -= 22
    out = np.asarray(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6)), float) / 255
    save("granite", np.dstack([np.roll(out, 1, 1) - np.roll(out, -1, 1), np.roll(out, -1, 0) - np.roll(out, 1, 0)]) * .6, out)


if __name__ == "__main__":
    scan("plaster", "painted_plaster_wall", .8)
    scan("brick", "factory_brick", .6)
    granite()
