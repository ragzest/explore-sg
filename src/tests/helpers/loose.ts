import type * as THREE from 'three';

/** Parts of a shape that touch nothing else: a cloud of points on its surface, joined where they lie within a few centimetres. Largest first. */
export function pieces(g: THREE.BufferGeometry, cell = 0.03) {
  const p = g.getAttribute('position'), ix = g.index, n = ix ? ix.count : p.count, cells = new Set<number>(), N = 1024, H = N / 2;
  const key = (x: number, y: number, z: number) => ((x + H) * N + y + H) * N + z + H, a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
  const at = (i: number, to: number[]) => { const k = ix ? ix.getX(i) : i; to[0] = p.getX(k) / cell; to[1] = p.getY(k) / cell; to[2] = p.getZ(k) / cell; }, long = (u: number[], v: number[]) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  for (let i = 0; i < n; i += 3) {
    at(i, a); at(i + 1, b); at(i + 2, c);
    const m = Math.max(1, Math.ceil(Math.max(long(a, b), long(b, c), long(c, a)) / 0.9));
    for (let j = 0; j <= m; j++) for (let k = 0; k <= m - j; k++) {
      const s = j / m, t = k / m, on = (d: number) => Math.floor(a[d] + (b[d] - a[d]) * s + (c[d] - a[d]) * t);
      cells.add(key(on(0), on(1), on(2)));
    }
  }
  const out: { size: number; low: number[]; high: number[] }[] = [], beside: number[] = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) beside.push((x * N + y) * N + z);
  for (const start of cells) {
    cells.delete(start);
    const todo = [start], piece = { size: 0, low: [H, H, H], high: [-H, -H, -H] };
    for (let q = todo.pop(); q !== undefined; q = todo.pop()) {
      piece.size++;
      [Math.floor(q / N / N) - H, (Math.floor(q / N) % N) - H, (q % N) - H].forEach((v, d) => { piece.low[d] = Math.min(piece.low[d], v); piece.high[d] = Math.max(piece.high[d], v); });
      for (const step of beside) if (cells.delete(q + step)) todo.push(q + step);
    }
    out.push({ size: piece.size, low: piece.low.map((v) => +(v * cell).toFixed(2)), high: piece.high.map((v) => +((v + 1) * cell).toFixed(2)) });
  }
  return out.sort((u, v) => v.size - u.size);
}
