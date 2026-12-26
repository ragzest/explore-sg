// Writes data/raw/people/decks.json: the void decks of HDB blocks with their lift cores, columns and furniture, exactly as
// the app draws them. pipeline/voiddecks.py leads footpaths around these.
//   node tools/void-decks.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createServer } from 'vite';

const root = new URL('../', import.meta.url), pub = (p) => new URL(`public/data/${p}`, root);
const server = await createServer({ root: root.pathname, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const load = (p) => server.ssrLoadModule(p);
const { parseContainer } = await load('/src/data/container.ts'), { Terrain } = await load('/src/engine/terrain.ts'), { polygons } = await load('/src/engine/geometry.ts');
const { boxOf, columns, coresOf, footing, isHDB, runs, styleOf } = await load('/src/engine/solids.ts'), { estate, FURNITURE } = await load('/src/engine/estate.ts');
const read = (p) => { const b = gunzipSync(readFileSync(pub(p))); return parseContainer(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };

const land = new Terrain(read('terrain.bin')), out = [], cm = (v) => Math.round(v * 100) / 100;
// Metres around the middle that each piece of furniture takes up, with whoever sits there
const WIDE = { [FURNITURE.TABLE]: 1.2, [FURNITURE.BENCH]: 1, [FURNITURE.BICYCLES]: 1.3, [FURNITURE.BOARD]: 0.9, [FURNITURE.PLANTS]: 1.2, [FURNITURE.MACHINES]: 1, [FURNITURE.CHAIRS]: 1.7 };
JSON.parse(readFileSync(pub('index.json'), 'utf8')).tiles.forEach(([tx, ty], t) => {
  const s = read(`tiles/${t}.bin`), ox = (tx + 0.5) * 1500, oy = (ty + 0.5) * 1500, lay = (x, y) => land.at(x + ox, y + oy), { level } = footing(s, 0.1, lay), here = [];
  for (const { i, flat, ends } of polygons(s, 'b', 0.1)) {
    if (!isHDB(styleOf(s, i)) || s.b_base[i] || s.b_ground?.[i] || s.b_top[i] <= 120) continue;
    const n = ends[0], b = boxOf(flat, n), { w, d, at } = coresOf(b, flat, n), posts = [], r = runs(flat, 0, n);
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; columns([flat[j * 2], flat[j * 2 + 1]], [flat[k * 2], flat[k * 2 + 1]], r.len[j], 6.2, 3.8, posts); }
    const ring = Array.from({ length: n }, (_, k) => [cm(flat[k * 2] + ox), cm(flat[k * 2 + 1] + oy)]);
    here.push({ ring, floor: cm(level[i] + 0.14), angle: b.angle, x: cm(b.x + ox), y: cm(b.y + oy), w: cm(b.w), d: cm(b.d), core: [w, d], cores: at.map(([x, y]) => [cm(x + ox), cm(y + oy)]), posts: posts.map(([x, y]) => [cm(x + ox), cm(y + oy), 0.45]) });
  }
  if (!here.length) return;
  const stand = estate(s, 0.1, [], ox, oy, lay).stand;
  for (let k = 0; k < stand.length; k += 5) {
    const wide = WIDE[stand[k + 4]];
    if (!wide) continue;
    const x = cm(stand[k]), y = cm(-stand[k + 1]), near = here.filter((h) => Math.hypot(h.x - x, h.y - y) < h.w + h.d);
    for (const h of near) h.posts.push([x, y, wide]);
  }
  out.push(...here);
});
mkdirSync(new URL('data/raw/people/', root), { recursive: true });
writeFileSync(new URL('data/raw/people/decks.json', root), JSON.stringify(out));
console.log(`${out.length} void decks`);
await server.close();
process.exit(0);
