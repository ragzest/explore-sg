/**
 * A patch of closed forest seen from above, `cells` crowns wide, that repeats without a seam. Four bytes per pixel: how far
 * the pixel lies east and south of the middle of its crown, 128 for none, how deep it lies between crowns, and a number per crown.
 */
export function crowns(n = 256, cells = 16) {
  const out = new Uint8Array(n * n * 4), wrap = (v: number) => (v + cells) % cells;
  const rnd = (x: number, y: number, k: number) => { const v = Math.sin(wrap(x) * 127.1 + wrap(y) * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
  const at = Array.from({ length: cells * cells }, (_, i) => { const x = i % cells, y = Math.floor(i / cells); return [0.2 + 0.6 * rnd(x, y, 1), 0.2 + 0.6 * rnd(x, y, 2), 0.7 + 0.7 * rnd(x, y, 3), rnd(x, y, 4)]; });
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x = ((i + 0.5) / n) * cells, y = ((j + 0.5) / n) * cells, cx = Math.floor(x), cy = Math.floor(y);
    let best = 9, dx = 0, dy = 0, who = 0;
    for (let a = cx - 1; a <= cx + 1; a++) for (let b = cy - 1; b <= cy + 1; b++) {
      const c = at[wrap(b) * cells + wrap(a)], u = x - a - c[0], v = y - b - c[1], d = (u * u + v * v) * c[2];
      if (d < best) { best = d; dx = u; dy = v; who = c[3]; }
    }
    const t = Math.min(1, Math.max(0, (best - 0.05) / 0.7)), byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
    // The slope faces away from the middle, and the shader wants the side towards the sun bright
    out[o] = byte(128 - dx * 127); out[o + 1] = byte(128 - dy * 127); out[o + 2] = byte(255 * t * t * (3 - 2 * t)); out[o + 3] = byte(who * 255);
  }
  return out;
}
