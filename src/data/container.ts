import type { Sections } from './schema';
import { get } from './version';

const TYPES = { u1: Uint8Array, u2: Uint16Array, i2: Int16Array, u4: Uint32Array, i4: Int32Array, f4: Float32Array };

/** Reads the container written by pipeline/container.py, after gunzip. */
export function parseContainer(buf: ArrayBuffer): Sections {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const out: Sections = {};
  for (const [name, [type, offset, count]] of Object.entries<[keyof typeof TYPES, number, number]>(head.sections)) {
    out[name] = new TYPES[type](buf, 4 + n + offset, count);
  }
  return out;
}

export async function loadContainer(url: string): Promise<Sections> {
  const res = await get(url);
  if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Some servers label .bin gzip and the browser has already unpacked it
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return parseContainer(bytes.buffer);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return parseContainer(await new Response(stream).arrayBuffer());
}
