"""Paints the tiling surface textures in public/textures. Usage: python pipeline/textures.py

All of them are made here from noise, so there is nothing to license. Each is grey: the shader adds the colour.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from config import ROOT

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


def asphalt():
    """Stones in bitumen, 3 m across."""
    fine, stone = noise(1.6), noise(3.2)
    base = 128 + 15 * fine + 13 * np.clip(stone, -1, 2.5) + 5 * noise(60, 1.6)
    base[stone > 1.75] += 34    # pale chippings
    base[stone < -1.9] -= 30    # pits
    save("asphalt", base)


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
    """Concrete flags, 4.8 m across, eight to a side and laid in half bond."""
    k = N // 8
    out = 134 + 7 * noise(1.5) + 6 * noise(26, 1.5)
    yy, xx = np.mgrid[:N, :N]
    row = yy // k
    x = (xx + (row % 2) * k // 2) % N
    tone = rng.normal(0, 7, (8, 8))
    out += tone[row, x // k]
    gap = np.minimum(np.minimum(x % k, k - 1 - x % k), np.minimum(yy % k, k - 1 - yy % k))
    out -= 46 * np.exp(-((gap / 1.7) ** 2))
    for _ in range(140):
        px, py, r = *rng.uniform(0, N, 2), rng.uniform(2, 6)
        q = np.hypot((xx - px + N / 2) % N - N / 2, (yy - py + N / 2) % N - N / 2)
        out -= rng.uniform(5, 26) * np.exp(-((q / r) ** 2))
    save("paving", out)


def grass():
    """Close-cut cow grass, 4 m across."""
    img = np.zeros((N, N)) + 104 + 16 * noise(26, 1.3)
    pic = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(pic)
    for _ in range(26000):
        x, y = rng.uniform(0, N, 2)
        a, l = rng.uniform(0, 2 * np.pi), rng.uniform(6, 17)
        t = int(np.clip(rng.normal(128, 34), 40, 225))
        tiled_blade = [(x, y), (x + l * np.cos(a), y + l * np.sin(a))]
        d.line(tiled_blade, fill=t, width=2)
        if x < 20 or y < 20 or x > N - 20 or y > N - 20:
            tiled(d, tiled_blade, t, 2)
    save("grass", np.asarray(pic, float) + 5 * noise(2))


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for paint in (asphalt, wear, paving, grass):
        paint()
        print(paint.__name__, (OUT / f"{paint.__name__}.webp").stat().st_size // 1000, "KB")
