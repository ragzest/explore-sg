import * as THREE from 'three';
import { GARAGE, vehicleModel, type VehicleId } from '../travel/garage';
import { buildBoat } from '../travel/modes/boats';
import type { BoatKind } from '../data/waters';

/** The floor: a round stage of Peranakan tiles on jade. */
function tiles() {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, S = 128;
  c.width = c.height = S; x.fillStyle = '#12695c'; x.fillRect(0, 0, S, S);
  const petal = (cx: number, cy: number, a: number) => { x.save(); x.translate(cx, cy); x.rotate(a); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(22, -28, 0, -58); x.quadraticCurveTo(-22, -28, 0, 0); x.fill(); x.restore(); };
  x.fillStyle = '#e58a9c'; for (let i = 0; i < 4; i++) petal(64, 64, (i * Math.PI) / 2);
  x.fillStyle = '#f2ead6'; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc((i % 2) * S, (i >> 1) * S, 26, 0, 7); x.fill(); }
  x.fillStyle = '#e9b93a'; x.save(); x.translate(64, 64); x.rotate(Math.PI / 4); x.fillRect(-9, -9, 18, 18); x.restore();
  x.strokeStyle = '#0c4a41'; x.lineWidth = 2; x.strokeRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** The garage: one vehicle on a turning stage. It has the same kinds of lamps as the city, so that nothing needs a new shader. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  /** Asks the engine for new shadows. */
  fresh = true;
  private table = new THREE.Group(); private sun = new THREE.DirectionalLight('#fff3dc', 3.4); private shown: THREE.Object3D | null = null; private id = ''; private size = 5; private want = 5;
  private yaw = 0.7; private pitch = 0.2; private spin = 0; private idle = 9; private zoom = 1; private grab: { x: number; y: number } | null = null; private off: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    this.scene.background = new THREE.Color('#0d4a42'); this.scene.fog = new THREE.Fog('#0d4a42', 16, 60);
    const s = this.sun, c = s.shadow.camera;
    s.position.set(6, 11, 5); s.castShadow = true; s.shadow.mapSize.setScalar(2048); s.shadow.radius = 2.5; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02;
    c.left = c.bottom = -9; c.right = c.top = 9; c.near = 1; c.far = 30;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(80, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#12594f' }));
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.1, 96), new THREE.MeshLambertMaterial({ map: tiles() })), rim = new THREE.Mesh(new THREE.CylinderGeometry(1.035, 1.045, 0.12, 96), new THREE.MeshLambertMaterial({ color: '#e9b93a' }));
    floor.position.y = -0.17; top.position.y = -0.05; rim.position.y = -0.066;
    for (const o of [floor, top, rim]) o.receiveShadow = true;
    this.table.add(top, rim);
    // Far away everything has the colour of the fog, so the room has no edge
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(70, 70, 140, 32, 1, true).scale(-1, 1, 1), floor.material);
    this.scene.add(wall, new THREE.HemisphereLight('#fff8ea', '#2d6b5f', 1.9), s, s.target, floor, this.table);
    const down = (e: PointerEvent) => { this.grab = { x: e.clientX, y: e.clientY }; this.spin = 0; }, up = () => { this.grab = null; this.idle = 0; };
    const move = (e: PointerEvent) => { if (!this.grab) return; const dx = e.clientX - this.grab.x; this.yaw -= dx * 0.008; this.spin = -dx * 0.3; this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - this.grab.y) * 0.005, 0.03, 1.1); this.grab = { x: e.clientX, y: e.clientY }; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(e.deltaY * 0.001), 0.6, 1.5); };
    const pad = document.querySelector<HTMLElement>('.g-turn') ?? canvas;
    pad.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); pad.addEventListener('wheel', wheel, { passive: false });
    this.off = () => { pad.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); pad.removeEventListener('wheel', wheel); };
  }
  /** Puts a vehicle on the stage, or paints the one that stands there. */
  show(id: string, colour?: string) {
    if (id === this.id) { if (colour && this.shown?.userData.paint) this.shown.userData.paint(colour); else if (colour) this.put(id, colour); return; }
    this.put(id, colour);
  }
  private put(id: string, colour?: string) {
    this.clear(); this.id = id;
    const car = id in GARAGE, o = car ? vehicleModel(id as VehicleId, colour, 2) : buildBoat(id as BoatKind).root;
    o.traverse((q) => { if (q instanceof THREE.Mesh) q.castShadow = true; });
    this.scene.add((this.shown = o));
    const box = new THREE.Box3().setFromObject(o), d = box.getSize(new THREE.Vector3());
    o.position.y = car ? 0 : -box.min.y;
    this.want = Math.max(d.z, d.x, d.y * 1.3);
    const r = Math.max(d.z, d.x) * 0.62;
    for (const m of this.table.children) m.scale.set(r, 1, r);
    this.fresh = true;
  }
  /** Turns slowly until somebody takes hold of it. The free part of the picture is left of the panel. */
  tick(dt: number) {
    this.idle += dt;
    if (!this.grab) { this.yaw += (this.spin + (this.idle > 2.5 && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.22 : 0)) * dt; this.spin *= Math.exp(-dt * 4); }
    this.size += (this.want - this.size) * Math.min(1, dt * 6);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, c = this.camera, phone = w < 860, far = this.size * this.zoom * (phone ? 3.9 * Math.max(1, (0.62 * h) / w) : 2.6 * Math.max(1, (1.1 * h) / (w - 370))), y = this.size * 0.13;
    // The haze begins behind the vehicle, however far back the camera has to stand for a boat
    const fog = this.scene.fog as THREE.Fog;
    fog.near = Math.max(16, far + this.size); fog.far = Math.max(60, far + 60);
    c.aspect = w / h; c.updateProjectionMatrix();
    c.position.set(Math.sin(this.yaw) * Math.cos(this.pitch) * far, y + Math.sin(this.pitch) * far, -Math.cos(this.yaw) * Math.cos(this.pitch) * far); c.lookAt(0, y, 0);
    c.setViewOffset(w, h, phone ? 0 : 175, phone ? h * 0.02 : -20, w, h);
  }
  private clear() {
    const o = this.shown;
    if (!o) return;
    this.scene.remove(o);
    if (o.userData.dispose) o.userData.dispose(); else o.traverse((q) => { if (q instanceof THREE.Mesh) q.geometry.dispose(); });
    this.shown = null;
  }
  dispose() { this.off(); this.clear(); this.sun.dispose(); this.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.MeshLambertMaterial).map?.dispose(); (o.material as THREE.Material).dispose(); } }); }
}
