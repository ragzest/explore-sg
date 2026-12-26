import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseContainer } from '../../data/container';
import { Planner } from '../../nav/planner';
import { Tunnels } from '../../travel/tunnels';

const file = (p: string) => new URL(`../../../public/data/${p}`, import.meta.url);
const bin = (p: string) => { const b = gunzipSync(readFileSync(file(p))); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
/** The planner on the real files. */
export const planner = () => new Planner({
  bin: async (p) => { if (!existsSync(file(p))) throw new Error(p); return bin(p); },
  json: async (p) => JSON.parse(readFileSync(file(p), 'utf8')),
  tunnels: async () => new Tunnels(bin('../city/tunnels/roads.bin')),
});
