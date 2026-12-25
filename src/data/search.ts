import type { Index, SearchEntry } from './schema';

const SHORT: Record<string, string> = {
  ave: 'avenue', av: 'avenue', st: 'street', rd: 'road', dr: 'drive', cres: 'crescent', cl: 'close', ctrl: 'central', nth: 'north', sth: 'south',
  bt: 'bukit', jln: 'jalan', lor: 'lorong', upp: 'upper', tg: 'tanjong', kg: 'kampong', pk: 'park', gdns: 'gardens', pl: 'place', ter: 'terrace',
  block: 'blk', amk: 'ang mo kio', tpy: 'toa payoh', cck: 'choa chu kang', je: 'jurong east', jw: 'jurong west', bm: 'bukit merah', sbw: 'sembawang',
  mbs: 'marina bay sands', gbtb: 'gardens by the bay', sg: '', singapore: '',
};
export const normalise = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').map((w) => SHORT[w] ?? w).join(' ').replace(/\s+/g, ' ').trim();

export interface Hit { kind: string; label: string; x: number; y: number; tile?: number; id?: number; ref?: number; score: number }
interface Row extends Hit { key: string }

/** Lower is better. Places people name most often come first. */
const WEIGHT: Record<string, number> = { a: 0, k: 1, m: 2, h: 5, l: 4, b: 6, s: 8, g: 8, w: 8, r: 9, p: 10 };
export const KIND_NAMES: Record<string, string> = { a: 'Town', k: 'Landmark', m: 'MRT/LRT', h: 'Neighbourhood', l: 'Shopping', b: 'HDB block', s: 'School', g: 'Park', w: 'Water', r: 'Street', p: 'Building' };

export class SearchIndex {
  private rows: Row[];
  constructor(index: Pick<Index, 'areas' | 'landmarks' | 'stations'>, entries: SearchEntry[]) {
    const row = (kind: string, label: string, x: number, y: number, extra: Partial<Hit> = {}, more = ''): Row => ({ kind, label, x, y, score: 0, key: normalise(`${label} ${more}`), ...extra });
    this.rows = [
      ...index.areas.map((a, ref) => row('a', a.name, a.x, a.y, { ref })),
      ...index.landmarks.map((l, ref) => row('k', l.name, l.x, l.y, { ref })),
      ...index.stations.filter((s) => s.open).map((s) => row('m', s.name, s.x, s.y, { ref: index.stations.indexOf(s) }, `${s.codes.join(' ')} mrt station`)),
      ...entries.map(([k, l, x, y, tile, id, postcode]) => row(k, l, x, y, { tile, id }, postcode)),
    ];
  }

  find(query: string, limit = 8): Hit[] {
    const q = normalise(query);
    if (!q) return [];
    const words = q.split(' '), out: Hit[] = [];
    for (const r of this.rows) {
      const parts = r.key.split(' ');
      let score = WEIGHT[r.kind] ?? 10, ok = true;
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        // Numbers must match exactly unless still being typed, so "12" does not bury block 12 under 120
        const at = parts.findIndex((p) => p === w), pre = at < 0 ? parts.findIndex((p) => p.startsWith(w)) : at;
        if (pre < 0 || (at < 0 && /^\d/.test(w) && i < words.length - 1)) { ok = false; break; }
        score += (at < 0 ? 3 : 0) + Math.min(pre, 6) * 0.6;
      }
      if (!ok) continue;
      if (r.key === q) score -= 8; else if (r.key.startsWith(q)) score -= 3;
      out.push({ ...r, score: score + r.key.length * 0.03 });
    }
    return out.sort((a, b) => a.score - b.score || a.label.localeCompare(b.label, 'en', { numeric: true })).slice(0, limit);
  }
}
