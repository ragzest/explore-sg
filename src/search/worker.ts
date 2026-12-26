/// <reference lib="webworker" />
import { get } from '../data/version';
import { SearchIndex, type Addresses } from './index';
import type { Index, SearchEntry } from '../data/schema';

export type Ask = { base: string; index: Pick<Index, 'areas' | 'landmarks' | 'stations'> } | { id: number; q: string; limit: number };

let ready: Promise<SearchIndex> | undefined, last: Extract<Ask, { base: string }>;
const json = async (url: string) => { const r = await get(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r.json(); };
const load = () => (ready ??= Promise.all([json(`${last.base}search.json`) as Promise<SearchEntry[]>, (json(`${last.base}addresses.json`) as Promise<Addresses>).catch(() => undefined)]).then(([rows, more]) => new SearchIndex(last.index, rows, more)).catch((e) => { ready = undefined; throw e; }));

self.onmessage = async (e: MessageEvent<Ask>) => {
  const ask = e.data;
  if ('base' in ask) { last = ask; void load().catch(() => {}); return; }
  try { self.postMessage({ id: ask.id, hits: (await load()).find(ask.q, ask.limit) }); } catch { self.postMessage({ id: ask.id, hits: null }); }
};
