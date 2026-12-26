/** Kinds from here on are beds two metres long at the wall of a condominium, written by pipeline/city/beds.py. */
export const BED = 6;
/** Metres from the middle of the bed to the row at the wall and to the row in front. */
const BACK = -0.45, FRONT = 0.45;
/** Side of the square of soil in metres. Neighbours share an edge. */
const SOIL = 2;

type At = { x: number; y: number; heading: number; kind: number };
/** What stands in a bed: soil on paved ground, a row at the wall, and in some places low shrubs in front. The heading points away from the wall. */
export function plantsOf(s: At, high: number, lod: number) {
  const code = s.kind - BED, wall = 1 + (code % 3), front = Math.floor(code / 3) % 3, paved = code >= 9;
  const put = (kind: number, off: number, tall: number) => ({ x: s.x + Math.sin(s.heading) * off, y: s.y + Math.cos(s.heading) * off, kind, high: tall });
  const out = [put(wall, BACK, high)];
  if (lod) return out;
  if (front) out.push(put(front === 1 ? 1 : 3, FRONT, 0.8));
  if (paved) out.push(put(0, 0, SOIL));
  return out;
}

/** Kinds from here on are runs six metres long, written by pipeline/city/verges.py. The heading is square to the run and points at the road. */
export const RUN = 24;
/** What grows in a run: a trimmed hedge, a row of one shrub, a hedge with low flowers in front, or low ground cover. */
export function runOf(s: At, high: number) {
  const mix = s.kind - RUN, f = Math.sin(s.heading), c = Math.cos(s.heading);
  const put = (kind: number, side: number, off: number, tall: number) => ({ x: s.x + f * off + c * side, y: s.y + c * off - f * side, kind, high: tall });
  const row = (kind: number, off: number, tall: number) => [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((a, i) => put(kind, a, off, tall * (i % 2 ? 1 : 0.9)));
  const hedge = (off: number) => [-2, 0, 2].map((a) => put(2, a, off, high));
  return mix === 0 ? hedge(0) : mix === 2 ? [...hedge(-0.45), ...row(3, 0.45, 0.6)] : row(1, 0, high);
}
