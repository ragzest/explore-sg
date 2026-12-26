const hash = (x: number, y: number, k = 0) => { const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** The number of a planter among the kinds of this part, and the height of its soil in metres. */
export const PLANTER = 10, RIM = 0.44;
/** What grows in the concrete planter at a spot. A whole precinct was planted at one time. The leaves themselves are drawn by the part `planting`. */
export function planterOf(x: number, y: number) {
  const px = Math.floor(x / 260), py = Math.floor(y / 260), own = hash(x, y);
  return { own, /** Top of the shrub above the ground, in metres. */ high: 0.72 + hash(px, py, 3) * 0.3 + own * 0.08, bloom: hash(px, py, 2) < 0.45 };
}
