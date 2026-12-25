"""Paints the picture that hawker centres are made with: stall signs, letters, kitchens, dishes and produce.
Usage: python pipeline/hawkerart.py

Everything is drawn here. The dishes are common ones, the signs belong to no real stall. The places of the parts go into atlas.json.
Needs the fonts Inter and WenQuanYi Zen Hei, both under open licences. Only their drawn shapes end up in the picture.
"""
import json
import math
import random
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / "src" / "city" / "hawkers"
SIZE, HIGH, K = 1024, 1368, 3                       # drawn three times as large, then made smaller
R = random.Random(65)
find = lambda name: subprocess.run(["fc-match", "-f", "%{file}|%{index}", name], capture_output=True, text=True).stdout.split("|")
_fonts = {}


def font(name, size):
    if (name, size) not in _fonts:
        path, index = find(name)
        _fonts[name, size] = ImageFont.truetype(path, size, index=int(index) & 0xFFFF)
    return _fonts[name, size]


LATIN, SERIF, HAN = "Inter:weight=205", "Liberation Serif:bold", "WenQuanYi Zen Hei"
RED, GREEN, BLUE, YELLOW, WHITE, BLACK, ORANGE, TEAL, MAROON, CREAM = "#b81f1c", "#14693a", "#1c4496", "#f3c321", "#f7f5ee", "#1b1a18", "#dd6a1a", "#0f7478", "#741c22", "#f4e7c6"
# English, Chinese or Malay, board, letters, colours of the dish
SIGNS = [
    ("CHICKEN RICE", "海南鸡饭", RED, WHITE, "#f3ecd9 #e2c188 #cfa15c #6fa04a"), ("LAKSA", "叻沙", ORANGE, WHITE, "#e08a3c #f3dfae #c5512a #5f9a45"),
    ("FRIED KWAY TEOW", "炒粿条", MAROON, YELLOW, "#4a2c1a #7c4a28 #c9843c #6d9a40"), ("FISHBALL NOODLES", "鱼圆面", BLUE, WHITE, "#efe3b4 #ffffff #e9cf86 #6aa04c"),
    ("SATAY", "沙爹 · SATE", GREEN, YELLOW, "#8a4a1e #b56a2a #d99a45 #5c2c12"), ("ROTI PRATA", "ROTI CANAI · MURTABAK", TEAL, WHITE, "#e6b25e #d2923c #f0cf8c #b8682a"),
    ("NASI PADANG", "MASAKAN MELAYU", GREEN, WHITE, "#f6f1e2 #a8431f #6b8f3a #d99a35"), ("BAK CHOR MEE", "肉脞面", YELLOW, RED, "#e8cf8a #8c4a2c #6f3a24 #6d9e47"),
    ("HOKKIEN PRAWN MEE", "福建炒虾面", RED, YELLOW, "#ecd08c #e8875a #f2b48c #6fa04a"), ("CARROT CAKE", "菜头粿", WHITE, RED, "#e9c878 #f4ead0 #b8793a #6b9a42"),
    ("BAK KUT TEH", "肉骨茶", BLACK, YELLOW, "#7c4a26 #a96f42 #d8b27c #ece0c4"), ("DUCK RICE", "卤鸭饭", MAROON, WHITE, "#7a3b1c #96532a #f0e8d4 #5d8f3e"),
    ("NASI BRIYANI", "NASI BERIANI DAM", GREEN, YELLOW, "#eab544 #d98a2e #8a451f #f4e2a8"), ("MEE REBUS", "MEE SIAM · LONTONG", ORANGE, WHITE, "#c9842e #ebc668 #f5f0de #6d9e47"),
    ("WANTON MEE", "云吞面", YELLOW, BLACK, "#ebcd7a #a8321f #f0e2bd #5f9a45"), ("SLICED FISH SOUP", "鱼片汤", BLUE, WHITE, "#f3ead2 #ffffff #86b05c #e4b06a"),
    ("YONG TAU FOO", "酿豆腐", WHITE, GREEN, "#f4e6c0 #6e9f48 #d0572e #ecd08a"), ("ECONOMY RICE", "经济饭菜", RED, WHITE, "#f6f1e2 #6b9a3c #c4602a #e6b84a"),
    ("KOPI · TEH · MILO", "咖啡 茶 饮料", MAROON, CREAM, "#4a2814 #8f5a30 #d6a870 #efe0c4"), ("SUGAR CANE JUICE", "甘蔗水", GREEN, YELLOW, "#c9d36a #a8bc48 #e6e29a #7c9a38"),
    ("ICE KACHANG", "红豆冰 · CHENDOL", TEAL, WHITE, "#e85a78 #7cc26a #f2efe6 #7a4a30"), ("OYSTER OMELETTE", "蚝煎", ORANGE, BLACK, "#eebc52 #f4dc9a #8f8a78 #6b9a42"),
    ("BBQ SEAFOOD", "烧烤海鲜", RED, YELLOW, "#c0401c #e27a34 #8a2c14 #6fa04a"), ("CLAYPOT RICE", "砂煲饭", BLACK, WHITE, "#7a4a28 #e8d8b0 #a8542c #5f8f3e"),
    ("LOR MEE", "卤面", YELLOW, MAROON, "#6d3f20 #b88248 #e6c27c #8f2e1c"), ("PRAWN NOODLES", "虾面", WHITE, RED, "#b8542a #ef9468 #ebce86 #6d9e47"),
    ("SOYA BEAN", "豆花 · 豆浆", CREAM, GREEN, "#f6efdc #fbf7ea #e6cf96 #c69a58"), ("CHEE CHEONG FUN", "猪肠粉 · 粥", BLUE, WHITE, "#f7f3e6 #8a4a26 #e6d8b4 #6b9a42"),
    ("THOSAI · VADAI", "INDIAN CUISINE", ORANGE, WHITE, "#e0ab5a #f2efe0 #c76a2a #6d9a40"), ("ROASTED MEATS", "烧腊", RED, WHITE, "#8c2f18 #b8502a #dd9a58 #5c1f10"),
    ("DIM SUM", "点心", MAROON, YELLOW, "#f6efdc #eadbb4 #d88a4c #f2c890"), ("NASI LEMAK", "椰浆饭", GREEN, WHITE, "#f6f1e2 #a8321f #e6b44c #6d9a40"),
    ("POPIAH · ROJAK", "薄饼 · 罗惹", WHITE, BLUE, "#ecd9ae #7a3f1e #d0592c #6fa04a"), ("CURRY NOODLES", "咖喱面", YELLOW, RED, "#d8822c #efcc78 #b8441e #6d9e47"),
    ("FRESH FRUIT JUICE", "鲜果汁", GREEN, WHITE, "#ee8a2a #f2cf3c #d83c3c #8cb84a"), ("BAN MEE", "板面", BLUE, YELLOW, "#efe2bb #8a4a2a #6b9a42 #f6efdc"),
    ("AYAM PENYET", "MASAKAN INDONESIA", MAROON, WHITE, "#b8682a #8a451e #f4efe0 #6b9a3c"), ("KUEH · TUTU", "娘惹糕点", TEAL, YELLOW, "#4a8f52 #e88ca0 #f4efe0 #7a4ab0"),
    ("WESTERN FOOD", "西餐", WHITE, BLACK, "#8a4a26 #e6b85a #6b9a42 #c0401c"), ("TEOCHEW PORRIDGE", "潮州粥", CREAM, MAROON, "#f7f3e6 #a8693a #6b9a42 #d8a24c"),
]
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&/'-."
rect = {}
page = Image.new("RGB", (SIZE * K, HIGH * K), "#ffffff")


