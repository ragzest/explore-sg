import * as THREE from 'three';
import { LINE_COLOURS, lineOfCode, type Index } from '../data/schema';

export type LabelKind = 'area' | 'mrt' | 'landmark';
interface Label { kind: LabelKind; el: HTMLElement; pos: THREE.Vector3; up: number; land: number; min: number; max: number; rank: number; w: number; h: number; on: boolean }

/** DOM labels: crisp text, cheap, and kept apart by a simple greedy pass. */
export class Labels {
  private list: Label[] = [];
  private shown: Record<LabelKind, boolean> = { area: true, mrt: true, landmark: true };
  /** Below 1 only nearby labels show, for street level. */
  reach = 1;
  private next = 0;
  private v = new THREE.Vector3();

  constructor(private root: HTMLElement, index: Index, land: (x: number, y: number) => number, onClick: (kind: LabelKind, i: number) => void) {
    const add = (kind: LabelKind, i: number, text: string, x: number, y: number, up: number, min: number, max: number, rank: number, chips?: string[]) => {
      const el = document.createElement('button');
      el.className = `label label-${kind}`;
      el.tabIndex = -1;
      for (const c of chips ?? []) {
        const s = document.createElement('i');
        s.textContent = c; s.style.background = LINE_COLOURS[lineOfCode(c)];
        el.append(s);
      }
      el.append(text);
      el.onclick = () => onClick(kind, i);
      root.append(el);
      this.list.push({ kind, el, pos: new THREE.Vector3(x, up, -y), up, land: land(x, y), min, max, rank, w: text.length * (kind === 'area' ? 8.4 : 6.8) + (chips?.length ?? 0) * 34 + 18, h: 24, on: false });
    };
    index.landmarks.forEach((l, i) => add('landmark', i, l.name, l.x, l.y, l.height + 18, 0, ['mbs', 'jewel', 'stadium'].includes(l.id) ? 20000 : 5200, 1));
    index.areas.forEach((a, i) => add('area', i, a.name, a.x, a.y, 90, 2600, a.blocks > 90 ? 70000 : a.blocks ? 30000 : 17000, 2 + 1 / (1 + a.blocks)));
    index.stations.forEach((s, i) => { if (s.open) add('mrt', i, s.name, s.x, s.y, 16, 0, 5200, 4, s.codes); });
  }
  show(kind: LabelKind, on: boolean) { this.shown[kind] = on; this.next = 0; }

  update(cam: THREE.PerspectiveCamera, w: number, h: number, now: number, lift: number) {
    const relayout = now > this.next;
    if (relayout) this.next = now + 180;
    // On the way, the street name stands at the top left and the search at the top right
    const boxes: number[][] = this.reach < 1 ? [[0, 0, 400, 145], [w - 320, 0, w, 72]] : [], order = relayout ? [...this.list].sort((a, b) => a.rank - b.rank) : this.list;
    for (const l of order) {
      if (!relayout && !l.on) continue;
      l.pos.y = l.up + l.land * lift;
      const d = cam.position.distanceTo(l.pos);
      let on = this.shown[l.kind] && d > l.min && d < (this.reach < 1 ? Math.min(l.max, 7000) * this.reach : l.max);
      if (on) {
        this.v.copy(l.pos).project(cam);
        on = this.v.z < 1 && Math.abs(this.v.x) < 1.05 && Math.abs(this.v.y) < 1;
      }
      const x = (this.v.x * 0.5 + 0.5) * w, y = (0.5 - this.v.y * 0.5) * h;
      if (on && relayout) {
        const b = [x - l.w / 2 - 4, y - l.h - 4, x + l.w / 2 + 4, y + 4];
        on = !boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
        if (on) boxes.push(b);
      }
      if (on !== l.on) { l.on = on; l.el.classList.toggle('on', on); }
      if (on) l.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
  dispose() { this.root.replaceChildren(); }
}
