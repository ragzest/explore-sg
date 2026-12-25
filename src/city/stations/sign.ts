import * as THREE from 'three';
import { LINE_COLOURS, lineOfCode } from '../../data/schema';

const W = 512, H = 64, COLS = 2, CELL = 64;
type Part = [left: number, bottom: number, right: number, top: number];

/** Station name boards, drawn when a station comes near. The board used longest ago makes room for a new one. Exit codes, black on yellow, sit below them. */
export class Boards {
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private slots: number[] = [];
  private oldest = -1;
  private high: number;
  constructor(private names: [string, string[]][], private rows = 16, codes: string[] = []) {
    const c = document.createElement('canvas'), across = (W * COLS) / CELL;
    c.width = W * COLS; c.height = this.high = H * rows + CELL * Math.ceil(codes.length / across);
    this.g = c.getContext('2d')!;
    codes.forEach((t, i) => {
      const { g } = this, x = (i % across) * CELL, y = H * rows + Math.floor(i / across) * CELL;
      g.fillStyle = '#f7c600'; g.fillRect(x, y, CELL, CELL);
      g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${t.length > 1 ? 36 : 50}px "Helvetica Neue", Arial, sans-serif`; g.fillText(t, x + CELL / 2, y + CELL / 2 + 3, CELL - 8);
    });
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
  }
  /** Where in the texture the board of station `i` is: left, bottom, right, top. */
  of(i: number): Part {
    let k = this.slots.indexOf(i);
    if (k < 0) {
      const n = COLS * this.rows;
      k = this.slots.length < n ? this.slots.length : (this.oldest = (this.oldest + 1) % n);
      this.slots[k] = i; this.draw(k, i);
    }
    return this.part((k % COLS) * W, Math.floor(k / COLS) * H, W, H);
  }
  /** Where exit code `i` is. */
  code(i: number): Part { const across = (W * COLS) / CELL; return this.part((i % across) * CELL, H * this.rows + Math.floor(i / across) * CELL, CELL, CELL); }
  private part(x: number, y: number, w: number, h: number): Part { return [(x + 1) / (W * COLS), 1 - (y + h - 1) / this.high, (x + w - 1) / (W * COLS), 1 - (y + 1) / this.high]; }
  private draw(k: number, i: number) {
    const { g } = this, x = (k % COLS) * W, y = Math.floor(k / COLS) * H, [name, codes] = this.names[i];
    g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip();
    g.fillStyle = '#22282b'; g.fillRect(x, y, W, H);
    g.textBaseline = 'middle'; g.textAlign = 'center';
    let at = x + 12;
    g.font = '700 28px "Helvetica Neue", Arial, sans-serif';
    for (const c of codes) {
      const w = g.measureText(c).width + 22;
      g.fillStyle = LINE_COLOURS[lineOfCode(c === 'STC' ? 'ST' : c === 'PTC' ? 'PT' : c)]; g.beginPath(); g.roundRect(at, y + 12, w, 40, 8); g.fill();
      g.fillStyle = '#fff'; g.fillText(c, at + w / 2, y + 33);
      at += w + 8;
    }
    g.font = '600 38px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#fff';
    g.fillText(name, at + 6, y + 34, x + W - at - 16);
    g.restore();
    this.texture.needsUpdate = true;
  }
}