def rgb(c, k=1.):
    c = c.lstrip("#")
    return tuple(max(0, min(255, round(int(c[i:i + 2], 16) * k))) for i in (0, 2, 4))


def part(name, x, y, w, h, back, paint):
    """Paints one part on its own sheet and puts it in place. The paint runs a little past the edge so that neighbours never shine through."""
    im = Image.new("RGB", (w * K, h * K), back)
    paint(im, ImageDraw.Draw(im), w * K, h * K)
    page.paste(im, (x * K, y * K))
    rect.setdefault(name, []).append([x, y, w, h])


def fit(d, text, face, size, room):
    while size > 8 and d.textlength(text, font=font(face, size)) > room:
        size -= 2
    return font(face, size)


def dish(im, cx, cy, r, tones, kind):
    """A plate or bowl seen from a little above, with a heap of food."""
    d = ImageDraw.Draw(im)
    tones = tones.split()
    d.ellipse((cx - r * 1.06, cy - r * .74, cx + r * 1.06, cy + r * .86), fill="#3a2a20")
    d.ellipse((cx - r, cy - r * .78, cx + r, cy + r * .78), fill="#f4f1ea" if kind % 3 else "#7fb09a")
    d.ellipse((cx - r * .82, cy - r * .62, cx + r * .82, cy + r * .6), fill=rgb(tones[0], .8))
    for i in range(130):
        a, q = R.random() * 6.28, math.sqrt(R.random())
        x, y, s = cx + math.cos(a) * q * r * .72, cy + math.sin(a) * q * r * .5, r * R.uniform(.05, .17)
        c = rgb(tones[0] if i < 60 else R.choice(tones), R.uniform(.72, 1.15))
        if kind % 2:
            d.arc((x - s * 1.8, y - s, x + s * 1.8, y + s), R.randrange(360), R.randrange(200, 560), fill=c, width=max(2, int(r * .045)))
        else:
            d.ellipse((x - s, y - s * .7, x + s, y + s * .7), fill=c)


