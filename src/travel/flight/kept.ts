/** The helicopter somebody chose while exploring, kept on this device. Game Mode has a garage of its own and does not touch it. */
const KEY = 'explore-sg:helicopter';
export interface Kept { id: string; colour: string }
export const keep = (k: Kept) => { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* Private windows may refuse, and then it lasts for this visit */ } };
export function kept(): Kept | null {
  try { const k = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Kept> | null; return k && typeof k.id === 'string' && typeof k.colour === 'string' ? { id: k.id, colour: k.colour } : null; } catch { return null; }
}
