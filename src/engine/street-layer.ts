import * as THREE from 'three';
import type { Chunk, Mesh } from './geometry';
import { CLOSER, NEARER, SURFACE, U, patch } from './materials';
import { picture } from './picture';
import { RoadsideKit } from './roadside-layer';
import type { StreetTile } from './worker';

const SIDE = 64;
/** Which tiles have street surfaces on screen. The older ribbon roads step aside there. */
const mask = new THREE.DataTexture(new Uint8Array(SIDE * SIDE), SIDE, SIDE, THREE.RedFormat);
mask.needsUpdate = true;
U.uPaved.value = mask;

function surfaceMaterial() {
  return patch(new THREE.MeshLambertMaterial({ depthWrite: false }), 'street-ground', {
    flat: true,
    vertPars: 'attribute float aKind; flat varying float vKind;',
    vert: 'transformed.y *= uLift; vKind = aKind;',
    vertEnd: NEARER,
    fragPars: `flat varying float vKind; uniform vec3 uRoadCol[8], uAreaCol[18]; uniform float uNight; ${SURFACE}`,
    frag: /* glsl */ `
      int k = int(vKind + .5);
      vec2 p = vec2(vGround.x, -vGround.y);
      float away = distance(cameraPosition.xz, vGround);
      vec3 near, far;
      if (k == 4) { near = asphalt(p, away); far = uRoadCol[4]; }
      else if (k == 2) { near = lawn(p, away); far = uAreaCol[4]; }
      else { near = paving(p, away, k == 3); far = uRoadCol[7]; }
      diffuseColor.rgb = mix(far, near, uStreet);`,
    fragEnd: `outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet * (int(vKind + .5) == 2 ? .35 : 1.);`,
  });
}

/** Paint on the road. Thin lines are widened to about a pixel and faded by the same factor, so they never flicker. */
function paintMaterial(deck: boolean) {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  return patch(m, `street-paint-${deck}`, {
    flat: true,
    vertPars: 'attribute vec2 aOff; attribute vec4 aRoad; uniform float uPx; varying vec4 vM; varying float vFade; flat varying float vTint;',
    vert: /* glsl */ `
      transformed.y *= uLift;
      float half_ = abs(aRoad.y), gone = distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition), wide = max(half_, .55 * uPx * gone);
      transformed.xz += aOff * wide;
      vec2 dash = vec2(mod(aRoad.z, 256.), floor(aRoad.z / 256.)) / 20.;
      vM = vec4(aRoad.x, dash, gone); vFade = min(1., half_ / wide * 1.15) * (1. - smoothstep(900., 1500., gone)); vTint = aRoad.w;`,
    vertEnd: (deck ? CLOSER.replace('(.15 + .0012 * L)', '(.3 + .0024 * L)') : NEARER) + 'if (vFade <= 0.) gl_Position = vec4(0., 0., 2., 1.);',
    fragPars: `varying vec4 vM; varying float vFade; flat varying float vTint; uniform float uNight; ${SURFACE}`,
    fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet;',
    frag: /* glsl */ `
      float on = 1.;
      if (vM.z > 0.) {
        float w = fwidth(vM.x) / vM.z, t = fract(vM.x / vM.z), d = vM.y / vM.z;
        on = mix(clamp(min(t, d - t) / max(w, 1e-4) + .5, 0., 1.), d, smoothstep(.35, 1., w));
      }
      // Tyres rub paint away in patches
      vec2 p = vGround;
      float rub = texture2D(uWear, p / 9.).r * .9 + texture2D(uGrain, p / 2.2).r * .8;
      float worn = mix(1., smoothstep(.55, .84, rub), .62 * (1. - smoothstep(60., 200., vM.w)));
      vec3 col = vTint < .5 ? vec3(.80, .80, .77) : vTint < 1.5 ? vec3(.80, .50, .06) : vTint < 2.5 ? vec3(.55, .08, .06) : vTint < 3.5 ? vec3(.012) : vTint < 4.5 ? vec3(.235, .23, .22) * (.55 + .9 * texture2D(uGrain, p / 2.).r) : vec3(.12, .118, .115);
      // The channel, 4, and its gratings, 3 and 5, only show from close by and do not wear off
      float solid = vTint > 2.5 ? uStreet * (1. - smoothstep(60., 125., vM.w)) * (vTint > 3.5 && vTint < 4.5 ? .75 : 1.) : worn * mix(.8, .95, uStreet);
      diffuseColor = vec4(col, on * vFade * solid);`,
  });
}