def signs():
    for i, (en, zh, back, ink, tones) in enumerate(SIGNS):
        def paint(im, d, w, h):
            for y in range(h):
                d.line((0, y, w, y), fill=rgb(back, 1.06 - .16 * y / h))
            left = i % 2 == 0
            p = h * .5
            han = any(ord(c) > 0x3000 for c in zh)
            plates = 1 if not han or len(zh) > 4 or len(en) > 13 else 2
            room = w - (.32 + plates) * h
            for k in range(plates):
                x = (w - h * (.55 + k * .98)) if left else h * (.55 + k * .98)
                d.rounded_rectangle((x - h * .46, h * .07, x + h * .46, h * .93), h * .08, fill=rgb(back, .55) if back not in (WHITE, CREAM, YELLOW) else rgb(back, .82))
                dish(im, x, h * .5, h * .4, tones, i + k)
            x0 = w * .03 if left else w - room - w * .02
            f, g = fit(d, zh, HAN if han else LATIN, int(h * (.46 if han else .24)), room), fit(d, en, LATIN if i % 3 else SERIF, int(h * .36), room)
            d.text((x0 + room / 2, h * .33), zh if han else en, font=f if han else g, fill=ink, anchor="mm", stroke_width=1 if han else 0, stroke_fill=ink)
            d.text((x0 + room / 2, h * .74), en if han else zh, font=g if han else f, fill=ink, anchor="mm")
            d.rectangle((0, 0, w - 1, h - 1), outline=rgb(back, .6), width=5)
        part("sign", i % 5 * 204, i // 5 * 64, 204, 64, back, paint)


def letters():
    for i, c in enumerate(LETTERS):
        def paint(im, d, w, h):
            f = font(LATIN, int(h * .98))
            wide = d.textlength(c, font=f)
            t = Image.new("L", (int(max(wide, w) + 20), h), 0)
            ImageDraw.Draw(t).text((t.width / 2, h * .5), c, font=f, fill=255, anchor="mm")
            if wide > w * .94:
                t = t.resize((int(t.width * w * .94 / wide), h))
            im.paste(Image.new("RGB", t.size, "#7c1518"), ((w - t.width) // 2, 0), t)
        part("letter", i * 24, 514, 24, 38, "#ffffff", paint)


def tiles(d, w, h, n, tone, joint, spread=.06):
    s = w / n
    for a in range(n):
        for b in range(int(h / s) + 1):
            d.rectangle((a * s, b * s, a * s + s, b * s + s), fill=rgb(tone, R.uniform(1 - spread, 1 + spread)))
            d.line((a * s, b * s, a * s + s, b * s), fill=joint, width=max(2, int(s * .05)))
            d.line((a * s, b * s, a * s, b * s + s), fill=joint, width=max(2, int(s * .05)))


def kitchens():
    """The back of a stall: tiles, a hood, shelves, pots and bottles."""
    for i in range(4):
        def paint(im, d, w, h):
            tiles(d, w, h, 20, ("#e8ebe8", "#dfe7ea", "#efe9dc", "#dfe9df")[i], "#b9bfbd")
            d.polygon([(w * .3, h * .04), (w * .97, h * .04), (w * .9, h * .24), (w * .36, h * .24)], fill="#b4babc")
            for k in range(9):
                d.line((w * (.38 + k * .06), h * .06, w * (.4 + k * .058), h * .22), fill="#8e9698", width=3)
            d.rectangle((w * .36, h * .24, w * .9, h * .27), fill="#7e878a")
            for y in (.2, .42):
                d.rectangle((w * .02, h * y, w * .27, h * (y + .015)), fill="#8b9294")
                x = w * .03
                while x < w * .25:
                    b = w * R.uniform(.012, .03)
                    t = h * R.uniform(.06, .14)
                    d.rounded_rectangle((x, h * y - t, x + b, h * y), 4, fill=R.choice(("#b8321f", "#2b5e34", "#e4b730", "#5a3218", "#f0ece2", "#d9772a", "#24539a")))
                    x += b * 1.15
            for k in range(6):                      # woks, ladles
                x = w * (.4 + k * .085)
                d.line((x, h * .3, x, h * .4), fill="#6a7174", width=4)
                r = w * R.uniform(.015, .03)
                d.ellipse((x - r, h * .4 - r * .2, x + r, h * .4 + r * 1.8), fill=R.choice(("#3a3d3f", "#868e91", "#5b5f61")))
            d.rectangle((0, h * .62, w, h * .66), fill="#aab1b3")
            for k in range(5):
                x, r, t = w * (.1 + k * .19), w * R.uniform(.05, .08), h * R.uniform(.1, .2)
                c = R.choice(("#c2c8ca", "#9aa2a5", "#4a4d4f", "#d2d6d6"))
                for q in range(int(2 * r)):
                    d.line((x - r + q, h * .62 - t, x - r + q, h * .62), fill=rgb(c, .6 + .55 * math.sin(math.pi * (q / (2 * r)) ** .8)))
                d.ellipse((x - r, h * .62 - t - r * .3, x + r, h * .62 - t + r * .3), fill=R.choice(("#5a3018", "#c98a3c", "#2e2f30", "#dfe0da")))
            d.rectangle((0, h * .66, w, h), fill="#7f888b")
            for k in range(4):
                d.rectangle((w * (.02 + k * .25), h * .7, w * (.23 + k * .25), h), fill="#949da0", outline="#646c6f", width=3)
        part("kitchen", i * 204, 556, 202, 160, "#e8ebe8", paint)

    def shutter(im, d, w, h):
        for y in range(h):
            f = (y / h * 22) % 1
            d.line((0, y, w, y), fill=rgb("#b9bec0", .74 + .3 * math.sin(f * math.pi)))
        for x in (0, w - 12):
            d.rectangle((x, 0, x + 12, h), fill="#7d8486")
    part("shutter", 816, 556, 204, 160, "#b9bec0", shutter)


def displays():
    """Glass cases on the counters, and heaps on the market slabs, seen from the front and above."""
    def meat(im, d, w, h):
        d.rectangle((0, 0, w, h), fill="#e6dcc2")
        d.line((0, h * .08, w, h * .08), fill="#70777a", width=6)
        for k in range(7):
            x, c = w * (.08 + k * .14), R.choice(("#8a3d1a", "#b8642a", "#a02a18", "#c98a44"))
            d.line((x, h * .08, x, h * .25), fill="#555", width=4)
            for q in range(14):
                r = w * .045 * (1 - q / 24)
                d.ellipse((x - r, h * (.2 + q * .035), x + r, h * (.3 + q * .035)), fill=rgb(c, .85 + .3 * R.random()))

    def trays(tones):
        def paint(im, d, w, h):
            d.rectangle((0, 0, w, h), fill="#aeb5b7")
            for a in range(5):
                for b in range(2):
                    x0, y0, c = w * (.01 + a * .198), h * (.04 + b * .48), R.choice(tones)
                    d.rectangle((x0, y0, x0 + w * .185, y0 + h * .43), fill=rgb(c, .6))
                    for _ in range(90):
                        x, y, s = x0 + w * R.uniform(.01, .17), y0 + h * R.uniform(.03, .38), w * R.uniform(.006, .016)
                        d.ellipse((x - s, y - s, x + s, y + s), fill=rgb(c, R.uniform(.75, 1.25)))
        return paint
    stew = ("#a8431f", "#6b8f3a", "#d99a35", "#7a4420", "#e8d8a8", "#c4602a", "#8fae4c", "#b8321f")

    def drinks(im, d, w, h):
        d.rectangle((0, 0, w, h), fill="#dfe8ec")
        for b in range(3):
            d.rectangle((0, h * (.31 + b * .33), w, h * (.335 + b * .33)), fill="#8f989b")
            for a in range(22):
                c = R.choice(("#c62820", "#1f7a3c", "#e8861e", "#2a56a8", "#f2c62c", "#e9e6da", "#5a2f16"))
                d.rounded_rectangle((w * (a / 22 + .006), h * (.07 + b * .33), w * ((a + 1) / 22 - .006), h * (.31 + b * .33)), 5, fill=c)
                d.rectangle((w * (a / 22 + .006), h * (.15 + b * .33), w * ((a + 1) / 22 - .006), h * (.22 + b * .33)), fill=rgb(c, 1.4))
    for i, p in enumerate((meat, trays(stew), trays(("#efe3b4", "#ebcd7a", "#f6f1e2", "#e8d8a8")), drinks, trays(("#e6b25e", "#d2923c", "#c07a30")), trays(("#8a4a1e", "#b56a2a", "#c0401c")),
                           trays(("#e85a78", "#7cc26a", "#f2cf3c", "#ee8a2a")), trays(stew))):
        part("food", i * 126, 720, 124, 64, "#aeb5b7", p)

    def heaps(tones, size, ice=None, long=1.):
        """Goods in heaps. Later ones cover earlier ones, each with a light and a dark side."""
        def paint(im, d, w, h):
            d.rectangle((0, 0, w, h), fill=ice or "#3d3a30")
            if ice:
                for _ in range(700):
                    x, y = R.random() * w, R.random() * h
                    d.rectangle((x, y, x + 7, y + 6), fill=rgb(ice, R.uniform(.86, 1.08)))
            n = len(tones)
            for _ in range(int(620 / (size / .03) ** 1.5)):
                x, y = R.random(), R.random()
                c, s = tones[min(n - 1, int(x * n))], w * size * R.uniform(.8, 1.2)
                x, y, t = x * w, y * h, s / long
                d.ellipse((x - s, y - t, x + s, y + t), fill=rgb(c, .55))
                d.ellipse((x - s * .92, y - t, x + s * .8, y + t * .72), fill=rgb(c, R.uniform(.85, 1.1)))
                d.ellipse((x - s * .5, y - t * .7, x + s * .1, y - t * .1), fill=rgb(c, 1.3))
        return paint
    stalls = [heaps(("#4f8a2c", "#79a83c", "#2f6a2a", "#a4c25c"), .035, long=.8), heaps(("#c22a1e", "#e07a22", "#dcb932", "#6a3a7c"), .03),
              heaps(("#9fb0b8", "#c4ccd0", "#d98a7a", "#8796a0"), .06, "#e6eef2", 3.2), heaps(("#e79a86", "#d0604e", "#ecb8a6"), .055, "#e8edee", 1.6),
              heaps(("#e8a02c", "#9cc048", "#d8352c", "#ecd24a"), .042), heaps(("#ecdcc0", "#d9a878", "#ece4d4"), .03, long=.85),
              heaps(("#b88a4a", "#7a4a26", "#d8bd8a", "#8c2f1c"), .014), heaps(("#d86aa0", "#f2d34a", "#f4f0ea", "#c02c3a"), .03)]
    for i, p in enumerate(stalls):
        part("goods", i * 126, 788, 124, 64, "#3d3a30", p)


def surfaces():
    """Squares that repeat every 6 m, and the front of the racks for used trays."""
    def grain(im, k):
        noise = Image.effect_noise(im.size, k).convert("L").filter(ImageFilter.GaussianBlur(2))
        big = Image.effect_noise((12, 12), 60).resize(im.size, Image.BICUBIC)
        return Image.blend(im, Image.merge("RGB", [Image.blend(noise, big, .4)] * 3), .07)

    def floor(tone, n):
        def paint(im, d, w, h):
            tiles(d, w, h, n, tone, rgb(tone, .7), .05)
            im.paste(grain(im, 40))
        return paint

    def roof(im, d, w, h):
        for x in range(w):
            f = (x / w * 18) % 1
            d.line((x, 0, x, h), fill=rgb("#e6e8e8", .72 if f < .1 else 1.08 if f < .2 else 1.))
        im.paste(grain(im, 60))

    def ceiling(im, d, w, h):
        for x in range(w):
            f = (x / w * 24) % 1
            d.line((x, 0, x, h), fill=rgb("#dcdeda", .84 if f < .16 else 1.))
        for y in (0, .5):
            d.rectangle((0, h * y, w, h * (y + .045)), fill="#9da3a2")
            d.line((0, h * (y + .05), w, h * (y + .05)), fill="#7b8180", width=6)
        d.rectangle((0, 0, w * .03, h), fill="#a8aeac")

    def rack(im, d, w, h):
        d.rectangle((0, 0, w, h), fill="#b3babc")
        d.rectangle((0, 0, w, h * .2), fill="#0f7a4a")
        d.text((w / 2, h * .1), "TRAY RETURN", font=fit(d, "TRAY RETURN", LATIN, int(h * .1), w * .9), fill="#ffffff", anchor="mm")
        for k in range(4):
            y = h * (.25 + k * .185)
            d.rectangle((w * .05, y, w * .95, y + h * .16), fill="#33383a")
            for q in range(3):
                x = w * (.09 + q * .29)
                d.rectangle((x, y + h * .115, x + w * .25, y + h * .14), fill=R.choice(("#b8602a", "#2f6a50", "#7a3524", "#d8a83c")))
                if R.random() < .7:
                    d.ellipse((x + w * .04, y + h * .05, x + w * .2, y + h * .12), fill=R.choice(("#f1efe8", "#7fb09a", "#e8c84a", "#d85a3a")))

    def wall(im, d, w, h):
        tiles(d, w, h, 8, "#eef0ec", "#c3c9c6", .025)

    def poster(im, d, w, h):
        d.rectangle((0, 0, w, h), fill="#f4f2ea")
        d.rectangle((0, 0, w, h * .24), fill="#b81f1c")
        d.text((w / 2, h * .12), "菜单 MENU", font=fit(d, "菜单 MENU", HAN, int(h * .14), w * .86), fill="#ffffff", anchor="mm")
        for k in range(6):
            y = h * (.31 + k * .112)
            dish(im, w * .16, y + h * .04, h * .042, SIGNS[k * 3][4], k)
            d.rectangle((w * .3, y + h * .015, w * R.uniform(.6, .75), y + h * .035), fill="#2a2a28")
            d.rectangle((w * .3, y + h * .05, w * R.uniform(.5, .7), y + h * .062), fill="#8a8880")
            d.rectangle((w * .8, y + h * .02, w * .93, y + h * .045), fill="#b81f1c")
    y = 856
    for i, (name, w, p) in enumerate((("floor", 162, floor("#b9b2a4", 10)), ("floor", 162, floor("#a86f58", 20)), ("roof", 162, roof), ("ceiling", 162, ceiling), ("rack", 122, rack), ("wall", 122, wall), ("poster", 116, poster))):
        part(name, sum(v + 2 for v in (162, 162, 162, 162, 122, 122, 116)[:i]), y, w, 162, "#dddddd", p)


def blades():
    """Narrow signs that stick out from shophouses, one for each trade of shopart.py that is found in streets."""
    from shopart import SHOPS
    for i, (en, zh, back, ink, *_) in enumerate(SHOPS[:32]):
        def paint(im, d, w, h):
            han = zh if all(ord(c) > 0x3000 for c in zh) else ""
            d.rectangle((0, 0, w - 1, h - 1), outline=ink, width=4)
            if han:
                size = int(min(w * .74, h * .74 / len(han)))
                step = min(size * 1.12, h * .8 / len(han))
                for k, c in enumerate(han):
                    d.text((w / 2, h * .46 + (k - (len(han) - 1) / 2) * step), c, font=font(HAN, size), fill=ink, anchor="mm", stroke_width=1, stroke_fill=ink)
                d.text((w / 2, h * .94), en, font=fit(d, en, LATIN, 24, w * .84), fill=ink, anchor="mm")
            else:                       # Latin letters run down the board
                t = Image.new("L", (h, w), 0)
                e = ImageDraw.Draw(t)
                e.text((h / 2, w / 2), en, font=fit(e, en, LATIN, int(w * .6), h * .88), fill=255, anchor="mm")
                t = t.rotate(-90, expand=True)
                im.paste(Image.new("RGB", t.size, ink), (0, 0), t)
        part("blade", i % 20 * 50, 1020 + i // 20 * 170, 48, 168, back, paint)


def main():
    for f in (signs, letters, kitchens, displays, surfaces, blades):
        f()
    im = page.resize((SIZE, HIGH), Image.LANCZOS)
    im.paste("#ffffff", (0, HIGH - 5, SIZE, HIGH))
    im.save(OUT / "atlas.webp", quality=88, method=6)
    (OUT / "atlas.json").write_text(json.dumps(dict(size=SIZE, high=HIGH, letters=LETTERS, **rect), separators=(",", ":")))
    print((OUT / "atlas.webp").stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
