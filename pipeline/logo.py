"""Draws the logo files from the app's own typeface. See docs/BRAND.md.

Needs npm install first, then: pip install fonttools brotli cairosvg; python pipeline/logo.py
"""
from pathlib import Path

import cairosvg
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2"
f = instantiateVariableFont(TTFont(FONT), {"wght": 800})
gs, cm, k = f.getGlyphSet(), f.getBestCmap(), 100 / f["head"].unitsPerEm


def bounds(ch):
    b=BoundsPen(gs); gs[cm[ord(ch)]].draw(b); return b.bounds
def word(txt,x,y,track=-3.2,skip='o'):
    d='';dot=None
    for ch in txt:
        g=gs[cm.get(ord(ch),'space')]
        if ch=='\u25cf':
            b=bounds('o'); r=(b[3]-b[1])/2*k*1.06; cy=y-(b[1]+b[3])/2*k; x+=1.2; dot=(x+r,cy,r); x+=2*r+1.2+track*.3; continue
        p=SVGPathPen(gs,ntos=lambda v:f'{v:.1f}'.rstrip('0').rstrip('.')); g.draw(TransformPen(p,(k,0,0,-k,x,y))); d+=p.getCommands(); x+=g.width*k+track
    return d,dot,x


# The road through the dot, in a 100 by 100 box
road='M60.500 13C59 31 32 33 32 52C32 71 55 74 55 85C55 93 43 97 32 103L80 103C84 94 82 84 74 75C64 64 43 61 43 48C43 36 63 32 64 13Z'
one, dot, xe = word('Expl\u25cfre SG', 0, 80)


def mark(cx,cy,r,rc='#fff',i=0): return f'<g transform="translate({cx-r:.2f} {cy-r:.2f}) scale({r/50:.4f})"><clipPath id="c{i}"><circle cx="50" cy="50" r="50"/></clipPath><circle cx="50" cy="50" r="50" fill="#e0342b"/><path clip-path="url(#c{i})" d="{road}" fill="{rc}"/></g>'


B = str(ROOT / 'public' / 'brand') + '/'; RED='#e0342b'
def svgmark(bg=''): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{bg}<clipPath id="d"><circle cx="50" cy="50" r="50"/></clipPath><circle cx="50" cy="50" r="50" fill="{RED}"/><path clip-path="url(#d)" d="{road}" fill="#fff"/></svg>'
open(B+'mark.svg','w').write(svgmark())
for n,ink in (('logo','#0f2f38'),('logo-light','#fff6e6')):
    open(B+n+'.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 6 {xe:.0f} 92"><title>Explore SG</title><path d="{one}" fill="{ink}"/>{mark(*dot)}</svg>')
app=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff6e6"/><g transform="translate(11 11) scale(.78)">{svgmark()[svgmark().index("<clip"):-6]}</g></svg>'
cairosvg.svg2png(app.encode(),write_to=B+'icon-180.png',output_width=180); cairosvg.svg2png(app.encode(),write_to=B+'icon-512.png',output_width=512)
two,dot2,x2=word('Expl\u25cfre',0,80); sg=word('SG',0,80+76)[0]
ts=f'''/** Outlines of the logo, set in Bricolage Grotesque ExtraBold. The "o" is the little red dot, with a road through it. Made once, see docs/BRAND.md. */
export const ROAD = '{road}';
/** Baseline at y = 80 (and 156 for the second line of the tall version). */
export const WIDE = {{ w: {xe:.0f}, h: 100, base: 80, d: '{one}', dot: [{dot[0]:.2f}, {dot[1]:.2f}, {dot[2]:.2f}] }};
export const TALL = {{ w: {x2:.0f}, h: 160, base: 156, d: '{two}{sg}', dot: [{dot2[0]:.2f}, {dot2[1]:.2f}, {dot2[2]:.2f}] }};
'''
open(ROOT / 'src' / 'landing' / 'logo.ts','w').write(ts)
