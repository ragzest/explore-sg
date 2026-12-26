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