const kerbMaterial = () => patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'street-kerb', {
  vertPars: 'varying vec3 vAt;',
  vert: 'transformed.y *= uLift; vAt = (modelMatrix * vec4(transformed, 1.)).xyz;',
  vertEnd: 'if (distance(vAt, cameraPosition) > 420.) gl_Position = vec4(0., 0., 2., 1.);',
  fragPars: `varying vec3 vAt; uniform vec3 uRoadCol[8]; uniform float uNight; ${SURFACE}`,
  frag: /* glsl */ `
    float n = texture2D(uPaving, vAt.xz / 1.9 + vAt.y).r;
    diffuseColor.rgb = mix(uRoadCol[4] * .8, vec3(.56, .55, .52) * (.5 + 1. * n), uStreet);`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * .6 * uNight * uStreet;',
});

interface Tile { group: THREE.Group; used: number }
interface Source { load(url: string, x: number, y: number): Promise<StreetTile>; url(path: string): string; shape(m: Mesh): THREE.BufferGeometry; size: number; ready(o: THREE.Object3D): Promise<void> }

/** Road surface, kerbs, footpaths and markings around the camera. They stream apart from the buildings, over a shorter range. */
export class StreetLayer {
  readonly root = new THREE.Group();
  private tiles = new Map<string, Tile>();
  private loading = new Set<string>();
  private have = new Set<string>();
  private failed = new Set<string>();
  private mat = { ground: surfaceMaterial(), kerb: kerbMaterial(), paint: paintMaterial(false), deckPaint: paintMaterial(true) };
  private kit = new RoadsideKit();
  private frame = 0;
  private eye = new THREE.Vector3();

  constructor(private from: Source, private most: number) {
    for (const [u, name] of [[U.uGrain, 'asphalt'], [U.uWear, 'wear'], [U.uPaving, 'paving'], [U.uGrass, 'grass']] as const) {
      void picture(new URL(`../textures/${name}.webp`, from.url('')).href).then((t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = most > 4 ? 8 : 4; t.minFilter = THREE.LinearMipmapLinearFilter;
        u.value = t;
      }, () => console.warn(`The ${name} texture did not load`));
    }
    void fetch(from.url('streets/index.json')).then((r) => r.json()).then((l: string[]) => { this.have = new Set(l); }).catch(() => {});
  }
  /** True once a tile draws its own streets, so the ribbon roads there are not needed. */
  has(tx: number, ty: number) { return this.tiles.has(`${tx}_${ty}`); }
  get busy() { return this.loading.size > 0; }

  /** Loads the tiles nearest to a scene position. `reach` is how far out they matter, in metres. */
  stream(x: number, y: number, reach: number, eye: THREE.Vector3) {
    this.eye.copy(eye);
    for (const t of this.tiles.values()) this.thin(t.group);
    const s = this.from.size, want: { key: string; tx: number; ty: number; d: number }[] = [];
    this.frame++;
    if (reach > 0) for (let tx = Math.floor((x - reach) / s); tx <= Math.floor((x + reach) / s); tx++) for (let ty = Math.floor((y - reach) / s); ty <= Math.floor((y + reach) / s); ty++) {
      const key = `${tx}_${ty}`, d = Math.hypot(Math.max(0, tx * s - x, x - (tx + 1) * s), Math.max(0, ty * s - y, y - (ty + 1) * s));
      if (d < reach && this.have.has(key) && !this.failed.has(key)) want.push({ key, tx, ty, d });
    }
    want.sort((a, b) => a.d - b.d).length = Math.min(want.length, this.most);
    for (const { key, tx, ty } of want) {
      const t = this.tiles.get(key);
      if (t) t.used = this.frame; else if (this.loading.size < 2 && !this.loading.has(key)) void this.load(key, tx, ty);
    }
    const spare = [...this.tiles].filter(([, t]) => t.used !== this.frame).sort((a, b) => b[1].used - a[1].used);
    for (const [key] of spare.slice(reach > 0 ? 3 : 0)) this.drop(key);
    return want.filter((w) => !this.tiles.has(w.key)).length;
  }

