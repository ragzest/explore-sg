/// <reference lib="webworker" />
import { loadContainer } from '../data/container';
import { get } from '../data/version';
import { Tunnels } from '../travel/tunnels';
import { Planner, type Craft, type From, type Journey } from './planner';

export type Ask = { base: string; city: string } | { id: number; craft: Craft; from: From; to: { x: number; y: number; name: string } };
export type Answer = { id: number; journey: Journey | null } | { id: number; error: string };

let planner: Planner | undefined;
self.onmessage = async (e: MessageEvent<Ask>) => {
  const ask = e.data;
  if ('base' in ask) {
    const at = (p: string) => new URL(p.startsWith('../city/') ? ask.city + p.slice(8) : ask.base + p, self.location.origin).href;
    let holes: Promise<Tunnels | undefined> | undefined;
    planner = new Planner({
      bin: (p) => loadContainer(at(p)),
      json: async (p) => { const r = await get(at(p)); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); },
      // A journey still works without them, on the surface
      tunnels: () => (holes ??= loadContainer(at('../city/tunnels/roads.bin')).then((s) => new Tunnels(s), () => { holes = undefined; return undefined; })),
    });
    return;
  }
  let out: Answer;
  try { out = { id: ask.id, journey: await planner!.plan(ask.craft, ask.from, ask.to) }; } catch (err) { out = { id: ask.id, error: String(err) }; }
  self.postMessage(out);
};
