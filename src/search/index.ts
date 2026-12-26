import type { Index, SearchEntry } from '../data/schema';

const SHORT: Record<string, string> = {
  ave: 'avenue', av: 'avenue', st: 'street', rd: 'road', dr: 'drive', cres: 'crescent', cl: 'close', ctrl: 'central', nth: 'north', sth: 'south',
  bt: 'bukit', jln: 'jalan', lor: 'lorong', upp: 'upper', tg: 'tanjong', kg: 'kampong', pk: 'park', gdns: 'gardens', pl: 'place', ter: 'terrace',
  blvd: 'boulevard', ln: 'lane', lk: 'link', hts: 'heights', sq: 'square', gdn: 'garden', cir: 'circle', ind: 'industrial', mt: 'mount', saint: 'st',
  block: 'blk', amk: 'ang mo kio', tpy: 'toa payoh', cck: 'choa chu kang', je: 'jurong east', jw: 'jurong west', bm: 'bukit merah', sbw: 'sembawang',
  mbs: 'marina bay sands', gbtb: 'gardens by the bay', sg: '', singapore: '',
};
export const normalise = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .split(' ').map((w) => SHORT[w] ?? w).join(' ').replace(/\s+/g, ' ').trim();

export interface Hit { kind: string; label: string; x: number; y: number; tile?: number; id?: number; ref?: number; score: number; /** What kind of place, where the kind alone says little. */ note?: string }
interface Row extends Hit { key: string; parts: string[] }
/** What pipeline/addresses.py writes. */
export interface Addresses { streets: string[]; /** Street, number, x, y, postal code. */ addresses: [number, string, number, number, string?][]; kinds: string[]; /** Name, kind, x, y. */ places: [string, number, number, number][] }

/** Lower is better. Places people name most often come first. */
const WEIGHT: Record<string, number> = { a: 0, k: 1, m: 2, h: 5, l: 4, b: 6, s: 8, g: 8, w: 8, r: 9, p: 10, x: 7, o: 11 };
export const KIND_NAMES: Record<string, string> = { a: 'Town', k: 'Landmark', m: 'MRT/LRT', h: 'Neighbourhood', l: 'Shopping', b: 'HDB block', s: 'School', g: 'Park', w: 'Water', r: 'Street', p: 'Building', x: 'Address', o: 'Place' };

export class SearchIndex {
  private rows: Row[];
  constructor(index: Pick<Index, 'areas' | 'landmarks' | 'stations'>, entries: SearchEntry[], more?: Addresses) {
    const row = (kind: string, label: string, x: number, y: number, extra: Partial<Hit> = {}, more = ''): Row => { const key = normalise(`${label} ${more}`); return { kind, label, x, y, score: 0, key, parts: key.split(' '), ...extra }; };
    this.rows = [
      ...index.areas.map((a, ref) => row('a', a.name, a.x, a.y, { ref })),
      ...index.landmarks.map((l, ref) => row('k', l.name, l.x, l.y, { ref })),
      ...index.stations.filter((s) => s.open).map((s) => row('m', s.name, s.x, s.y, { ref: index.stations.indexOf(s) }, `${s.codes.join(' ')} mrt station`)),
      ...entries.map(([k, l, x, y, tile, id, postcode]) => row(k, l, x, y, { tile, id }, postcode)),
      ...(more?.addresses ?? []).map(([s, n, x, y, code]) => row('x', `${n} ${more!.streets[s]}`, x, y, code ? { note: `Singapore ${code}` } : {}, code)),
      ...(more?.places ?? []).map(([name, k, x, y]) => row('o', name, x, y, { note: more!.kinds[k] })),
    ];
  }

  find(query: string, limit = 8): Hit[] {
    // Nobody lives in the search box: leave out the unit, and the S before a postal code
    const q = normalise(query.replace(/#\s*[\w-]+/g, ' ').replace(/\b(?:s|singapore)\s*\(?(\d{6})\)?/gi, ' $1'));
    if (!q) return [];
    const words = q.split(' ');
    let out = this.match(q, words, (p, w) => p.startsWith(w));
    // A postal code says it all, and the rest of an address may be spelled in many ways
    const code = words.find((w) => /^\d{6}$/.test(w));
    if (!out.length && code) out = this.match(code, [code], (p, w) => p === w);
    // Nothing: allow a slip of the finger in the longer words
    if (!out.length && q.length > 3) out = this.match(q, words, (p, w) => p.startsWith(w) || (w.length > 3 && !/^\d/.test(w) && slip(p, w)));
    out.sort((a, b) => a.score - b.score || a.label.localeCompare(b.label, 'en', { numeric: true }));
    // The same place under the same name, from several sources, once
    const list: Hit[] = [];
    for (const h of out) {
      if (!list.some((o) => normalise(o.label) === normalise(h.label) && Math.hypot(o.x - h.x, o.y - h.y) < 700)) list.push(h);
      if (list.length === limit) break;
    }
    return list;
  }
  private match(q: string, words: string[], like: (part: string, word: string) => boolean): Hit[] {
    const out: Hit[] = [];
    for (const r of this.rows) {
      const { parts, key, ...hit } = r;
      let score = WEIGHT[r.kind] ?? 10, ok = true;
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        // Numbers must match exactly unless still being typed, so "12" does not bury block 12 under 120
        const at = parts.indexOf(w), pre = at < 0 ? parts.findIndex((p) => like(p, w)) : at;
        if (pre < 0 || (at < 0 && /^\d/.test(w) && i < words.length - 1)) { ok = false; break; }
        score += (at < 0 ? 3 : 0) + Math.min(pre, 6) * 0.6;
      }
      if (!ok) continue;
      if (key === q) score -= 8; else if (key.startsWith(q)) score -= 3;
      out.push({ ...hit, score: score + key.length * 0.03 });
    }
    return out;
  }
}

/** Is a word one slip away from the beginning of another: a letter too many, too few, wrong, or two swapped? */
export function slip(part: string, word: string) {
  let i = 0;
  while (i < word.length && part[i] === word[i]) i++;
  if (i === 0) return false;
  const rest = word.slice(i), on = (p: string, w: string) => p.startsWith(w);
  return on(part.slice(i + 1), rest.slice(1)) || on(part.slice(i + 1), rest) || on(part.slice(i), rest.slice(1)) || (rest.length > 1 && part[i] === rest[1] && part[i + 1] === rest[0] && on(part.slice(i + 2), rest.slice(2)));
}
