import type { Craft, From, Journey } from './planner';
import type { Answer, Ask } from './worker';

/** Plans journeys in a worker, so that the picture never waits for one. */
export class Navigator {
  private worker?: Worker; private count = 0;
  private waiting = new Map<number, { done(j: Journey | null): void; fail(e: Error): void }>();
  constructor(private base: string, private city: string) {}

  private open() {
    if (this.worker) return this.worker;
    const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<Answer>) => { const a = e.data, p = this.waiting.get(a.id); this.waiting.delete(a.id); if ('error' in a) p?.fail(new Error(a.error)); else p?.done(a.journey); };
    w.onerror = () => { w.terminate(); this.worker = undefined; for (const p of this.waiting.values()) p.fail(new Error('The route planner did not load')); this.waiting.clear(); };
    w.postMessage({ base: this.base, city: this.city } satisfies Ask);
    return w;
  }
  /** Null when no legal way exists. */
  plan(craft: Craft, from: From, to: { x: number; y: number; name: string }): Promise<Journey | null> {
    const w = this.open(), id = ++this.count;
    return new Promise((done, fail) => { this.waiting.set(id, { done, fail }); w.postMessage({ id, craft, from, to } satisfies Ask); });
  }
  dispose() { this.worker?.terminate(); this.worker = undefined; }
}
