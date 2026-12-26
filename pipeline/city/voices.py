"""The sounds themselves, made from sine waves and noise, so nothing here is a recording. Used by sounds.py. The real ones are in recordings.py.

To listen: python pipeline/city/voices.py FOLDER writes them as MP3.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

RATE = 32000
PAD = .15        # seconds of a loop repeated at both ends, so that the player can cut it anywhere, whatever the MP3 encoder adds
ESTIMATED = ("most of the sounds themselves, which are made in code: bird calls follow published descriptions. Only the koel, the hornbill and the cicadas are recordings, "
             "the last two from Thailand. Also which birds call where and how often, "
             "traffic volume, which playgrounds and courts are in use, thunder, which crossings have sound, and when planes pass")
LOOPS = ("road", "waves", "lapping", "crickets", "hawker", "crowd", "site", "fountain", "vents", "roost", "train",
         "children", "ball", "tyres", "diesel", "motorbike", "rain")
PLACES = ("hawker", "site", "fountain", "roost", "train", "children", "ball")
TRAFFIC = ("tyres", "diesel", "motorbike", "airbrake")
WEATHER = ("rain", "thunder", "thunder1", "thunder2")


def t_(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def band(x, lo=None, hi=None, order=2):
    if lo and hi:
        return sosfilt(butter(order, [lo, hi], "bandpass", fs=RATE, output="sos"), x)
    return sosfilt(butter(order, lo or hi, "highpass" if lo else "lowpass", fs=RATE, output="sos"), x)


def loud(x, rms=None, peak=None):
    k = rms / np.sqrt((x ** 2).mean()) if rms else peak / np.abs(x).max()
    y = x * k
    return np.tanh(y * 1.1) / 1.1 if rms else y


def note(rng, seconds, path, amp=1, partials=(1,), rough=0., attack=.15, release=.35):
    """A whistle that glides through `path`, [(share of the note, Hz)]."""
    t = t_(seconds)
    u = t / seconds
    f = np.interp(u, *zip(*path))
    f = f * (1 + rough * band(rng.standard_normal(len(t)), hi=90) * 6)
    phase = 2 * np.pi * np.cumsum(f) / RATE
    env = np.minimum(1, u / attack) * np.minimum(1, (1 - u) / release)
    return amp * np.sin(env * np.pi / 2) ** 2 * sum(p * np.sin((i + 1) * phase) for i, p in enumerate(partials))


def place(seconds, parts):
    out = np.zeros(int(seconds * RATE))
    for at, x in parts:
        i = int(at * RATE)
        out[i:i + len(x)] += x[:max(0, len(out) - i)]
    return out


def outdoors(rng, x, wet=.25, tail=.7):
    """Echo from walls and leaves, which is most of what makes a bird sound as if it is outside."""
    t = t_(tail)
    echo = band(rng.standard_normal(len(t)) * np.exp(-t * 6.5 / tail), 400, 5000)
    y = fftconvolve(np.r_[x, np.zeros(len(t))], echo)[:len(x) + len(t)]
    return np.r_[x, np.zeros(len(t))] + wet * y * (np.abs(x).max() / (np.abs(y).max() + 1e-9))


# ---------------------------------------------------------------- birds and other animals. Each returns one bout
def myna(rng):
    parts, at = [], 0
    for _ in range(9):
        f = rng.uniform(1500, 3000)
        d = rng.uniform(.07, .19)
        parts.append((at, note(rng, d, [(0, f), (.5, f * rng.uniform(.75, 1.4)), (1, f * rng.uniform(.7, 1.2))], rng.uniform(.5, 1), (1, .55, .35, .2), .012)))
        at += d + rng.uniform(.02, .16)
    return place(at + .1, parts)


def bulbul(rng):
    """Quick bubbling jumble."""
    parts, at = [], 0
    for _ in range(3):
        for f in rng.permutation([1750, 2300, 1950, 2700, 2150])[:rng.integers(4, 6)]:
            parts.append((at, note(rng, .085, [(0, f * .9), (.4, f * 1.15), (1, f * .85)], 1, (1, .2, .06))))
            at += .1
        at += .16
    return place(at + .1, parts)


def oriole(rng):
    """Loud and flute-like."""
    return place(1.3, [(0, note(rng, .2, [(0, 1500), (1, 1900)], .7, (1, .22, .05))), (.22, note(rng, .22, [(0, 2100), (.6, 1700), (1, 1650)], 1, (1, .22, .05))),
                       (.47, note(rng, .42, [(0, 1450), (.4, 1980), (1, 1350)], 1, (1, .25, .06)))])


def sunbird(rng):
    parts = [(i * .19, note(rng, .07, [(0, 5200), (1, 4300)], .8)) for i in range(4)]
    return place(1.9, parts + [(.85 + i * .055, note(rng, .045, [(0, 5600 - 70 * i), (1, 4700 - 70 * i)], .55 + .03 * i)) for i in range(15)])


def tailorbird(rng):
    return place(3, [(i * .34, note(rng, .17, [(0, 3000), (.3, 4100), (.6, 3300), (1, 2600)], 1, (1, .3, .12))) for i in range(8)])


def dove(rng):
    """te-CROO-croo."""
    return place(4.4, [(k * 2.1 + a, note(rng, d, [(0, f * .93), (.4, f), (1, f * .9)], v, (1, .25, .1), .008, .2, .4))
                       for k in range(2) for a, d, f, v in ((0, .16, 560, .6), (.24, .62, 610, 1), (.95, .55, 540, .8))])


def kingfisher(rng):
    return place(1.6, [(i * .24, note(rng, .15, [(0, 2500), (.25, 3300), (1, 2200)], 1 - .1 * i, (1, .6, .4, .25), .02, .05)) for i in range(5)])


def babbler(rng):
    """The steady chonk-chonk of tit-babblers in the forest."""
    return place(4.2, [(i * .26, note(rng, .16, [(0, 1050), (.5, 1250), (1, 1000)], .5 + .5 * min(1, i / 4), (1, .3, .1), .004)) for i in range(15)])


def drongo(rng):
    return place(1.9, [(0, note(rng, .28, [(0, 1700), (.5, 3300), (1, 3100)], .9, (1, .5, .3), .006)), (.4, note(rng, .2, [(0, 2600), (1, 1500)], .8, (1, .6, .3), .01)),
                       (.75, note(rng, .5, [(0, 2050), (.3, 2900), (1, 2850)], 1, (1, .35, .3, .12), .003))])


def nightjar(rng):
    """tok, tok, tok: about two a second."""
    tok = note(rng, .11, [(0, 1250), (.3, 1000), (1, 820)], 1, (1, .5, .25), .004, .05, .7)
    return place(5.2, [(i * .47, tok * (.8 + .2 * rng.random())) for i in range(11)])


def bullfrog(rng):
    """The low, drawn-out moo of a banded bullfrog."""
    t = t_(.75)
    f = np.interp(t / .75, [0, .3, 1], [175, 205, 180])
    x = np.tanh(3 * np.sin(2 * np.pi * np.cumsum(f) / RATE)) * (1 + .5 * np.sin(2 * np.pi * 34 * t))
    x = (band(x, 200, 700) + .35 * band(x, 900, 1500)) * np.sin(np.pi * np.minimum(1, t / .75)) ** .6
    return place(4.6, [(i * 1.15, x * v) for i, v in enumerate((.8, 1, .95, .9))])


# ---------------------------------------------------------------- loops. Everything is added on a circle, so the end meets the start
class Ring:
    def __init__(self, seconds):
        self.n = int(seconds * RATE)
        self.x = np.zeros(self.n)

    def add(self, at, x):
        i = int(at * RATE) % self.n
        while len(x):
            k = min(len(x), self.n - i)
            self.x[i:i + k] += x[:k]
            x, i = x[k:], 0


def circle(rng, seconds, lo=None, hi=None, order=2):
    """Filtered noise that repeats without a seam."""
    x = rng.standard_normal(int(seconds * RATE))
    return band(np.r_[x, x], lo, hi, order)[len(x):]


def wave(seconds, turns, phase=0.):
    return np.sin(2 * np.pi * (turns * t_(seconds) / seconds + phase))


def road(rng, s=26):
    r = Ring(s)
    r.x += .5 * circle(rng, s, 45, 260) + .16 * circle(rng, s, 300, 1100)
    for _ in range(30):                              # vehicles going by, 25 to 70 m away. Nearer ones have a sound of their own
        t, v, d = t_(7) - 3.5, rng.uniform(10, 18), rng.uniform(25, 70)
        near = d / np.sqrt(d ** 2 + (v * t) ** 2)
        big = rng.random() < .2
        x = band(rng.standard_normal(len(t)), 420, 1500 if not big else 900) * near ** 2 + .5 * band(rng.standard_normal(len(t)), 1500, 5000) * near ** 4
        hz = rng.uniform(28, 42) if big else rng.uniform(45, 80)
        doppler = 1 - v * (v * t) / np.sqrt(d ** 2 + (v * t) ** 2) / 343
        motor = np.tanh(2 * np.sin(2 * np.pi * np.cumsum(hz * doppler) / RATE)) * near ** 2
        r.add(rng.uniform(0, s), (x + band(motor, 40, 700) * (.9 if big else .3)) * np.hanning(len(t)) ** .3 * (30 / d) ** .7)
    return r.x


def waves(rng, s=28):
    r = Ring(s)
    r.x += .12 * circle(rng, s, 90, 500)
    for at in np.arange(0, s, 4.0) + rng.uniform(-.7, .7, 7):
        t = t_(6.5)
        rise = np.clip(t / 2.1, 0, 1) ** 2.2 * np.exp(-np.maximum(0, t - 2.1) / 1.25)
        hiss = np.clip((t - 1.7) / .9, 0, 1) * np.exp(-np.maximum(0, t - 2.6) / 1.5)
        k = rng.uniform(.6, 1)
        r.add(at, k * (rise * band(rng.standard_normal(len(t)), 140, 900) + .55 * hiss * band(rng.standard_normal(len(t)), 1200, 6500)))
    return r.x


def bubbles(rng, s, n, lo, hi, gain=1):
    """Drops: a short ring that rises in pitch."""
    r = Ring(s)
    for _ in range(n):
        d = rng.uniform(.02, .07)
        t, f = t_(d), rng.uniform(lo, hi)
        r.add(rng.uniform(0, s), gain * rng.random() ** 2 * np.sin(2 * np.pi * (f * t + f * 2.2 * t ** 2)) * np.exp(-t * 70) * np.minimum(1, t * 900))
    return r.x


def lapping(rng, s=17):
    swell = .5 + .3 * wave(s, 7) * wave(s, 3, .2) + .2 * wave(s, 11, .4)
    return circle(rng, s, 200, 800) * swell * .5 + bubbles(rng, s, 260, 350, 1100, 1.6) * swell


def fountain(rng, s=11):
    return circle(rng, s, 500, 7000, 1) + .4 * circle(rng, s, 150, 600) + bubbles(rng, s, 1500, 700, 2600, 1.5)


def crickets(rng, s=17):
    r = Ring(s)
    for f, n, gap, every, a in ((4450, 3, .045, .72, 1), (4900, 5, .03, 1.13, .6), (3850, 2, .06, .94, .5), (5600, 9, .02, 2.1, .35)):
        count = round(s / every)
        for i in range(count):
            for k in range(n):
                r.add(i * s / count + k * gap + rng.normal(0, .004), a * note(rng, gap * .75, [(0, f), (1, f * .985)], 1, (1,), 0, .3, .5))
    trill = np.sin(2 * np.pi * 3300 * t_(s)) * (.5 + .5 * wave(s, 38 * s)) * .12
    return r.x + trill


VOWELS = np.array([(730, 1090, 2440), (530, 1840, 2480), (270, 2290, 3010), (570, 840, 2410), (300, 870, 2240), (640, 1190, 2390)])


def talk(rng, s, people, young=False):
    """Murmur of many voices with no words in it."""
    r = Ring(s)
    for _ in range(people):
        base, tract = (rng.uniform(95, 140), 1) if rng.random() < .5 else (rng.uniform(175, 250), 1.16)
        if young:
            base, tract = rng.uniform(270, 400), 1.35
        at, far = rng.uniform(0, s), rng.uniform(.35, 1)
        for _ in range(int(s * 1.1)):                # a phrase, then a rest
            for _ in range(rng.integers(3, 10)):
                d = rng.uniform(.09, .24)
                t = t_(d)
                f0 = base * rng.uniform(.85, 1.3) * np.interp(t / d, [0, 1], [1.05, .93])
                saw = 2 * (np.cumsum(f0) / RATE % 1) - 1 + .15 * rng.standard_normal(len(t))
                x = np.zeros(len(t))
                for f, bw, g in zip(rng.choice(VOWELS) * tract, (80, 110, 170), (1, .5, .22)):
                    q = np.exp(-np.pi * bw / RATE)
                    x += g * lfilter([1 - q], [1, -2 * q * np.cos(2 * np.pi * f / RATE), q * q], saw)
                r.add(at, far * x * np.hanning(len(t)) ** .7)
                at += d * rng.uniform(.8, 1.1)
            at += rng.exponential(1.1)
            if rng.random() < .3:
                break
    return band(np.r_[r.x, r.x], 160, 6000 if young else 3800)[r.n:]


def clink(rng, f, ring, a):
    t = t_(ring * 5)
    return a * sum(np.sin(2 * np.pi * f * k * t + rng.uniform(0, 6)) * np.exp(-t / ring * k ** .5) / k ** .6 for k in (1, 2.71, 5.15)) * np.minimum(1, t * 2000)


def crowd(rng, s=21):
    return loud(talk(rng, s, 34), .1) + .012 * circle(rng, s, 200, 3000)


def hawker(rng, s=23):
    r = Ring(s)
    r.x += loud(talk(rng, s, 40), .1)
    for _ in range(46):                              # plates and cutlery
        for k in range(rng.integers(1, 4)):
            r.add(rng.uniform(0, s) + k * .09, clink(rng, rng.uniform(1500, 3400), rng.uniform(.012, .05), rng.uniform(.02, .11)))
    for _ in range(4):                               # a wok: the ladle, then the sizzle
        at, t = rng.uniform(0, s), t_(3.2)
        r.add(at, .05 * band(rng.standard_normal(len(t)), 2500, 9000) * np.exp(-t / 1.1) * np.minimum(1, t * 12))
        for k in range(rng.integers(3, 7)):
            r.add(at + .3 + k * .23 + rng.normal(0, .02), clink(rng, rng.uniform(800, 1100), .05, .1))
    return r.x + .02 * circle(rng, s, 120, 900)


def site(rng, s=20):
    """A building site: an engine, steel on steel, a drill in bursts."""
    r = Ring(s)
    motor = np.tanh(3 * wave(s, 38 * s)) * (.8 + .2 * wave(s, 5))
    r.x += .07 * band(np.r_[motor, motor], 40, 500)[r.n:] + .03 * circle(rng, s, 200, 1500)
    for start, n in ((1, 7), (9.5, 5), (15, 6)):
        for k in range(n):
            r.add(start + k * .62 + rng.normal(0, .015), clink(rng, rng.uniform(560, 640), .11, .22) + place(.55, [(0, .2 * band(rng.standard_normal(3000), 100, 900) * np.exp(-np.arange(3000) / 500))]))
    for start in (6, 13.2):
        t = t_(1.8)
        r.add(start, .11 * band(np.sign(np.sin(2 * np.pi * 27 * t)) * rng.standard_normal(len(t)), 300, 2800) * np.sin(np.pi * t / 1.8) ** .3)
    return r.x


def vents(rng, s=9):
    """Air conditioning on the back of the shops."""
    return sum(a * wave(s, round(f * s), rng.random()) for f, a in ((49.7, .5), (99.3, .55), (148.6, .3), (198.9, .22), (297, .1))) + .9 * circle(rng, s, 90, 1400, 1)


def roost(rng, s=18):
    """Hundreds of mynas settling in the trees at dusk."""
    r = Ring(s)
    for _ in range(300):
        x = myna(rng)[:int(rng.uniform(.25, 1.2) * RATE)]
        r.add(rng.uniform(0, s), x * np.hanning(len(x)) ** .3 * rng.uniform(.15, 1) ** 2)
    return r.x


def train(rng, s=13):
    """Steel wheels on a viaduct: a roar, a deep rumble from the concrete, and the hum of the motors."""
    beat = .8 + .2 * wave(s, 3 * s) * wave(s, 4)
    hum = sum(a * wave(s, round(f * s), rng.random()) for f, a in ((346, .5), (692, .3), (1038, .12)))
    return (circle(rng, s, 350, 2400) * .8 + circle(rng, s, 40, 180) * 1.3) * beat + .12 * hum + .15 * circle(rng, s, 2400, 6000)


def children(rng, s=22):
    """Children at a playground: chatter, squeals, feet on the rubber floor, a swing that squeaks."""
    r = Ring(s)
    r.x += loud(talk(rng, s, 7, True), .07)
    for _ in range(9):
        f, d = rng.uniform(700, 1150), rng.uniform(.25, .7)
        r.add(rng.uniform(0, s), outdoors(rng, note(rng, d, [(0, f * .8), (.3, f * 1.25), (1, f * rng.uniform(.8, 1.1))], rng.uniform(.06, .2), (1, .6, .45, .25, .1), .006)))
    for _ in range(40):
        r.add(rng.uniform(0, s), rng.uniform(.03, .12) * band(rng.standard_normal(3200), 70, 320) * np.exp(-np.arange(3200) / 450))
    for i in range(round(s / 2.2)):                  # there and back
        for k, f in ((0, 1900), (1.1, 2250)):
            r.add(i * 2.2 + k, note(rng, .3, [(0, f), (.5, f * 1.12), (1, f)], .02, (1, .5, .3), .01))
    return r.x + .008 * circle(rng, s, 200, 3000)


def ball(rng, s=19):
    """Basketball: dribbling, shoes that squeak, the ring, players calling."""
    r = Ring(s)
    r.x += loud(talk(rng, s, 3), .025)

    def bounce(at, a):
        t = t_(.22)
        r.add(at, a * (np.sin(2 * np.pi * (95 + 60 * np.exp(-t * 60)) * t) * np.exp(-t * 22) + .5 * band(rng.standard_normal(len(t)), 500, 2500) * np.exp(-t * 130)))
    at = 0
    while at < s - 2:
        for _ in range(rng.integers(4, 10)):
            bounce(at, rng.uniform(.5, .8))
            at += rng.uniform(.38, .55)
        if rng.random() < .6:
            r.add(at + .5, clink(rng, 420, .09, .16))
        at += rng.uniform(1, 2.2)
    for _ in range(12):
        f = rng.uniform(2300, 3300)
        r.add(rng.uniform(0, s), note(rng, rng.uniform(.06, .14), [(0, f), (1, f * 1.15)], .09, (1, .4), .01))
    return r.x


def tyres(rng, s=9):
    """A car going by at an even speed, a few metres away: mostly tyres on asphalt."""
    motor = np.tanh(2 * wave(s, 62 * s)) * .25
    return circle(rng, s, 500, 1800) + .45 * circle(rng, s, 1800, 6500, 1) + .7 * circle(rng, s, 60, 300) + band(np.r_[motor, motor], 40, 500)[len(motor):]


def diesel(rng, s=9):
    """The engine of a bus or lorry: a deep, slightly uneven knock, and the fan."""
    knock = sum(a * wave(s, 13 * k * s, rng.random()) for k, a in ((1, .25), (2, 1), (3, .3), (4, .75), (6, .5), (8, .3), (10, .18))) * (.85 + .15 * wave(s, 13 * s))
    clatter = circle(rng, s, 700, 2600) * np.clip(wave(s, 78 * s), 0, 1) ** 2
    # The overtones are what small loudspeakers can play
    rough = band(np.r_[knock, knock], 140, 1200)[len(knock):] + 1.1 * band(np.tanh(3 * np.r_[knock, knock]), 140, 1500)[len(knock):]
    return .35 * knock + rough + .8 * clatter + .3 * circle(rng, s, 100, 500) + .35 * circle(rng, s, 500, 3000)


def motorbike(rng, s=7):
    """One small cylinder, as most delivery bikes here have."""
    beat = 58
    x = np.zeros(int(s * RATE))
    x[np.rint((np.arange(beat * s) + rng.normal(0, .025, beat * s)) / beat * RATE).astype(int) % len(x)] = rng.uniform(.75, 1.1, beat * s)
    t = t_(.05)
    pop = np.exp(-t * 95) * (np.sin(2 * np.pi * 150 * t) + 1.1 * np.sin(2 * np.pi * 410 * t) + .8 * np.sin(2 * np.pi * 980 * t))
    y = fftconvolve(np.r_[x, x], pop)[len(x):2 * len(x)]
    return y + .12 * circle(rng, s, 900, 5000)


def airbrake(rng):
    """Air let out by the brakes of a bus that has stopped."""
    t = t_(.75)
    return band(rng.standard_normal(len(t)), 1800, 9000) * np.minimum(1, t * 60) * np.exp(-np.maximum(0, t - .28) * 11)


def rain(rng, s=21):
    """Tropical rain on leaves, paving and puddles."""
    swell = 1 + .12 * wave(s, 2) * wave(s, 5, .3)
    return (circle(rng, s, 900, 9000, 1) + .35 * circle(rng, s, 150, 900)) * swell + bubbles(rng, s, 2600, 900, 4200, 2.4) + .35 * bubbles(rng, s, 500, 400, 1100, 2)


def thunder(rng):
    """A crack that rolls on, echoing between clouds and buildings. The player takes the crack away when it is far."""
    t = t_(9)
    x = np.zeros(len(t))
    for i, at in enumerate(np.sort(np.r_[.05, rng.uniform(.1, 5.5, 13)])):
        u = np.maximum(0, t - at)
        a = np.exp(-at / 2.6) * (1 if i == 0 else rng.uniform(.3, .9))
        x += a * (t > at) * (band(rng.standard_normal(len(t)), 28, 160) * 2.2 * np.minimum(1, u * 25) * np.exp(-u * 1.5) + band(rng.standard_normal(len(t)), 160, 2500) * np.minimum(1, u * (200 if i == 0 else 7)) * np.exp(-u * (7 if i == 0 else 4)) * .9)
    return x * np.minimum(1, (9 - t) / 2)


def jet(rng, s=24):
    """An airliner passing: the roar swells, then drops in pitch and rumbles away."""
    t = t_(s)
    m = s * .42
    env = np.where(t < m, np.exp(-((t - m) / 4.2) ** 2), np.exp(-np.abs(t - m) / 4.6))
    n = rng.standard_normal(len(t))
    fan = np.sin(2 * np.pi * np.cumsum(np.interp(t, [0, m - 2, m + 2, s], [2300, 2250, 1500, 1400]) * (1 + .002 * band(n, hi=20) * 9)) / RATE)
    x = env * (band(n, 60, 500) * 1.3 + band(n, 500, 2200) * .8 * env) + .02 * fan * env ** 3
    return x * np.minimum(1, t / 2) * np.minimum(1, (s - t) / 3)


CALLS = {f.__name__: n for f, n in ((myna, 4), (bulbul, 3), (oriole, 2), (sunbird, 2), (tailorbird, 1), (dove, 1), (kingfisher, 1), (babbler, 1), (drongo, 2), (nightjar, 1), (bullfrog, 1), (airbrake, 1), (thunder, 3))}


def render(name):
    """[(name, samples)]"""
    f, seed = globals()[name], sum(map(ord, name))
    if name in LOOPS:
        x = loud(f(np.random.default_rng(seed)), rms=.12)
        n = int(PAD * RATE)
        return [(name, np.r_[x[-n:], x, x[:n]])]
    if name == "jet":
        return [(name, loud(f(np.random.default_rng(seed)), peak=.8))]
    out = []
    for i in range(CALLS[name]):
        rng = np.random.default_rng(seed + i)
        out.append((f"{name}{i or ''}", loud(f(rng) if name in ("airbrake", "thunder") else outdoors(rng, f(rng)), peak=.7)))
    return out


def mp3(x):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2").tobytes()
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "48k", "-map_metadata", "-1", "-bitexact", "-f", "mp3", "-"],
                          input=pcm, capture_output=True, check=True).stdout


def everything():
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as pool:
        return [v for group in pool.map(render, [*LOOPS, "jet", *CALLS]) for v in group]


def files():
    """Files for publish(): sounds that lie over an area, sounds that belong to a place, vehicles, weather, and single calls."""
    out = {"loops.bin": {}, "places.bin": {}, "traffic.bin": {}, "weather.bin": {}, "calls.bin": {}}
    for name, x in everything():
        out["places.bin" if name in PLACES else "traffic.bin" if name in TRAFFIC else "weather.bin" if name in WEATHER else "loops.bin" if name in LOOPS else "calls.bin"][name] = ("u1", np.frombuffer(mp3(x), "u1"))
    return out


if __name__ == "__main__" and len(sys.argv) > 1:
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    for name, x in everything():
        (folder / f"{name}.mp3").write_bytes(mp3(x))
        print(name, f"{len(x) / RATE:.1f} s, peak {np.abs(x).max():.2f}, rms {np.sqrt((x ** 2).mean()):.3f}")
