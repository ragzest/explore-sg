"""Shrinks scanned bark and leaf litter for the trees and the forest floor. Usage: python pipeline/city/scans.py

The scans are CC0, from polyhaven.com. Writes src/city/trees/bark.webp, two grey squares side by side that repeat in every direction
and take their colour from the species, and src/city/cover/litter.webp in full colour.
"""
import io
import json
import urllib.request

import numpy as np
import scipy.ndimage as ndi
from common import AGENT
from PIL import Image

from config import ROOT

SRC = ROOT / "src" / "city"
TREE, PALM, LITTER = "bark_brown_02", "palm_tree_bark", "forest_leaves_03"
N = 512


def scan(name, layer):
    def get(url):
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT)) as r:
            return r.read()
    files = json.loads(get(f"https://api.polyhaven.com/files/{name}"))
    picture = Image.open(io.BytesIO(get(files[layer]["1k"]["jpg"]["url"]))).convert("RGB")
    return np.asarray(picture.resize((N, N), Image.LANCZOS), "f4") / 255


def grey(name, contrast):
    """Bark without its large patches of light and moss, which would repeat visibly up the trunk."""
    a = scan(name, "Diffuse").mean(2) * (.5 + .5 * scan(name, "AO").mean(2))
    a -= ndi.gaussian_filter(a, N / 14, mode="wrap")
    return np.clip(.66 + a / a.std() * contrast, .1, 1)


def main():
    both = np.hstack([grey(TREE, .17), grey(PALM, .10)])
    for path, a in ((SRC / "trees" / "bark.webp", both), (SRC / "cover" / "litter.webp", scan(LITTER, "Diffuse"))):
        Image.fromarray(np.rint(a * 255).astype("u1")).save(path, quality=72, method=6)
        print(path.name, path.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
