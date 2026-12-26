import type { Index } from '../data/schema';
import type { Hit } from './index';

/**
 * Finds places without ever holding up the picture: matching runs in a worker of its own. The lists are fetched when the
 * search box is first used.
 */
export class Finder {
  private worker?: Worker; private count = 0;
  private waiting = new Map<number, (hits: Hit[] | null) => void>();
  constructor(private base: string, private index: Pick<Index, 'areas' | 'landmarks' | 'stations'>) {}

  /** Starts loading, if that has not happened yet. */
  open() {
    if (this.worker) return this.worker;
    const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    const { areas, landmarks, stations } = this.index;
    w.onmessage = (e: MessageEvent<{ id: number; hits: Hit[] | null }>) => { this.waiting.get(e.data.id)?.(e.data.hits); this.waiting.delete(e.data.id); };
    // Its file may be gone after an update. The next letter tries again
    w.onerror = () => { w.terminate(); this.worker = undefined; for (const f of this.waiting.values()) f(null); this.waiting.clear(); };
    w.postMessage({ base: new URL(this.base, location.href).href, index: { areas: areas.map(({ name, x, y }) => ({ name, x, y })), landmarks: landmarks.map(({ name, x, y }) => ({ name, x, y })), stations } });
    return w;
  }
  /** The best matches, or null when the lists did not load. */
  find(q: string, limit = 8): Promise<Hit[] | null> {
    const w = this.open(), id = ++this.count;
    return new Promise((done) => { this.waiting.set(id, done); w.postMessage({ id, q, limit }); });
  }
  dispose() { this.worker?.terminate(); this.worker = undefined; }
}