  private async load(key: string, tx: number, ty: number) {
    this.loading.add(key);
    const s = this.from.size, x = (tx + 0.5) * s, y = (ty + 0.5) * s;
    try {
      const d = await this.from.load(this.from.url(`streets/${key}.bin`), x, y), group = new THREE.Group();
      const lay = ({ mesh, parts }: { mesh: Mesh; parts: Chunk[] }, material: THREE.Material, order: number, far: number) => {
        if (!parts.length) return;
        const whole = this.from.shape(mesh);
        for (const c of parts) {
          const g = new THREE.BufferGeometry();
          for (const [k, a] of Object.entries(whole.attributes)) g.setAttribute(k, a);
          g.setIndex(new THREE.BufferAttribute(c.index, 1));
          g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...c.centre), c.radius + 60); // the land is stretched a little when drawn
          const o = new THREE.Mesh(g, material);
          o.renderOrder = order; o.receiveShadow = true; o.userData.far = far;
          group.add(o);
        }
      };
      lay(d.ground, this.mat.ground, -12.5, Infinity); lay(d.detail, this.mat.paint, -12.2, 130); lay(d.marks, this.mat.paint, -12, 900);
      lay(d.kerbs, this.mat.kerb, -9.5, 300); lay(d.deckMarks, this.mat.deckPaint, -7.5, 900);
      this.kit.build(d.roadside, group, lay, s);
      group.position.set(x, 0, -y);
      // The simple roads stay until these can be drawn
      await this.from.ready(group);
      this.root.add(group);
      this.tiles.set(key, { group, used: this.frame });
      this.mark(tx, ty, 255);
      this.thin(group);
    } catch { this.failed.add(key); } finally { this.loading.delete(key); }
  }
  /** Hides what is too small to see from the camera. */
  private thin(group: THREE.Group) {
    const eye = this.eye, c = new THREE.Vector3(), half = this.from.size / 2, night = U.uNight.value > 0.02;
    for (const o of group.children as THREE.Mesh[]) {
      const { far, dark } = o.userData, tile = o instanceof THREE.InstancedMesh, s = o.geometry.boundingSphere;
      const d = tile || !s ? Math.hypot(Math.max(0, Math.abs(eye.x - group.position.x) - half), Math.max(0, Math.abs(eye.z - group.position.z) - half), eye.y) : c.copy(s.center).add(group.position).distanceTo(eye) - s.radius;
      o.visible = d < far && (!dark || night);
    }
  }
  private drop(key: string) {
    const t = this.tiles.get(key)!, [tx, ty] = key.split('_').map(Number);
    this.root.remove(t.group);
    for (const o of t.group.children) if (o instanceof THREE.InstancedMesh) o.dispose(); else (o as THREE.Mesh).geometry.dispose();
    for (const o of (t.group.userData.own ?? []) as { dispose(): void }[]) o.dispose();
    this.tiles.delete(key);
    this.mark(tx, ty, 0);
  }
  private mark(tx: number, ty: number, v: number) { (mask.image.data as Uint8Array)[(ty + SIDE / 2) * SIDE + tx + SIDE / 2] = v; mask.needsUpdate = true; }
  /** Hides the streets, and lets the ribbon roads know. */
  show(on: boolean) { this.root.visible = on; }
}
