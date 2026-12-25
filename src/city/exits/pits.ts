/** The openings in the floors of MRT entrances as they are drawn, by the middle of their upper edge. People go down there. */
export interface Pit { /** Metres above sea. */ floor: number; /** Length, and half the width. */ l: number; w: number }
export const pits = new Map<string, Pit>();
export const pitKey = (x: number, y: number) => `${Math.round(x)}_${Math.round(y)}`;
/** The one that starts at a point known to a tenth of a metre. */
export function pitAt(x: number, y: number) {
  for (const i of [0, -0.3, 0.3]) for (const j of [0, -0.3, 0.3]) { const p = pits.get(pitKey(x + i, y + j)); if (p) return p; }
  return undefined;
}
