"""Real recordings used by sounds.py. The clips in recordings/ are cut from longer files on Wikimedia Commons.

They are shared under Creative Commons Attribution-ShareAlike, so every clip stays a file of its own, and recordings/LICENCE.txt goes with them.
To cut them again, save the originals as data/raw/recordings/koel.ogg, hornbill.ogg and cicadas.ogg and run: python pipeline/city/recordings.py
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import RAW  # noqa: E402
from voices import PAD, RATE, band, loud, mp3  # noqa: E402

HERE = Path(__file__).resolve().parent / "recordings"
FROM = RAW / "recordings"
PAGE = "https://commons.wikimedia.org/wiki/File:"
CHANGES = ("Changed here: cut to length, low rumble removed, volume evened, made mono"
           ", and the cicadas joined into a loop")


def source(name, file, author, date, version):
    return dict(name=name, publisher=f"{author}, Wikimedia Commons", url=PAGE + file, licence=f"CC BY-SA {version}", date=date,
                credit=f"Recorded by {author}. {CHANGES}. The clips are shared under the same licence, https://creativecommons.org/licenses/by-sa/{version}/")


SOURCES = [
    source("Asian koel, recorded in Singapore", "Asian_Koel_warbles.ogg", "Jappalang", "2008-11-01", "3.0"),
    source("Oriental pied hornbill, recorded in Khao Yai, Thailand", "Anthracoceros-albirostris-oriental-pied-hornbill-calling.ogg", "Rushenb", "2014-11-22", "4.0"),
    source("Cicadas, recorded on Ko Tao, Thailand", "Calling_of_Cicads_on_Ko_Tao,_Thailand_1.ogg", "Amada44", "2014-04-26", "3.0"),
]
# Seconds in the original, and the lowest pitch kept
CALLS = {"koel": ("koel", 71.55, 78.5, 500), "koel1": ("koel", 91.45, 97.75, 500), "hornbill": ("hornbill", 4.05, 8.1, 900), "hornbill1": ("hornbill", 15.1, 17.9, 900)}


def original(name):
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(FROM / f"{name}.ogg"), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


def call(name, start, end, low):
    x = band(original(name), low, order=4)[int(start * RATE):int(end * RATE)]
    n = int(.2 * RATE)
    ramp = np.sin(np.linspace(0, np.pi / 2, n)) ** 2
    x[:n] *= ramp
    x[-n:] *= ramp[::-1]
    return loud(x, peak=.7)


def cicadas():
    """A loop of whole seconds, as the player needs. The insects pulse about once a second, so it is cut where the pulses at both ends line up."""
    x, n, step = band(original("cicadas"), 1500, order=4), int(.5 * RATE), RATE // 100
    e = np.sqrt((x[:len(x) // step * step].reshape(-1, step) ** 2).mean(1))
    e /= np.convolve(np.pad(e, 150, "edge"), np.ones(301) / 301, "valid")

    def fit(s, seconds):
        a, b = e[s:s + 200], e[s + seconds * 100:s + seconds * 100 + 200]
        return np.corrcoef(a, b)[0, 1]
    best, s, seconds = max((fit(s, k), s, k) for k in range(12, 23) for s in range(1500, 6900 - k * 100, 5))
    print(f"cicadas: {seconds} s from {s / 100:.2f} s, pulses line up {best:.2f}")
    a, m = s * step, seconds * RATE
    y, u = x[a:a + m].copy(), np.linspace(0, np.pi / 2, n)
    y[:n] = y[:n] * np.sin(u) + x[a + m:a + m + n] * np.cos(u)     # the end runs on into the start
    # Even out the slow swell, or it is heard each time round
    y = loud(y / swell(y), rms=.12)
    p = int(PAD * RATE)
    return np.r_[y[-p:], y, y[:p]]


def swell(y):
    """Loudness over two seconds, going round the loop."""
    c = np.cumsum(np.r_[0, np.tile(y ** 2, 3)])
    i = np.arange(len(y), 2 * len(y))
    return np.sqrt((c[i + RATE] - c[i - RATE]) / (2 * RATE))


def files():
    """One file for each clip, for publish()."""
    return {f"{f.stem}.bin": {f.stem: ("u1", np.frombuffer(f.read_bytes(), "u1"))} for f in sorted(HERE.glob("*.mp3"))}


def notice():
    lines = ["These clips are cut from recordings that other people share under Creative Commons Attribution-ShareAlike.",
             f"{CHANGES}. The clips may be used under the same licence as the original, with the same credit.", ""]
    for key, s in zip(("koel, koel1", "hornbill, hornbill1", "cicadas"), SOURCES):
        lines += [f"{key}: {s['name']}. {s['publisher']}, {s['date']}", f"  {s['url']}", f"  {s['licence']}, {s['credit'].split(', ')[-1]}", ""]
    return "\n".join(lines)


if __name__ == "__main__":
    if FROM.exists():
        HERE.mkdir(exist_ok=True)
        for clip, x in [("cicadas", cicadas()), *((k, call(*v)) for k, v in CALLS.items())]:
            (HERE / f"{clip}.mp3").write_bytes(mp3(x))
            print(clip, f"{len(x) / RATE:.2f} s, peak {np.abs(x).max():.2f}")
        (HERE / "LICENCE.txt").write_text(notice())
