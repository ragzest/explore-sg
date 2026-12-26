import { loadContainer } from '../../data/container';
import type { Sections } from '../../data/schema';
import { get } from '../../data/version';
import type { City, Manifest } from '../types';

export type Part = (id: string, key: string, name?: string) => Promise<Sections | null>;
/** Reads files of other parts of the city. Their manifests tell which tiles have one. */
export function parts(city: City): Part {
  const lists = new Map<string, Promise<Set<string>>>();
  return async (id, key, name = key) => {
    const base = new URL(`../${id}/`, city.url('x')).href;
    if (!lists.has(id)) lists.set(id, get(`${base}manifest.json`).then((r) => r.json()).then((m: Manifest) => new Set(m.tiles)).catch(() => new Set<string>()));
    return (await lists.get(id)!).has(key) ? loadContainer(`${base}${name}.bin`).catch(() => null) : null;
  };
}
