"""Paints the shops of the city into one picture: a sign, the back of the shop and the goods near the window for every trade.
Usage: python pipeline/shopart.py

The trades are everyday ones and no sign belongs to a real shop. The order is the slot number that src/engine/facades.ts picks:
0 to 31 for streets and estates, 32 to 47 for malls. OPEN in that file lists the ones without a glass front.
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from hawkerart import HAN, LATIN, SERIF, dish, fit, font, rgb

OUT = Path(__file__).resolve().parent.parent / "public" / "textures" / "shops.webp"
W, K = 2048, 2
SIGN, BACK, FRONT = 60, 168, 72         # heights of the three bands' rows, eight shops to a row, each 256 wide
H = 6 * (SIGN + BACK + FRONT)
R = random.Random(1965)
RED, GREEN, BLUE, YELLOW, WHITE, BLACK, ORANGE, TEAL, MAROON, CREAM = "#b5211d", "#17683c", "#1d4a96", "#f0c12c", "#f5f3ec", "#1d1c1a", "#d9691c", "#127278", "#6f1d22", "#f1e4c4"
BRIGHT = ("#c62820", "#1f7a3c", "#e8861e", "#2a56a8", "#f2c62c", "#e9e6da", "#7a3a90", "#37a0b8", "#e27a9a")
WOOD, STEEL, PLASTER = "#8a5f3c", "#aab1b4", "#e9e4d8"
SKIN, SHIRTS = ("#c99a78", "#a8744f", "#7d5238", "#dbb08e"), ("#2f4f78", "#b33a30", "#e4dfd2", "#3d6b4a", "#4a4a50", "#c98a3c", "#7a4a80")
HAIR = ("#1f1a18", "#2a201c", "#17181c", "#5c5650")
pick = R.choice
u = R.uniform


def pack(d, kind, x, base, b, t, c):
    """One article on a shelf or in the window, b wide and t high, with its label."""
    dark = sum(rgb(c)) < 380
    ink, light, shade, paper = rgb(c, 1.7 if dark else .5), rgb(c, 1.3), rgb(c, .72), pick(("#f5f0e2", "#f7f4ec", "#f0c12c"))
    y, e = lambda k: base - t * k, x + b
    at = lambda k: x + b * k
    if kind in ("bottle", "flask"):         # shoulders, neck and cap
        n = .3 if kind == "bottle" else .2
        d.polygon([(x, base), (x, y(.62)), (at(.5 - n / 2), y(.78)), (at(.5 + n / 2), y(.78)), (e, y(.62)), (e, base)], fill=c)
        d.rectangle((at(.5 - n / 2), y(.95), at(.5 + n / 2), y(.76)), fill=c)
        d.rectangle((at(.44 - n / 2), y(1), at(.56 + n / 2), y(.9)), fill=ink)
        d.rectangle((x, y(.5), e, y(.18)), fill=paper)
        d.rectangle((at(.2), y(.42), at(.8), y(.33)), fill=shade)
        d.rectangle((at(.08), y(.6), at(.2), base), fill=light)
    elif kind in ("tin", "jar"):            # a round body with a lid
        d.rounded_rectangle((x, y(.92), e, base), b * .1, fill=c)
        d.rectangle((at(.8), y(.88), e, base - 1), fill=shade)
        d.rectangle((at(.1), y(.88), at(.24), base - 1), fill=light)
        d.rectangle((x, y(.66), e, y(.24)), fill=paper if kind == "jar" else ink)
        d.ellipse((at(.32), y(.6), at(.68), y(.3)), fill=c if kind == "tin" else shade)
        d.rectangle((at(.02), y(1), at(.98), y(.87)), fill="#c9ccca" if kind == "tin" else pick(("#b3342a", "#d8b25a", "#f1efe8")))
    elif kind == "bag":                     # a filled packet with crimped ends and a picture
        d.polygon([(at(.06), y(1)), (at(.94), y(1)), (at(.9), y(.9)), (e, y(.5)), (at(.92), base), (at(.08), base), (x, y(.5)), (at(.1), y(.9))], fill=c)
        d.polygon([(at(.7), y(.9)), (at(.9), y(.9)), (e, y(.5)), (at(.92), base), (at(.76), base)], fill=shade)
        d.rectangle((at(.06), y(1), at(.94), y(.93)), fill=light)
        d.rounded_rectangle((at(.16), y(.84), at(.84), y(.62)), b * .08, fill=paper)
        d.ellipse((at(.24), y(.5), at(.76), y(.14)), fill=pick(("#e8a838", "#c8641e", "#e6c878", "#8a4a26", "#f1e2bd")))
    elif kind == "tub":                     # round cream pots
        d.rounded_rectangle((x, y(.5), e, base), b * .15, fill=c)
        d.rectangle((at(.03), y(.66), at(.97), y(.44)), fill=ink)
        d.rectangle((at(.1), y(.62), at(.22), base), fill=light)
    elif kind == "book":                    # the back of a book: title and publisher's mark
        d.rectangle((x, y(1), e, base), fill=c)
        d.rectangle((x, y(1), at(.2), base), fill=light)
        d.rectangle((at(.3), y(.86), at(.75), y(.42)), fill=ink)
        d.rectangle((at(.3), y(.14), at(.75), y(.08)), fill=paper)
    elif kind == "cover":                   # a book, a magazine or a case seen from the front
        d.rectangle((x, y(1), e, base), fill=c)
        d.rectangle((at(.1), y(.94), at(.9), y(.8)), fill=paper)
        d.rectangle((at(.1), y(.72), at(.9), y(.22)), fill=pick(BRIGHT))
        d.ellipse((at(.28), y(.64), at(.72), y(.34)), fill=pick(SKIN + ("#e8c078", "#dfe5e8")))
        d.rectangle((at(.1), y(.14), at(.6), y(.08)), fill=ink)
    elif kind == "window":                  # a toy behind the clear front of its box
        d.rectangle((x, y(1), e, base), fill=c)
        d.rectangle((at(.12), y(.72), at(.88), y(.1)), fill="#dfeaf0")
        q = pick(BRIGHT)
        d.ellipse((at(.34), y(.68), at(.66), y(.44)), fill=q)
        d.rounded_rectangle((at(.26), y(.46), at(.74), y(.12)), b * .1, fill=rgb(q, .8))
        d.rectangle((at(.15), y(.94), at(.85), y(.8)), fill=paper)
    elif kind == "loaf":
        d.rounded_rectangle((x, y(.6), e, base), b * .2, fill=c)
        for k in (.12, .38, .64):
            d.ellipse((at(k), y(.78), at(k + .28), y(.36)), fill=light)
    elif kind == "appliance":               # rice cookers, kettles and fans in plain boxes with a picture
        d.rectangle((x, y(1), e, base), fill="#c9a878" if R.random() < .3 else c)
        d.rectangle((at(.12), y(.84), at(.88), y(.24)), fill="#f3f2ee")
        d.rounded_rectangle((at(.28), y(.7), at(.72), y(.3)), b * .12, fill=pick(("#3a3f44", "#b9c0c2", "#c62820", "#7f9aa8")))
        d.rectangle((at(.4), y(.78), at(.6), y(.68)), fill="#2b2e30")
        d.rectangle((at(.12), y(.16), at(.6), y(.08)), fill=ink)
    else:                                   # a printed carton
        d.rectangle((x, y(1), e, base), fill=c)
        d.rectangle((at(.86), y(1), e, base), fill=shade)
        d.rectangle((x, y(1), e, y(.95)), fill=light)
        d.rectangle((at(.1), y(.86), at(.78), y(.66)), fill=paper)
        d.rectangle((at(.18), y(.8), at(.66), y(.73)), fill=shade)
        d.ellipse((at(.16), y(.56), at(.72), y(.16)), fill=ink)


def shelf(d, x0, y0, x1, y1, rows, tones, size=.028, back="#5c5046", fill=.95, kinds=("box", "tin", "bottle", "bag", "jar")):
    """Rows of goods in repeating runs, as a shopkeeper lines them up: one kind of article to a stretch of shelf, a few brands of it side by side."""
    w, h = d.w, (y1 - y0) / rows
    wide = {"bottle": .62, "flask": .7, "tin": .85, "book": .5, "bag": 1.25, "loaf": 1.6, "window": 1.4, "cover": 1.2, "appliance": 1.5}
    tall = {"tin": (.36, .5), "jar": (.4, .55), "tub": (.3, .42), "bottle": (.68, .86), "book": (.62, .88), "loaf": (.42, .52)}
    d.rectangle((x0, y0, x1, y1), fill=back)
    for r in range(rows):
        base, x = y0 + h * (r + 1) - h * .08, x0 + 3
        d.rectangle((x0, y0 + h * r, x1, y0 + h * (r + .22)), fill=back if isinstance(back, tuple) else rgb(back, .62))      # the shade of the board above
        while x < x1 - 4:
            kind, end = pick(kinds), x + w * u(.12, .24)
            low, high = tall.get(kind, (.55, .84))
            grow = h * u(low, high)
            while x < min(end, x1 - 4):
                c, b, t = pick(tones), w * size * wide.get(kind, 1.) * u(.85, 1.2), grow * u(.9, 1.08)
                for _ in range(1 if kind == "book" else R.randrange(2, 5)):
                    if x + b > x1 - 2:         # the row is full
                        x = x1
                        break
                    if R.random() < fill:
                        n = 2 if kind in ("tin", "tub") and t * 2 < h * .84 and R.random() < .8 else 1
                        for k in range(n):
                            pack(d, kind, x, base - k * t, b * .93, t, c)
                    x += b
                    if x > end:
                        break
                if kind != "book":
                    x += b * .06
            x += w * .006
        d.rectangle((x0, base, x1, base + h * .08), fill="#d9d4c8")
        for k in range(int((x1 - x0) / (w * .05))):       # price tickets
            if R.random() < .75:
                a = x0 + w * (.012 + k * .05)
                d.rectangle((a, base + h * .005, a + w * .022, base + h * .075), fill=pick(("#ffffff", "#ffffff", "#f7d23a", "#e2483a")))
        d.line((x0, base + h * .09, x1, base + h * .09), fill="#2e2822", width=3)


def person(d, x, floor, tall=1.66, shirt=None):
    """Someone who serves, seen in soft light at the back. Heights in metres of a wall 3.2 m high."""
    m, s, c, hair = d.h / 3.2, pick(SKIN), shirt or pick(SHIRTS), pick(HAIR)
    y = lambda z: floor - z * m
    for a in (-.08, .08):
        d.rounded_rectangle((x + (a - .07) * m, y(.88), x + (a + .07) * m, y(0)), 6, fill="#2c3038")
    for a in (-1, 1):                       # arms, a little bent
        d.line([(x + a * .19 * m, y(tall - .32)), (x + a * .25 * m, y(tall - .56)), (x + a * .17 * m, y(tall - .72))], fill=rgb(s, .88), width=int(.075 * m), joint="curve")
        d.line([(x + a * .18 * m, y(tall - .3)), (x + a * .235 * m, y(tall - .47))], fill=rgb(c, .8), width=int(.11 * m))
    bust(d, x, y, tall, m, s, c, hair)


def bust(d, x, y, tall, m, s, c, hair, waist=.82):
    """Shirt, neck and head. A head is an eighth of the height."""
    d.polygon([(x - .2 * m, y(tall - .29)), (x - .07 * m, y(tall - .245)), (x + .07 * m, y(tall - .245)), (x + .2 * m, y(tall - .29)), (x + .165 * m, y(waist)), (x - .165 * m, y(waist))], fill=rgb(c, .95))
    d.polygon([(x + .06 * m, y(tall - .25)), (x + .2 * m, y(tall - .29)), (x + .165 * m, y(waist)), (x + .08 * m, y(waist))], fill=rgb(c, .8))
    d.polygon([(x - .045 * m, y(tall - .19)), (x + .045 * m, y(tall - .19)), (x + .05 * m, y(tall - .27)), (x, y(tall - .31)), (x - .05 * m, y(tall - .27))], fill=rgb(s, .78))
    d.ellipse((x - .083 * m, y(tall - .005), x + .083 * m, y(tall - .225)), fill=s)
    d.pieslice((x - .092 * m, y(tall + .012), x + .092 * m, y(tall - .17)), 172, 368, fill=hair)
    d.rectangle((x - .092 * m, y(tall - .07), x - .068 * m, y(tall - .13)), fill=hair)
    d.rectangle((x + .068 * m, y(tall - .07), x + .092 * m, y(tall - .13)), fill=hair)
    for a in (-.034, .034):                 # eyes, and a shade for the mouth
        d.ellipse((x + (a - .011) * m, y(tall - .1), x + (a + .011) * m, y(tall - .122)), fill="#2a1c16")
    d.line((x - .024 * m, y(tall - .175), x + .024 * m, y(tall - .175)), fill=rgb(s, .6), width=max(2, int(.012 * m)))


def counter(d, x0, x1, tone=WOOD, z=1.):
    h, y = d.h, d.h * (1 - z / 3.2)
    d.rectangle((x0, y, x1, h), fill=tone)
    for k in range(int((x1 - x0) / 60)):
        d.line((x0 + k * 60, y, x0 + k * 60, h), fill=rgb(tone, .75), width=3)
    d.rectangle((x0 - 5, y - 8, x1 + 5, y + 4), fill=rgb(tone, 1.45))
    d.rectangle((x1 - 70, y - 40, x1 - 30, y - 8), fill="#2b2e30")
    d.rectangle((x1 - 66, y - 37, x1 - 34, y - 16), fill="#7fa8bb")


def lamps(d):
    for k in range(3):
        d.rectangle((d.w * (.08 + k * .32), d.h * .015, d.w * (.3 + k * .32), d.h * .035), fill="#fffbe8")


# ---- the backs of the shops. d has the size as d.w and d.h; the floor is the lower edge
def goods(tones, rows=5, size=.03, desk=WOOD, wall=PLASTER, clerk=True, kinds=("box", "tin", "bottle", "bag", "jar")):
    def paint(im, d):
        shelf(d, d.w * .02, d.h * .1, d.w * .98, d.h * .98, rows, tones, size, kinds=kinds)
        for k in (.33, .66):
            d.rectangle((d.w * k - 5, d.h * .08, d.w * k + 5, d.h), fill="#cfc9bc")
        if clerk:
            person(d, d.w * .74, d.h * 1.0)
        counter(d, d.w * .56, d.w * .95, desk)
    return paint


def kopitiam(tone="#dfe6df"):
    """Three stalls along the back wall. The tables before them are in facades.ts."""
    def paint(im, d):
        for x in range(0, d.w, 22):
            for y in range(int(d.h * .1), d.h, 22):
                d.rectangle((x + 1, y + 1, x + 21, y + 21), fill=rgb(tone, u(.93, 1.03)))
        for k in range(3):
            x0, c = d.w * (.01 + k * .33), pick((RED, GREEN, BLUE, ORANGE, YELLOW, TEAL, MAROON))
            x1 = x0 + d.w * .32
            d.rectangle((x0, d.h * .1, x1, d.h * .27), fill=c)
            for j in range(3):
                dish(im, x0 + d.w * (.055 + j * .105), d.h * .185, d.h * .062, " ".join(R.sample(("#e2c188", "#8a4a26", "#6fa04a", "#c5512a", "#f3ecd9", "#d99a35"), 4)), j)
            d.rectangle((x0, d.h * .28, x1, d.h * .66), fill="#8d9590")
            for q in range(9):              # white tiles behind the stove, and photos of the dishes with their prices
                for g in range(6):
                    d.rectangle((x0 + q * d.w * .0356 + 1, d.h * (.4 + g * .042), x0 + (q + 1) * d.w * .0356 - 1, d.h * (.442 + g * .042) - 2), fill=rgb("#d9dcd4", u(.9, 1.05)))
            for q in range(5):
                a = x0 + d.w * (.008 + q * .062)
                d.rectangle((a, d.h * .285, a + d.w * .056, d.h * .385), fill=pick(("#f7f2e2", "#f2d36a", "#f7f2e2")))
                d.ellipse((a + 6, d.h * .295, a + d.w * .056 - 6, d.h * .35), fill=rgb(pick(("#8a4a26", "#c5512a", "#d99a35", "#6fa04a")), u(.9, 1.1)))
                d.line((a + 10, d.h * .37, a + d.w * .04, d.h * .37), fill="#a02418", width=6)
            for q in range(4):              # what hangs over the counter: roast meat, ladles
                a = x0 + d.w * (.19 + q * .03)
                d.line((a, d.h * .39, a, d.h * .43), fill="#3a3d3e", width=3)
                d.ellipse((a - 11, d.h * .42, a + 11, d.h * .5), fill=pick(("#8a3a1c", "#a8501e", "#8f989b")))
            for j in range(4):
                a = x0 + d.w * (.02 + j * .075)
                d.rectangle((a, d.h * .5, a + d.w * .055, d.h * .64), fill=rgb(pick(("#8f989b", "#6a6f70", "#b9c0c2")), u(.8, 1.1)))
            person(d, x0 + d.w * u(.1, .22), d.h * 1.02, shirt=pick(("#e8e6de", "#b33a30", "#2f4f78")))
            d.rectangle((x0, d.h * .64, x1, d.h), fill=pick(("#a9b0b2", "#b5493a", "#4a8a78", "#d8cfb6")))
            d.rectangle((x0, d.h * .62, x1, d.h * .655), fill="#d6dbdc")
    return paint


def salon(im, d):
    d.rectangle((0, 0, d.w, d.h), fill="#e8dcd4")
    for k in range(3):
        x = d.w * (.05 + k * .32)
        d.rounded_rectangle((x, d.h * .2, x + d.w * .24, d.h * .68), 10, fill="#f7efdc")
        d.rounded_rectangle((x + 8, d.h * .22, x + d.w * .24 - 8, d.h * .66), 8, fill="#9fb4bb")
        d.polygon([(x + 14, d.h * .6), (x + d.w * .12, d.h * .23), (x + d.w * .17, d.h * .23), (x + 40, d.h * .65)], fill="#c3d2d6")
        d.rectangle((x - 4, d.h * .7, x + d.w * .25, d.h * .73), fill=WOOD)
        for j in range(7):
            d.rectangle((x + j * d.w * .034, d.h * u(.6, .65), x + j * d.w * .034 + 9, d.h * .7), fill=pick(BRIGHT))
        d.rounded_rectangle((x + d.w * .05, d.h * .62, x + d.w * .19, d.h * .86), 14, fill="#26262a")
        d.rectangle((x + d.w * .11, d.h * .85, x + d.w * .13, d.h * .98), fill="#8f989b")
    person(d, d.w * .3, d.h * 1.02, shirt="#26262a")
    person(d, d.w * .93, d.h * 1.02, shirt="#26262a")


def clinic(tone="#dce9ea", accent="#2a7f8c", cross=True):
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill=tone)
        d.rectangle((0, d.h * .3, d.w * .62, d.h * .34), fill=accent)
        shelf(d, d.w * .1, d.h * .37, d.w * .56, d.h * .62, 2, ("#f3f3ee", "#cfe0e4", "#e8d9b0", "#d9e6d0"), .02, "#b9c9cc", kinds=("box", "bottle", "jar"))
        if cross:
            x, y, s = d.w * .31, d.h * .19, d.h * .045
            d.rectangle((x - s * 2, y - s * .7, x + s * 2, y + s * .7), fill="#c8322b")
            d.rectangle((x - s * .7, y - s * 2, x + s * .7, y + s * 2), fill="#c8322b")
        person(d, d.w * .24, d.h * 1.02, shirt="#e9edec")
        person(d, d.w * .42, d.h * 1.02, shirt="#5f9fae")
        counter(d, d.w * .08, d.w * .58, "#e7e3d6", 1.1)
        d.rectangle((d.w * .68, d.h * .28, d.w * .84, d.h), fill="#c4a682")
        d.rectangle((d.w * .81, d.h * .62, d.w * .825, d.h * .67), fill="#6b6f70")
        for k in range(3):
            x = d.w * (.86 + k * .05)
            d.rounded_rectangle((x, d.h * .66, x + d.w * .042, d.h * .84), 6, fill=accent)
            d.rectangle((x + 4, d.h * .84, x + 8, d.h), fill="#777")
    return paint


def clothes(tones, folded=True, wall="#efe9de"):
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill=wall)
        for r, y0 in enumerate((.14, .55)):
            d.rectangle((0, d.h * (y0 - .02), d.w, d.h * y0), fill="#6a6660")
            x = d.w * .02
            while x < d.w * .96:
                c, n = pick(tones), R.randrange(4, 10)
                long = u(.2, .36)
                for _ in range(n):
                    b = d.w * u(.013, .02)
                    d.polygon([(x + b * .3, d.h * y0), (x + b * .8, d.h * y0), (x + b * 1.05, d.h * (y0 + .05)), (x + b, d.h * (y0 + long)), (x, d.h * (y0 + long)), (x, d.h * (y0 + .05))], fill=rgb(c, u(.7, 1.12)))
                    x += b
                x += d.w * .012
        person(d, d.w * .8, d.h * 1.02)
        if folded:
            d.rectangle((d.w * .3, d.h * .74, d.w * .62, d.h * .78), fill=WOOD)
            for k in range(7):
                for j in range(4):
                    d.rounded_rectangle((d.w * (.31 + k * .044), d.h * (.735 - j * .022), d.w * (.348 + k * .044), d.h * (.754 - j * .022)), 4, fill=rgb(tones[(k + j // 2) % len(tones)], u(.9, 1.1)))
            d.rectangle((d.w * .33, d.h * .78, d.w * .35, d.h), fill=rgb(WOOD, .7))
            d.rectangle((d.w * .57, d.h * .78, d.w * .59, d.h), fill=rgb(WOOD, .7))
    return paint


def crates(tones, sign=True):
    """Fruit, vegetables or flowers in slanting boxes."""
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill="#4f5a48")
        shelf(d, 0, d.h * .06, d.w, d.h * .36, 2, BRIGHT, .03)
        for r in range(3):
            for k in range(5):
                x0, y0, c = d.w * (.005 + k * .2), d.h * (.38 + r * .205), tones[(k * 3 + r * 2) % len(tones)]
                d.rectangle((x0, y0, x0 + d.w * .19, y0 + d.h * .2), fill=rgb(WOOD, .7))
                for _ in range(130):
                    x, y, s = x0 + d.w * u(.01, .18), y0 + d.h * u(.02, .15), d.w * .0115
                    d.ellipse((x - s, y - s, x + s, y + s), fill=rgb(c, u(.75, 1.1)))
                    d.ellipse((x - s * .5, y - s * .7, x, y - s * .2), fill=rgb(c, 1.35))
                d.rectangle((x0, y0 + d.h * .16, x0 + d.w * .19, y0 + d.h * .2), fill=pick(("#c8a878", "#2f6fa8", "#3f8f56")))
                d.rectangle((x0 + d.w * .06, y0 + d.h * .125, x0 + d.w * .12, y0 + d.h * .175), fill="#f7f2dc")
        person(d, d.w * .62, d.h * .8)
    return paint


def drawers(im, d):
    """A Chinese medical hall: a wall of small wooden drawers below jars."""
    shelf(d, 0, d.h * .06, d.w, d.h * .42, 3, ("#c9a25a", "#8a5a30", "#e6d6b0", "#a83a2a", "#dfe6e0"), .034, "#4a2d1c", kinds=("jar",))
    for r in range(8):
        for k in range(16):
            x, y = d.w * k / 16, d.h * (.43 + r * .072)
            d.rectangle((x, y, x + d.w / 16 - 3, y + d.h * .068), fill=rgb("#7a4626", u(.85, 1.1)))
            d.ellipse((x + d.w / 32 - 4, y + d.h * .03, x + d.w / 32 + 4, y + d.h * .045), fill="#d8b25a")
    person(d, d.w * .4, d.h * 1.0, shirt="#e8e6de")
    counter(d, d.w * .12, d.w * .9, "#6b3a20")


def pegs(tones, big=False):
    """Tools, phones or bags hanging on a board."""
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill="#d6d2c6")
        for r in range(5 if big else 7):
            for k in range(12 if big else 20):
                n = 12 if big else 20
                x, y, c = d.w * (k + .5) / n, d.h * (.09 + r * (.17 if big else .115)), tones[(k // 2 + r * 3) % len(tones)]
                s, t = d.w / n * .36, d.h * (.065 if big else .042)
                d.line((x, y - 4, x, y + 6), fill="#666", width=3)
                d.rounded_rectangle((x - s, y + 4, x + s, y + t * 2), 6, fill=rgb(c, u(.85, 1.1)))
                d.rectangle((x - s * .6, y + t * .6, x + s * .6, y + t * 1.2), fill=rgb(c, .5 if sum(rgb(c)) > 380 else 1.7))
        person(d, d.w * .3, d.h * 1.0)
        counter(d, d.w * .08, d.w * .62, "#a9b4b8")
    return paint


def drums(tone="#dfe5e8", eye="#2b3a44"):
    """Washing machines."""
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill="#cfdde2")
        for r in range(2):
            for k in range(6):
                x, y, s = d.w * (.01 + k * .165), d.h * (.2 + r * .4), d.w * .155
                d.rounded_rectangle((x, y, x + s, y + d.h * .385), 8, fill=tone, outline="#8f9a9f", width=3)
                d.rectangle((x + 8, y + 8, x + s - 8, y + d.h * .06), fill="#7e8c92")
                m, q, e = x + s / 2, y + d.h * .22, s * .33
                d.ellipse((m - e, q - e, m + e, q + e), fill="#aeb8bc")
                d.ellipse((m - e * .82, q - e * .82, m + e * .82, q + e * .82), fill=eye)
                d.pieslice((m - e * .7, q - e * .7, m + e * .7, q + e * .7), 10, 170, fill=rgb(pick(BRIGHT), .7))
                d.arc((m - e * .6, q - e * .6, m + e * .6, q + e * .6), 200, 260, fill="#d9e6ea", width=6)
        person(d, d.w * .55, d.h * 1.03)
    return paint


def tanks(im, d):
    d.rectangle((0, 0, d.w, d.h), fill="#33424a")
    for r in range(3):
        for k in range(4):
            x0, y0, x1, y1 = d.w * (.01 + k * .25), d.h * (.1 + r * .29), d.w * (.245 + k * .25), d.h * (.35 + r * .29)
            d.rectangle((x0, y0, x1, y1), fill=rgb("#3f9fb0", u(.8, 1.1)))
            d.rectangle((x0, y1 - 14, x1, y1), fill="#b8a27a")
            for _ in range(5):
                a = u(x0 + 10, x1 - 10)
                d.line((a, y1 - 10, a + u(-12, 12), y1 - u(25, 60)), fill="#3d8a48", width=6)
            for _ in range(8):
                a, b, c = u(x0 + 14, x1 - 24), u(y0 + 14, y1 - 26), pick(("#f08a2a", "#f3d24a", "#e8e4da", "#d8452c"))
                d.ellipse((a, b, a + 16, b + 8), fill=c)
                d.polygon([(a, b + 4), (a - 7, b), (a - 7, b + 8)], fill=c)
            d.rectangle((x0, y0 - 6, x1, y0 + 2), fill="#22282b")
    person(d, d.w * .72, d.h * 1.02)


def bikes(im, d):
    d.rectangle((0, 0, d.w, d.h), fill="#dcd8cc")
    for r in range(2):
        for k in range(4):
            x, y, e, c = d.w * (.1 + k * .25), d.h * (.32 + r * .47), d.h * .095, pick(BRIGHT[:5])
            for a in (0, d.w * .11):
                d.ellipse((x + a - e, y - e, x + a + e, y + e), outline="#26282a", width=9)
                for q in range(8):
                    d.line((x + a, y, x + a + e * math.cos(q * .785), y + e * math.sin(q * .785)), fill="#8f9698", width=1)
            a = d.w * .11
            d.line([(x, y), (x + a * .3, y - e * 1.4), (x + a * .85, y - e * 1.4), (x + a * .42, y), (x, y), ], fill=c, width=8)
            d.line([(x + a * .42, y), (x + a * .25, y - e * 1.7)], fill=c, width=8)
            d.line([(x + a, y), (x + a * .8, y - e * 1.8)], fill=c, width=8)
    person(d, d.w * .88, d.h * 1.03)


def screens(im, d):
    d.rectangle((0, 0, d.w, d.h), fill="#2c3036")
    for r in range(3):
        for k in range(4):
            x0, y0, a, b = d.w * (.015 + k * .247), d.h * (.09 + r * .3), pick(BRIGHT), pick(BRIGHT)
            for q in range(60):
                d.line((x0 + 4, y0 + q * 2, x0 + d.w * .228, y0 + q * 2), fill=tuple(int(m + (n - m) * q / 60) for m, n in zip(rgb(a), rgb(b, .7))), width=2)
            d.rectangle((x0, y0, x0 + d.w * .23, y0 + 122), outline="#0e1012", width=6)
            d.ellipse((x0 + d.w * .06, y0 + 34, x0 + d.w * .15, y0 + 92), fill=rgb(b, 1.3))
    person(d, d.w * .5, d.h * 1.03)


def cases(tone, gem):
    """Jewellery, watches, glasses: lit cases on a dark wall."""
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill=tone)
        for k in range(4):
            x0, x1 = d.w * (.03 + k * .245), d.w * (.235 + k * .245)
            d.rectangle((x0, d.h * .14, x1, d.h * .6), fill="#fbf0d4")
            for r in range(4):
                y = d.h * (.24 + r * .11)
                d.rectangle((x0, y, x1, y + 4), fill="#c9b98f")
                for q in range(7):
                    a = x0 + (x1 - x0) * (q + .5) / 7
                    d.ellipse((a - 8, y - 22, a + 8, y - 5), outline=pick(gem), width=5)
        for x in (.28, .7):
            person(d, d.w * x, d.h * 1.02, shirt="#26262a")
        d.rectangle((d.w * .05, d.h * .68, d.w * .95, d.h * .76), fill="#e9f0ee")
        for q in range(34):
            a = d.w * (.06 + q * .026)
            d.ellipse((a, d.h * .7, a + 11, d.h * .7 + 11), fill=pick(gem))
        d.rectangle((d.w * .05, d.h * .76, d.w * .95, d.h), fill=rgb(tone, 1.5))
    return paint


def desks(im, d):
    """A tuition centre."""
    d.rectangle((0, 0, d.w, d.h), fill="#e6ecd8")
    d.rectangle((d.w * .1, d.h * .18, d.w * .62, d.h * .5), fill="#f8faf8", outline="#8f9698", width=6)
    for k in range(5):
        d.line((d.w * .14, d.h * (.24 + k * .05), d.w * u(.3, .56), d.h * (.24 + k * .05)), fill=pick(("#2a56a8", "#c62820", "#333")), width=4)
    for k in range(9):
        d.rectangle((d.w * (.66 + k % 3 * .11), d.h * (.16 + k // 3 * .14), d.w * (.75 + k % 3 * .11), d.h * (.28 + k // 3 * .14)), fill=pick(BRIGHT))
    person(d, d.w * .55, d.h * .98)
    for k in range(5):
        x = d.w * (.1 + k * .19)
        person(d, x, d.h * 1.2, 1.4)
        d.rectangle((x - 60, d.h * .86, x + 60, d.h * .89), fill="#c9a070")


def rolls(im, d):
    """Bolts of cloth."""
    d.rectangle((0, 0, d.w, d.h), fill="#5a4636")
    for r in range(5):
        x = 4
        while x < d.w - 10:
            b, c = u(16, 30), pick(("#c22a5a", "#e0a030", "#2a7f8c", "#6a3a90", "#d8d0bc", "#b8321f", "#2f6a40", "#e27a9a", "#2a4a90"))
            y0 = d.h * (.07 + r * .185)
            d.rounded_rectangle((x, y0, x + b, y0 + d.h * .165), 7, fill=c)
            d.line((x + b * .3, y0 + 6, x + b * .3, y0 + d.h * .155), fill=rgb(c, 1.3), width=4)
            for q in range(4):
                d.ellipse((x + b * .5, y0 + 12 + q * 18, x + b * .5 + 7, y0 + 19 + q * 18), fill=rgb(c, 1.6))
            x += b + 1
        d.rectangle((0, d.h * (.235 + r * .185), d.w, d.h * (.25 + r * .185)), fill="#b08a5c")
    person(d, d.w * .5, d.h * 1.0)
    counter(d, d.w * .25, d.w * .8)


def room(im, d):
    """Sofas and lamps."""
    d.rectangle((0, 0, d.w, d.h), fill="#d8cbb4")
    for k in range(3):
        x, c = d.w * (.18 + k * .32), pick(("#7a8a80", "#a85a40", "#4a5a70", "#c0a070"))
        d.rectangle((x - 70, d.h * .22, x + 70, d.h * .45), fill="#f1ebdd", outline=WOOD, width=7)
        d.ellipse((x - 34, d.h * .27, x + 34, d.h * .4), fill=pick(BRIGHT))
        d.rounded_rectangle((x - 110, d.h * .62, x + 110, d.h * .86), 18, fill=c)
        d.rounded_rectangle((x - 122, d.h * .72, x + 122, d.h * .94), 18, fill=rgb(c, 1.15))
        d.line((x, d.h * .75, x, d.h * .9), fill=rgb(c, .7), width=4)
        d.line((x + 150, d.h * .5, x + 150, d.h), fill="#3a3a3a", width=6)
        d.polygon([(x + 128, d.h * .52), (x + 172, d.h * .52), (x + 164, d.h * .42), (x + 136, d.h * .42)], fill="#fff0c0")
    person(d, d.w * .5, d.h * 1.0)


def cafe(tone="#6a5240"):
    def paint(im, d):
        d.rectangle((0, 0, d.w, d.h), fill=tone)
        for k in range(3):
            d.rectangle((d.w * (.2 + k * .21), d.h * .1, d.w * (.39 + k * .21), d.h * .32), fill="#1d1f1e")
            for q in range(5):
                d.line((d.w * (.22 + k * .21), d.h * (.14 + q * .035), d.w * (.22 + k * .21) + u(40, 90), d.h * (.14 + q * .035)), fill="#e8e2d0", width=3)
        shelf(d, d.w * .2, d.h * .37, d.w * .8, d.h * .58, 2, ("#e9e6da", "#c98a3c", "#3a2a20", "#b9c0c2"), .022, rgb(tone, .7), kinds=("jar", "bottle", "tub"))
        for x in (.36, .58):
            person(d, d.w * x, d.h * 1.0, shirt="#26322c")
        counter(d, d.w * .15, d.w * .85, "#a8794c", 1.1)
        d.rectangle((d.w * .2, d.h * .55, d.w * .46, d.h * .655), fill="#f8ecc8")
        for q in range(18):
            d.ellipse((d.w * (.205 + q % 9 * .028), d.h * (.565 + q // 9 * .045), d.w * (.228 + q % 9 * .028), d.h * (.592 + q // 9 * .045)), fill=pick(("#c98a3c", "#7a4422", "#e8c078", "#d85a5a")))
    return paint


def cinema(im, d):
    d.rectangle((0, 0, d.w, d.h), fill="#3a1418")
    for k in range(5):
        x, a = d.w * (.03 + k * .195), pick(BRIGHT)
        d.rectangle((x - 5, d.h * .13, x + d.w * .165, d.h * .56), fill="#f3d88a")
        for q in range(int(d.h * .4)):
            d.line((x, d.h * .145 + q, x + d.w * .155, d.h * .145 + q), fill=rgb(a, .25 + 1.1 * q / (d.h * .4)))
        d.ellipse((x + 30, d.h * .24, x + 90, d.h * .4), fill=rgb(pick(BRIGHT), .8))
        d.rectangle((x + 14, d.h * .47, x + d.w * .13, d.h * .51), fill="#f6f2e4")
    for x in (.2, .5, .77):
        person(d, d.w * x, d.h * 1.02)
    counter(d, d.w * .1, d.w * .9, "#a82a24", 1.05)


def shoes(im, d):
    d.rectangle((0, 0, d.w, d.h), fill="#e9e4da")
    for r in range(6):
        y = d.h * (.2 + r * .13)
        d.rectangle((d.w * .02, y, d.w * .98, y + 7), fill="#b8a88c")
        for k in range(14):
            x, c = d.w * (.035 + k * .068), pick(("#26262a", "#f1efe8", "#8a4a26", "#c8322b", "#2a56a8", "#d9a25a", "#6a6f70"))
            d.rounded_rectangle((x, y - 16, x + 40, y - 3), 6, fill=c)
            d.polygon([(x, y - 14), (x, y - 32), (x + 16, y - 30), (x + 28, y - 14)], fill=c)
            d.rectangle((x, y - 5, x + 41, y - 1), fill="#ddd8cc")
    person(d, d.w * .8, d.h * 1.02)


FOOD = ("#efe3b4", "#c98a3c", "#e8c078", "#8a4a26", "#f1e2bd")
PACKS = BRIGHT + ("#f1c84a", "#c8322b")
VEG = ("#4f8a2c", "#e07a22", "#c22a1e", "#dcb932", "#79a83c", "#8a3f7a", "#e8a02c", "#d83c3c")
CLOTH = ("#c8bca8", "#2a4a70", "#a83a3a", "#e4dfd2", "#3a3a40", "#7a9a8a", "#d8a0a8", "#c98a3c")
# English, other languages, two colours that the signs no longer use, back of the shop, goods in front: kind and colours
SHOPS = [
    ("KOPITIAM", "咖啡店", RED, WHITE, kopitiam(), ("diners", SHIRTS)), ("BAKERY", "面包西饼", YELLOW, MAROON, goods(FOOD, 5, .04, "#c9a070", kinds=("loaf", "loaf", "bag")), ("buns", FOOD)),
    ("MINIMART", "迷你市场", GREEN, WHITE, goods(PACKS, 6, .024), ("boxes", PACKS)), ("CLINIC & SURGERY", "诊所", WHITE, BLUE, clinic(), ("film", ("#dfeaec",))),
    ("HAIR SALON", "美发院", MAROON, WHITE, salon, ("film", ("#d8a0a8",))), ("HARDWARE", "五金", BLUE, YELLOW, pegs(("#c62820", "#f0c12c", "#8f989b", "#2a56a8", "#3a3d3f")), ("buckets", BRIGHT)),
    ("LAUNDRY", "洗衣店", WHITE, TEAL, drums(), None), ("FLORIST", "花店", GREEN, YELLOW, crates(("#d83c6a", "#f2d34a", "#f4f0ea", "#c02c3a", "#8a4ab0", "#e88ca0")), ("plants", ("#d83c6a", "#f2d34a", "#f4f0ea"))),
    ("CHICKEN RICE", "海南鸡饭", ORANGE, WHITE, kopitiam(), ("diners", SHIRTS)), ("PROVISION SHOP", "杂货店", WHITE, RED, goods(("#c9a25a", "#c62820", "#e9e6da", "#1f7a3c", "#f0c12c", "#8a5a30"), 6, .03, kinds=("tin", "bag", "jar", "bottle", "box")), ("sacks", ("#d8c49a", "#b88a4a", "#e6dcc0"))),
    ("OPTICAL", "眼镜公司", BLUE, WHITE, cases("#26425a", ("#26262a", "#8a5a30", "#b33a30")), ("covers", ("#c9dbe4",))), ("DENTAL SURGERY", "牙科", TEAL, WHITE, clinic("#e4eee9", "#3f9a80", False), ("film", ("#dcece6",))),
    ("TUITION CENTRE", "补习中心", YELLOW, BLUE, desks, ("film", ("#f0dc8a",))), ("BUBBLE TEA", "珍珠奶茶", BLACK, WHITE, cafe("#c9a78a"), ("diners", SHIRTS)),
    ("PET SHOP", "宠物店", ORANGE, BLACK, tanks, ("sacks", ("#c8322b", "#2a56a8", "#e8a02c"))), ("BOOKS & STATIONERY", "书局文具", BLUE, WHITE, goods(BRIGHT, 6, .02, kinds=("book", "book", "book", "cover")), ("covers", BRIGHT)),
    ("MEDICAL HALL", "中药行", RED, YELLOW, drawers, ("jars", ("#c9a25a", "#8a5a30", "#e6d6b0"))), ("NASI LEMAK", "MAKANAN MELAYU", GREEN, WHITE, kopitiam(), ("diners", SHIRTS)),
    ("ROTI PRATA", "INDIAN MUSLIM FOOD", TEAL, YELLOW, kopitiam(), ("diners", SHIRTS)), ("TAILOR", "裁缝 · ALTERATIONS", CREAM, MAROON, rolls, ("jars", CLOTH)),
    ("MOBILE & REPAIR", "手机配件", BLACK, YELLOW, pegs(("#26262a", "#e27a9a", "#37a0b8", "#e9e6da", "#7a3a90")), ("gadgets", ("#26262a", "#37a0b8", "#e27a9a"))), ("BICYCLES", "脚车店", RED, WHITE, bikes, ("cycles", BRIGHT)),
    ("SEAFOOD RESTAURANT", "海鲜餐馆", MAROON, YELLOW, kopitiam(tone="#e8d6c0"), ("diners", SHIRTS)), ("FRUITS & VEGETABLES", "水果蔬菜", GREEN, WHITE, crates(VEG), ("crates", VEG)),
    ("NOODLE HOUSE", "面家", BLACK, WHITE, kopitiam(tone="#d8c4a4"), ("diners", SHIRTS)), ("TOYS & GIFTS", "玩具礼品", ORANGE, WHITE, goods(BRIGHT, 5, .04, kinds=("window", "box", "window", "cover")), ("toys", BRIGHT)),
    ("ELECTRICAL", "电器", YELLOW, RED, goods(("#e9e6da", "#dfe5e8", "#2c3036", "#c62820"), 4, .055, kinds=("appliance",)), ("fans", ("#dfe5e8", "#37a0b8"))), ("KOPI & TOAST", "咖啡土司", CREAM, RED, cafe("#a8c4b8"), ("diners", SHIRTS)),
    ("TEXTILES", "布庄 · SAREES", MAROON, YELLOW, rolls, ("jars", ("#c22a5a", "#e0a030", "#2a7f8c", "#6a3a90"))), ("TEA HOUSE", "茶庄", GREEN, CREAM, goods(("#7a4422", "#c9a25a", "#a83a2a", "#3d6b4a"), 5, .032, "#5c3420", kinds=("jar", "tin", "box")), ("jars", ("#a83a2a", "#c9a25a", "#3d6b4a"))),
    ("FURNITURE", "家具", WHITE, BLACK, room, None), ("SPICES", "REMPAH · MASALA", ORANGE, WHITE, crates(("#c8641e", "#a8321f", "#e0b030", "#7a4a26", "#8a8a3a")), ("sacks", ("#c8641e", "#e0b030", "#a8321f"))),
    ("DEPARTMENT STORE", "", MAROON, WHITE, clothes(CLOTH, wall="#f1ebe0"), ("models", CLOTH)), ("FASHION", "", BLACK, WHITE, clothes(("#26262a", "#e4dfd2", "#8a8478", "#c98a8a")), ("models", ("#26262a", "#e4dfd2", "#a83a3a"))),
    ("SHOES", "", WHITE, BLACK, shoes, ("pairs", ("#26262a", "#8a4a26", "#c8322b", "#e4dfd2"))), ("BEAUTY", "", "#d98a98", WHITE, goods(("#e27a9a", "#f1d8d0", "#26262a", "#d8b25a", "#f5f3ec"), 6, .018, "#e8d0cc", kinds=("flask", "tub", "box", "bottle")), ("bottles", ("#e27a9a", "#d8b25a", "#f1d8d0"))),
    ("JEWELLERY", "", MAROON, YELLOW, cases("#4a1c22", ("#e8b83a", "#f3d88a", "#dfe5e8")), ("busts", ("#e8b83a",))), ("SPORTS", "", BLUE, WHITE, clothes(("#c62820", "#2a56a8", "#f2c62c", "#26262a", "#1f7a3c"), wall="#d8dcde"), ("models", ("#c62820", "#2a56a8", "#f2c62c"))),
    ("CAFE", "", GREEN, WHITE, cafe(), ("diners", SHIRTS)), ("FOOD HALL", "", ORANGE, WHITE, kopitiam(tone="#efe6d2"), ("diners", SHIRTS)),
    ("CINEMA", "", RED, WHITE, cinema, None), ("WATCHES", "", BLACK, CREAM, cases("#26323a", ("#dfe5e8", "#d8b25a", "#26262a")), ("busts", ("#d8b25a", "#dfe5e8"))),
    ("SUPERMARKET", "", GREEN, WHITE, goods(PACKS, 6, .02), ("boxes", PACKS)), ("ELECTRONICS", "", BLUE, WHITE, screens, ("gadgets", ("#26262a", "#2a56a8", "#37a0b8"))),
    ("BOOKSTORE", "", TEAL, WHITE, goods(BRIGHT, 6, .02, kinds=("book", "book", "book", "cover")), ("covers", BRIGHT)), ("HOME & LIVING", "", CREAM, BLACK, room, ("jars", ("#7a9a8a", "#d8a0a8", "#e4dfd2"))),
    ("KIDS", "", YELLOW, BLUE, goods(BRIGHT, 5, .04, kinds=("window", "box", "window", "cover")), ("toys", BRIGHT)), ("EYEWEAR", "", WHITE, BLACK, cases("#d8dcde", ("#26262a", "#8a5a30", "#b33a30")), ("covers", ("#c9dbe4", "#f1ebe0"))),
]


ARTICLES = {"boxes": ("box", "bag", "tin", "bottle"), "toys": ("window", "box", "window"), "covers": ("cover",), "gadgets": ("appliance", "window")}


def front(d, kind, tones):
    """Goods that stand right behind the glass or on the pavement. What is not painted stays see-through."""
    w, h = d.w, d.h
    if kind == "film":                      # frosted band with a stripe
        d.rectangle((0, h * .25, w, h * .8), fill=(*rgb(tones[0]), 175))
        d.rectangle((0, h * .72, w, h * .77), fill=(*rgb(tones[0], .6), 230))
        return
    if kind == "diners":                    # two people who sit facing the street, each in the middle of a strip 1.75 m wide, up to 1.35 m high
        k = d.resize_to((1400, 540))
        for i in range(2):
            m, x = 400, 350 + i * 700 + u(-60, 60)
            y = lambda z: 540 - z * m
            s, c, tall = pick(SKIN), tones[(i * 3 + R.randrange(3)) % len(tones)], u(1.22, 1.3)
            k.rounded_rectangle((x - .2 * m, y(.62), x + .2 * m, y(.42)), 30, fill="#2c3038")
            for a in (-1, 1):
                k.line([(x + a * .13 * m, y(.5)), (x + a * .13 * m, y(.02))], fill="#2c3038", width=50)
                k.line([(x + a * .19 * m, y(tall - .33)), (x + a * .27 * m, y(.8)), (x + a * .1 * m, y(.78))], fill=rgb(s, .9), width=30, joint="curve")
                k.line([(x + a * .18 * m, y(tall - .31)), (x + a * .24 * m, y(tall - .47))], fill=rgb(c, .85), width=36)
            bust(k, x, y, tall, m, s, c, pick(HAIR), .5)
        d.paste(k)
        return
    if kind == "cycles":                    # one bicycle and the front of the next in a strip 2.5 m wide and 1.05 m high
        k = d.resize_to((1250, 525))
        for i in range(2):
            c, x0 = tones[i * 3 % len(tones)], 30 + i * 620
            at = lambda a, b: (x0 + a * 340, 520 - b * 500)
            for a in (.33, 1.38):
                k.ellipse((*at(a - .33 * 1.4, .66), *at(a + .33 * 1.4, 0)), outline="#232527", width=17)
                for q in range(10):
                    k.line((*at(a, .33), *at(a + .44 * math.cos(q * .628), .33 + .3 * math.sin(q * .628))), fill="#8f9698", width=2)
            seat, head, foot = at(.62, .82), at(1.2, .8), at(.78, .3)
            for a, b in ((foot, at(.33, .33)), (at(.33, .33), seat), (seat, foot), (seat, head), (foot, head), (head, at(1.38, .33))):
                k.line((*a, *b), fill=c, width=17)
            k.line((*at(.5, .9), *at(.76, .88)), fill="#1d1d1f", width=24)
            k.line([seat, at(.6, .9)], fill="#8f9698", width=10)
            k.line([head, at(1.17, .98), at(1.32, .97)], fill="#8f9698", width=12)
            k.ellipse((foot[0] - 34, foot[1] - 40, foot[0] + 34, foot[1] + 40), outline="#4a4d50", width=10)
        d.paste(k)
        return
    x = 0.
    while x < w - 6:
        c = pick(tones)
        if kind in ARTICLES:
            what = pick(ARTICLES[kind])
            low, high = {"tin": (.3, .36), "cover": (.5, .72), "bag": (.5, .7), "window": (.45, .7)}.get(what, (.4, .85))
            b, t = w * {"bottle": .032, "tin": .045, "cover": .07, "window": .075}.get(what, .055), h * u(low, high)
            for _ in range(R.randrange(2, 4)):
                for k in range(2 if what in ("tin", "box") and t < h * .45 else 1):
                    pack(d, what, x, h - k * t, b * .94, t, c)
                x += b
            b = w * u(.004, .03)
        elif kind == "buns":
            b = w * .11
            d.rectangle((x, h * .55, x + b, h), fill=rgb(WOOD, 1.1))
            for q in range(9):
                a, e = x + b * (.15 + q % 3 * .33), h * (.55 - q // 3 * .09)
                d.ellipse((a - b * .17, e - h * .1, a + b * .17, e + h * .08), fill=rgb(pick(tones[1:4]), u(.85, 1.15)))
        elif kind in ("buckets", "jars", "bottles"):
            b, t = w * (.055 if kind != "bottles" else .025), h * u(.4, .7)
            d.rounded_rectangle((x, h - t, x + b * .92, h), b * .12, fill=rgb(c, .95))
            d.rectangle((x + b * .12, h - t, x + b * .24, h), fill=rgb(c, 1.4))
            d.ellipse((x, h - t - b * .16, x + b * .92, h - t + b * .16), fill=rgb(c, .6 if kind == "buckets" else 1.3))
        elif kind == "sacks":
            b, t = w * u(.09, .13), h * u(.42, .62)
            d.rounded_rectangle((x, h - t, x + b * .96, h + 20), b * .25, fill=rgb(c, .85))
            d.ellipse((x + b * .06, h - t - h * .1, x + b * .9, h - t + h * .16), fill=rgb(pick(tones), 1.15))
        elif kind in ("plants", "crates"):
            b = w * .125
            d.rectangle((x, h * .6, x + b * .94, h), fill=rgb(pick(("#2f6fa8", "#c8a878", "#3f8f56", "#26282a")), .95))
            for _ in range(70):
                a, e, s = x + b * u(.08, .86), h * (u(.12, .6) if kind == "plants" else u(.42, .62)), b * u(.05, .1)
                d.ellipse((a - s, e - s, a + s, e + s), fill=rgb(c if R.random() < .45 or kind == "crates" else pick(("#3d7a34", "#5a9a42", "#2c5f2a")), u(.8, 1.2)))
        elif kind == "fans":
            b, e = w * .12, h * .24
            m = x + b * .45
            d.rectangle((m - 5, h * .4, m + 5, h), fill="#8f989b")
            d.ellipse((m - e, h * .06, m + e, h * .06 + 2 * e), fill=(*rgb(c), 150), outline="#6a7174", width=5)
            for q in range(3):
                a = q * 2.09 + x
                d.pieslice((m - e * .85, h * .06 + e * .15, m + e * .85, h * .06 + e * 1.85), math.degrees(a), math.degrees(a) + 60, fill=rgb(c, .8))
            d.rounded_rectangle((m - 26, h * .93, m + 26, h), 6, fill="#dfe5e8")
        elif kind == "pairs":
            b = w * .09
            d.rectangle((x + 4, h * .62, x + b, h), fill="#d8d0c0")
            d.rounded_rectangle((x + 10, h * .46, x + b - 8, h * .62), 8, fill=c)
            d.polygon([(x + 10, h * .5), (x + 10, h * .3), (x + b * .45, h * .32), (x + b * .7, h * .5)], fill=c)
        elif kind == "busts":
            b, m = w * .1, x + w * .05
            d.polygon([(m - b * .4, h), (m - b * .36, h * .55), (m - b * .1, h * .42), (m - b * .1, h * .2), (m + b * .1, h * .2), (m + b * .1, h * .42), (m + b * .36, h * .55), (m + b * .4, h)], fill="#26262a")
            d.arc((m - b * .28, h * .3, m + b * .28, h * .82), 10, 170, fill=c, width=7)
        elif kind == "models":                 # dressed dummies, 1.8 m tall in a strip of 1.9 m
            b, m, white = w * .2, x + w * u(.08, .12), "#e6dfd2"
            y = lambda z: h - h * z / 1.9
            e = pick(tones)
            d.ellipse((m - 38, y(.05), m + 38, y(0)), fill="#8d8a84")
            for a in (-1, 1):
                d.line((m + a * 10, y(.95), m + a * 13, y(.03)), fill=rgb(e, .6), width=17)
                d.line((m + a * 34, y(1.4), m + a * 42, y(1.08), m + a * 37, y(.8)), fill=rgb(c, .8), width=12)
                d.ellipse((m + a * 37 - 6, y(.82), m + a * 37 + 6, y(.72)), fill=white)
            d.polygon([(m - 38, y(1.42)), (m - 12, y(1.5)), (m + 12, y(1.5)), (m + 38, y(1.42)), (m + 25, y(1.1)), (m + 30, y(.78)), (m - 30, y(.78)), (m - 25, y(1.1))], fill=c)
            if R.random() < .5:
                d.polygon([(m - 25, y(1.)), (m + 25, y(1.)), (m + 38, y(.5)), (m - 38, y(.5))], fill=rgb(e, .9))
            d.polygon([(m + 4, y(1.5)), (m + 25, y(1.1)), (m + 30, y(.78)), (m + 12, y(.78))], fill=rgb(c, .72))
            d.rectangle((m - 6, y(1.56), m + 6, y(1.47)), fill=rgb(white, .8))
            d.ellipse((m - 18, y(1.8), m + 18, y(1.53)), fill=white)
        x += b


class Pen(ImageDraw.ImageDraw):
    def __init__(self, im):
        super().__init__(im)
        self.im_, (self.w, self.h) = im, im.size

    def resize_to(self, size):
        """An empty sheet in which a metre is as long across as it is high. paste() squeezes it into this one."""
        return Pen(Image.new("RGBA", size, (*self.im_.getpixel((0, 0))[:3], 0)))

    def paste(self, pen):
        self.im_.paste(pen.im_.resize((self.w, self.h), Image.LANCZOS))


def board(i, en, zh):
    """Only the letters, white on black. The wall shader gives every shop its own colours, see signPaint() in facades.ts."""
    back, ink = "#000000", "#ffffff"
    im = Image.new("RGB", (256 * K * 2, SIGN * K * 2), back)
    d = Pen(im)
    if zh:
        han = any(ord(c) > 0x3000 for c in zh)
        if han and " · " not in zh:           # large characters beside the English
            n = min(.36, .105 * len(zh))
            d.text((d.w * (.03 + n / 2), d.h * .5), zh, font=fit(d, zh, HAN, int(d.h * .72), d.w * n), fill=ink, anchor="mm", stroke_width=1, stroke_fill=ink)
            d.text((d.w * (.05 + n + (.92 - n) / 2), d.h * .52), en, font=fit(d, en, SERIF if i % 3 == 1 else LATIN, int(d.h * .5), d.w * (.88 - n)), fill=ink, anchor="mm")
        else:
            d.text((d.w / 2, d.h * .36), en, font=fit(d, en, SERIF if i % 3 == 1 else LATIN, int(d.h * .5), d.w * .92), fill=ink, anchor="mm")
            d.text((d.w / 2, d.h * .79), zh, font=fit(d, zh, HAN if han else LATIN, int(d.h * .26), d.w * .9), fill=ink, anchor="mm")
    else:
        d.text((d.w / 2, d.h * .52), en, font=fit(d, en, SERIF if i % 4 == 0 else LATIN, int(d.h * .6), d.w * .8), fill=ink, anchor="mm")
    return im.resize((256, SIGN), Image.LANCZOS)


def main():
    page = Image.new("RGBA", (W, H), (120, 110, 95, 255))
    for i, (en, zh, _, _, inside, near) in enumerate(SHOPS):
        x, r = i % 8 * 256, i // 8
        page.paste(board(i, en, zh), (x, r * SIGN))
        im = Image.new("RGB", (256 * K * 2, BACK * K * 2), PLASTER)
        d = Pen(im)
        inside(im, d)
        lamps(d)
        im = Image.blend(im, im.filter(ImageFilter.GaussianBlur(5)), .25)
        page.paste(im.resize((256, BACK), Image.LANCZOS), (x, 6 * SIGN + r * BACK))
        im = Image.new("RGBA", (256 * K * 2, FRONT * K * 2), (*(rgb(near[1][0], .8) if near else (90, 80, 70)), 0))
        if near:
            front(Pen(im), *near)
        page.paste(im.resize((256, FRONT), Image.LANCZOS), (x, 6 * (SIGN + BACK) + r * FRONT))
    page.save(OUT, quality=86, alpha_quality=80, method=6)
    print(page.size, OUT.stat().st_size // 1024, "KB")
    return page


if __name__ == "__main__":
    main()
