import * as THREE from 'three';

/** What to point at in the city. Heights follow the ground, or the deck that the player is on. */
export interface Mark { x: number; y: number; colour: string; /** Metres tall. */ h: number; /** Radius of the ring. */ r: number; faint?: boolean }

const COLUMNS = 7, ARROWS = 14, GAP = 9;

/** White on nothing. The colour comes from the material, so all markers share the shader of the soft shade under every craft. */
function picture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const e = document.createElement('canvas');
  e.width = w; e.height = h;
  draw(e.getContext('2d')!);
  return new THREE.CanvasTexture(e);
}

/** Columns of light, rings on the ground and arrows along a route. */
export class Markers {
  readonly root = new THREE.Group();
  private light = picture(4, 128, (c) => { const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.55, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,.62)'); c.fillStyle = g; c.fillRect(0, 0, 4, 128); });
  private hoop = picture(128, 128, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 9; c.beginPath(); c.arc(64, 64, 56, 0, 7); c.stroke(); c.lineWidth = 3; c.globalAlpha = 0.6; c.beginPath(); c.arc(64, 64, 42, 0, 7); c.stroke(); });
  private arrow = picture(64, 64, (c) => { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(32, 6); c.lineTo(58, 40); c.lineTo(58, 58); c.lineTo(32, 32); c.lineTo(6, 58); c.lineTo(6, 40); c.closePath(); c.fill(); });
  private tube = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
  private card = new THREE.PlaneGeometry(1, 1);
  private flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private marks: { column: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }[] = [];
  private bubble: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; private foot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private arrows: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private rings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]; private torus: THREE.BufferGeometry;
  private time = 0;

  constructor(readonly at: (x: number, y: number) => number) {
    const paint = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
    const add = <G extends THREE.BufferGeometry>(g: G, map: THREE.Texture) => { const m = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(g, paint(map)); m.visible = false; m.renderOrder = 30; this.root.add(m); return m; };
    for (let i = 0; i < COLUMNS; i++) this.marks.push({ column: add(this.tube, this.light), ring: add(this.flat, this.hoop) });
    this.bubble = add(this.card, this.hoop); this.foot = add(this.flat, this.hoop); this.foot.scale.setScalar(1.1);
    const g = new THREE.BufferGeometry(), uv = [0, 0, 1, 0, 1, 1, 0, 1];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARROWS * 12), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ARROWS * 12).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(Array.from({ length: ARROWS }, () => uv).flat()), 2));
    g.setIndex(Array.from({ length: ARROWS }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => k + i * 4)).flat());
    this.arrows = add(g, this.arrow);
    this.arrows.frustumCulled = false;
    this.arrows.material.color.set('#ffd24a');
    // Every point takes its colour from the white rim of the picture
    const t = (this.torus = new THREE.TorusGeometry(1, 0.045, 10, 56)), white = t.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < white.count; i++) white.setXY(i, 0.5, 0.9375);
    this.rings = [0, 1].map(() => add(t, this.hoop));
  }

  /** `raise` is how far the player is above the ground, on a flyover for example. */
  show(marks: Mark[], near: { x: number; y: number }, raise: number, dt: number) {
    this.time += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.6);
    this.marks.forEach(({ column, ring }, i) => {
      const m = marks[i];
      column.visible = ring.visible = !!m;
      if (!m) return;
      const d = Math.hypot(m.x - near.x, m.y - near.y), y = this.at(m.x, m.y) + (d < 250 ? raise * Math.max(0, 1 - d / 250) : 0);
      // Seen from far away it stays a visible line, and close by one can look through it
      const w = Math.max(m.r * 0.18, Math.min(m.r * 1.4, d * 0.005));
      column.position.set(m.x, y, -m.y); column.scale.set(w, m.h, w);
      column.material.color.set(m.colour); column.material.opacity = (m.faint ? 0.4 : 0.95) * Math.min(1, 0.25 + d / 60);
      const r = m.r * (0.94 + pulse * 0.06);
      ring.position.set(m.x, y + 0.22, -m.y); ring.scale.set(r, 1, r); ring.visible = d < 700;
      ring.material.color.set(m.colour); ring.material.opacity = m.faint ? 0.35 : 0.9;
    });
  }

  /** Rings to fly through: the next one, and faintly the one after it. `turn` is the way through, in radians from north. */
  hoops(list: { x: number; y: number; z: number; turn: number }[], size: number) {
    this.rings.forEach((r, i) => {
      const g = list[i];
      r.visible = !!g;
      if (!g) return;
      const k = size * (i ? 0.92 : 1 + 0.025 * Math.sin(this.time * 2.6));
      r.position.set(g.x, g.z, -g.y); r.rotation.set(0, -g.turn, 0); r.scale.setScalar(k);
      r.material.color.set(i ? '#fff3cf' : '#ffc61a'); r.material.opacity = i ? 0.45 : 1;
    });
  }

  /** The picture of whoever one races against. */
  face(picture: THREE.Texture | null, colour: string) {
    if (this.bubble.material.map !== this.hoop) this.bubble.material.map?.dispose();
    this.bubble.material.map = picture ?? this.hoop; this.foot.material.color.set(colour);
  }
  /** Somebody's earlier ride: a ring on the road and a face above it. */
  ghost(at: { x: number; y: number; d: number; z?: number } | null, camera: THREE.Camera, raise: number, size: number) {
    this.bubble.visible = this.foot.visible = !!at;
    if (!at) return;
    const y = at.z ?? this.at(at.x, at.y) + (at.d < 250 ? raise * Math.max(0, 1 - at.d / 250) : 0), k = Math.max(1.1, Math.min(9, at.d * 0.045)) * size;
    this.foot.position.set(at.x, y + 0.2, -at.y); this.foot.scale.set(1.1 * size, 1, 1.1 * size);
    this.bubble.position.set(at.x, y + 1.9 * size + k / 2, -at.y); this.bubble.scale.set(k, k, k); this.bubble.quaternion.copy(camera.quaternion);
    this.bubble.material.opacity = Math.min(0.95, at.d / 9);
  }

  /** Arrows on the way, from `s` metres along a line on. `air` gives heights above the sea, and then they are as large as a helicopter needs. */
  lead(line: ArrayLike<number> | null, along: Float32Array | null, s: number, raise: number, up?: ArrayLike<number>, air?: ArrayLike<number>) {
    this.arrows.visible = !!line;
    if (!line || !along) return;
    const p = this.arrows.geometry.getAttribute('position') as THREE.BufferAttribute, end = along[along.length - 1];
    const big = air ? 7 : 1, gap = GAP * (air ? 5 : 1);
    let k = 1;
    for (let i = 0; i < ARROWS; i++) {
      const at = (Math.floor(s / gap) + 1 + i) * gap + 3;
      while (k < along.length - 1 && along[k] < at) k++;
      const l = along[k] - along[k - 1] || 1, f = (at - along[k - 1]) / l, ax = line[k * 2 - 2], ay = line[k * 2 - 1], dx = (line[k * 2] - ax) / l, dy = (line[k * 2 + 1] - ay) / l;
      const x = ax + dx * f * l, y = ay + dy * f * l, on = at < end && at - s > 6 * big, lift = up && up[k] >= 0 ? up[k] : raise, w = on ? 0.6 * big : 0, h = on ? 0.75 * big : 0, z = air ? air[k - 1] + (air[k] - air[k - 1]) * f : 0;
      const put = (n: number, side: number, ahead: number) => { const qx = x + dy * side * w + dx * ahead * h, qy = y - dx * side * w + dy * ahead * h; p.setXYZ(i * 4 + n, qx, air ? z : this.at(qx, qy) + lift + 0.16, -qy); };
      put(0, -1, -1); put(1, 1, -1); put(2, 1, 1); put(3, -1, 1);
    }
    p.needsUpdate = true;
  }

  dispose() {
    this.face(null, '#fff'); this.card.dispose();
    for (const m of this.root.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) m.material.dispose();
    this.arrows.geometry.dispose(); this.torus.dispose(); this.tube.dispose(); this.flat.dispose(); this.light.dispose(); this.hoop.dispose(); this.arrow.dispose();
  }
}
