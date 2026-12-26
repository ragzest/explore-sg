"""Paints the tiling surface textures in public/textures. Usage: python pipeline/textures.py

Asphalt and paving are scans from Poly Haven (CC0): "Asphalt 01" and "Concrete Pavement". Red holds how light the surface
is, green and blue which way it leans. The rest is made here from noise, in grey. The shader adds the colour.
"""
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from config import RAW, ROOT

OUT = ROOT / "public" / "textures"
N = 1024
rng = np.random.default_rng(65)


def noise(scale, power=1.0, n=N):
    """Tiling noise with features about `scale` pixels wide, mean 0 and deviation 1."""
    f = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n)[None])
    shape = np.exp(-((f * scale) ** 2)) * np.maximum(f, 1 / n) ** (-power + 1)
    shape[0, 0] = 0
    out = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((n, n))) * shape, (n, n))
    return out / out.std()


def save(name, grey):
    Image.fromarray(np.clip(grey, 0, 255).astype(np.uint8)).save(OUT / f"{name}.webp", quality=82, method=6)


def tiled(draw, points, fill, width):
    """A line that carries on over the opposite edge."""
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            draw.line([(x + dx, y + dy) for x, y in points], fill=fill, width=width, joint="curve")


def wander(length, step, bend):
    at, a, out = rng.uniform(0, N, 2), rng.uniform(0, 2 * np.pi), []
    for _ in range(int(length / step)):
        out.append(tuple(at))
        a += rng.normal(0, bend)
        at = at + step * np.array([np.cos(a), np.sin(a)])
    return out


def scan(name, asset, spread, even):
    """A scanned surface, about 2 m across. `spread` is the deviation of its tone, and tones wider than `even` pixels are levelled so that the repeat does not show."""
    def get(part):
        path = RAW / f"{asset}_{part}_2k.jpg"
        if not path.exists():
            ask = urllib.request.Request(f"https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{asset}/{path.name}", headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(ask) as r:
                path.write_bytes(r.read())
        return Image.open(path)
    tone = np.asarray(get("diff").convert("L").resize((N, N), Image.LANCZOS), float)
    f = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.rfftfreq(N)[None])
    tone = np.fft.irfft2(np.fft.rfft2(tone) * (1 - np.exp(-((f * even) ** 2))), (N, N))
    lean = np.asarray(get("nor_gl").convert("RGB").resize((N, N), Image.LANCZOS))[..., :2]
    grey = np.clip(128 + tone / tone.std() * spread, 0, 255).astype(np.uint8)
    Image.fromarray(np.dstack([grey, lean])).save(OUT / f"{name}.webp", quality=86, method=6)


def asphalt():
    """Fine stones in bitumen, 2.08 m across."""
    scan("asphalt", "asphalt_01", 21, 160)


def wear():
    """Stains, cracks and patches of a used road, 24 m across. Mid grey changes nothing."""
    img = Image.new("L", (N, N), 128)
    d = ImageDraw.Draw(img)
    for _ in range(7):    # reinstated trenches and patches
        w, h = rng.uniform(30, 130), rng.uniform(30, 90)
        x, y = rng.uniform(0, N, 2)
        tone = int(128 + rng.choice([-16, -11, 9]))
        for dx in (-N, 0, N):
            for dy in (-N, 0, N):
                d.rectangle([x + dx, y + dy, x + dx + w, y + dy + h], fill=tone, outline=tone - 12, width=2)
    for _ in range(9):    # a few short cracks, one in five sealed with tar
        sealed = rng.random() < 0.2
        tiled(d, wander(rng.uniform(40, 150), 7, 0.16), 100 if sealed else 104, 2 if sealed else 1)
    soft = np.asarray(img.filter(ImageFilter.GaussianBlur(0.6)), float)
    spots = np.zeros((N, N))
    yy, xx = np.mgrid[:N, :N]
    for _ in range(60):   # oil drips and gum
        x, y, r = *rng.uniform(0, N, 2), rng.uniform(3, 15)
        q = np.hypot((xx - x + N / 2) % N - N / 2, (yy - y + N / 2) % N - N / 2)
        spots -= rng.uniform(6, 22) * np.exp(-((q / r) ** 2))
    save("wear", soft + spots + 9 * noise(70, 1.4) + 5 * noise(16, 1.2))


def paving():
    """Concrete slabs of 60 by 30 cm, 1.8 m across."""
    scan("paving", "concrete_pavement", 24, 260)


def grass():
    """Close-cut cow grass, 2 m across: broad short blades that lie over each other, those on top in the light."""
    pic = Image.new("L", (N, N), 38)
    d = ImageDraw.Draw(pic)
    count = 70000
    for i in range(count):
        x, y = rng.uniform(0, N, 2)
        a, l, w = rng.uniform(0, 2 * np.pi), rng.uniform(9, 30), rng.uniform(1.4, 3.1)
        t = 42 + 128 * (i / count) ** 1.4 + rng.normal(0, 17)
        c, q = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)]) * w
        bend = q / w * rng.normal(0, l * .16)
        mid, tip = c * l * .5 + bend, c * l
        for dx in ((0, N) if x < 35 else (0, -N) if x > N - 35 else (0,)):
            for dy in ((0, N) if y < 35 else (0, -N) if y > N - 35 else (0,)):
                o = np.array([x + dx, y + dy])
                # One half of a blade faces the light, the other half is in its shadow
                d.polygon([tuple(o - q * .6), tuple(o + mid - q), tuple(o + tip), tuple(o + mid), tuple(o)], fill=int(np.clip(t, 8, 235)))
                d.polygon([tuple(o + q * .6), tuple(o + mid + q), tuple(o + tip), tuple(o + mid), tuple(o)], fill=int(np.clip(t * .8, 8, 235)))
    img = np.asarray(pic, float) + 7 * noise(60, 1.2)
    save("grass", 118 + (img - img.mean()) / img.std() * 40)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for paint in (asphalt, wear, paving, grass):
        paint()
        print(paint.__name__, (OUT / f"{paint.__name__}.webp").stat().st_size // 1000, "KB")
