import * as THREE from 'three';
import { LINE_COLOURS, lineOfCode } from '../../data/schema';

const W = 512, H = 64, COLS = 2, ROWS = 16;

/** Station name boards, drawn when a station comes near. The board used longest ago makes room for a new one. */
export class Boards {
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private slots: number[] = [];
  constructor(private names: [string, string[]][]) {
    const c = document.createElement('canvas');
    c.width = W * COLS; c.height = H * ROWS;
    this.g = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8;
  }
  /** Where in the texture the board of station `i` is: left, bottom, right, top. */
  of(i: number): [number, number, number, number] {
    const has = this.slots.indexOf(i);
    let k = has;
    if (has < 0) {
      k = this.slots.length < COLS * ROWS ? this.slots.length : (this.oldest = (this.oldest + 1) % (COLS * ROWS));
      this.slots[k] = i; this.draw(k, i);
    }
    const x = k % COLS, y = Math.floor(k / COLS), e = 1 / (W * COLS);
    return [x / COLS + e, 1 - (y + 1) / ROWS + e, (x + 1) / COLS - e, 1 - y / ROWS - e];
  }
  private oldest = -1;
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
