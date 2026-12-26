import * as THREE from 'three';
import { Batches, batched, type Held } from './batch';
import type { Mesh, Piece } from './geometry';
import { NEARER, SURFACE, U, own, patch } from './materials';
import { picture } from './picture';
import { RoadsideKit } from './roadside-layer';
import type { StreetTile } from './worker';

const SIDE = 64;
/** Which tiles have street surfaces on screen. The older ribbon roads step aside there. */
const mask = new THREE.DataTexture(new Uint8Array(SIDE * SIDE), SIDE, SIDE, THREE.RedFormat);
mask.needsUpdate = true;
U.uPaved.value = mask;

function surfaceMaterial() {
  return batched(patch(new THREE.MeshLambertMaterial({ depthWrite: false }), 'street-ground', {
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
      else if (k == 5) { float g = texture2D(uGrain, p / 1.7).r, rub = texture2D(uWear, p / 6.).r; near = vec3(.2, .066, .046) * (.55 + .9 * g) * (.8 + .45 * rub); far = uRoadCol[7]; }
      else { near = paving(p, away, k == 3); far = uRoadCol[7]; }
      diffuseColor.rgb = mix(far, near, uStreet);`,
    fragEnd: `outgoingLight += diffuseColor.rgb * LAMPLIGHT * uNight * uStreet * (int(vKind + .5) == 2 ? .35 : 1.);`,
  }));
}

/**
 * What years of traffic leave along a lane: tracks polished by the tyres, oil between them, skid marks, sealed patches where
 * somebody dug, and cracks. `u` is metres along the lane and `x` metres to its side. Invented: nobody maps the state of the asphalt.
 */
const WORN = /* glsl */ `
vec4 lay(vec4 under, vec3 c, float a){ float t = a + under.a * (1. - a); return t < .001 ? vec4(c, 0.) : vec4((c * a + under.rgb * under.a * (1. - a)) / t, t); }
float hair(float d, float half_, float px){ return (1. - smoothstep(half_, half_ + px, abs(d))) * min(1., half_ * 2.2 / px); }
vec4 used(vec2 p, float u, float x, float code, float away){
  float seed = mod(code, 128.), left = floor(code / 128.) - u;
  float px = max(.006, length(fwidth(p)) * .5), wide = texture2D(uWear, p / 47.).r, mid = texture2D(uWear, p.yx / 11.).r, fine = texture2D(uGrain, p / 1.3).r;
  float rim = 1. - smoothstep(1.1, 1.5, abs(x)), t = (abs(x) - .8) / .3, m = x / .3;
  vec4 c = vec4(vec3(.05), rim * exp(-t * t) * (.05 + .13 * smoothstep(.3, .75, wide)) * (.75 + .5 * fine));
  c = lay(c, vec3(.028), exp(-m * m) * smoothstep(.42, .75, mid) * .24);
  // Somebody braked hard here: a faint pair of tracks that comes and goes slowly, and ends before the lane does
  float id = floor(u / 37.), h = h21(vec2(id, seed + 2.)), q = u - (id + .5) * 37.;
  if (h < .16) { float far = 4. + 60. * h, w = x + q * q * (h - .15) * .012 - (h * 6. - 1.) * .3; c = lay(c, vec3(.018), (exp(-pow((w - .72) / .085, 2.)) + exp(-pow((w + .72) / .085, 2.))) * (1. - smoothstep(0., far, abs(q))) * smoothstep(0., 6., min(u, left)) * .3 * (.3 + fine)); }
  // A sealed patch
  id = floor(u / 23.); h = h21(vec2(id, seed + 5.)); q = u - (id + .5) * 23.;
  if (h < .2) {
    float k = h21(vec2(id + 9., seed)), jog = (vnoise(p * 1.7) - .5) * .025; vec2 size = vec2(1. + 7. * k * k, .45 + .85 * h21(vec2(seed, id))), e = abs(vec2(q, x - (k - .5) * 1.2)) - size + jog;
    float d = max(e.x, max(e.y, abs(x) - 1.45));
    c = lay(c, vec3(h < .11 ? .15 : .2) * (.4 + 1.2 * fine), (1. - smoothstep(-px - .03, px + .02, d)) * (.3 + .25 * mid));
    c = lay(c, vec3(.02), hair(d, .012, px) * .28 * smoothstep(.3, .6, mid));
  }
  // Cracks across the lane and along its edge, some of them filled with tar
  id = floor(u / 9.); h = h21(vec2(id, seed + 11.)); float old = smoothstep(.56, .72, vnoise(p * .035 + 7.));
  float run = u - (id + .3 + .4 * h) * 9. + (vnoise(vec2(x * 1.6, id + seed)) - .5) * 1.1 + (vnoise(vec2(x * 7., id)) - .5) * .16;
  c = lay(c, vec3(.022), hair(run, h > .85 ? .014 : .004, px) * step(.5, h) * old * (1. - smoothstep(.7, 1.5, abs(x + (h - .5) * 2.))) * .4);
  float side = x - 1.3 * (seed < 48. ? 1. : -1.) + (vnoise(vec2(u * .45, seed)) - .5) * .5 + (vnoise(vec2(u * 2.6, seed)) - .5) * .12;
  c = lay(c, vec3(.022), hair(side, .004 + .009 * step(.7, vnoise(vec2(u * .05, seed))), px) * old * smoothstep(.4, .55, vnoise(vec2(u * .11, seed + 3.))) * .4);
  c.a *= 1. - smoothstep(60., 135., away);
  return c;
}`;

/** Paint on the road. Thin lines are widened to about a pixel and faded by the same factor, so they never flicker. */
function paintMaterial(deck: boolean) {
  const m = new THREE.MeshLambertMaterial({ depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); // the picture itself stays solid
  return batched(own(patch(m, 'street-paint', {
    flat: true,
    vertPars: 'attribute vec2 aOff; attribute vec4 aRoad; uniform float uPx, uStreet; uniform vec2 uLay; varying vec4 vM; varying float vFade, vSide; flat varying float vTint;',
    vert: /* glsl */ `
      transformed.y *= uLift;
      float half_ = abs(aRoad.y), gone = distance((modelMatrix * vec4(transformed, 1.)).xyz, cameraPosition), wide = max(half_, .55 * uPx * gone);
      transformed.xz += aOff * wide;
      vec2 dash = vec2(mod(aRoad.z, 256.), floor(aRoad.z / 256.)) / 20.;
      vM = vec4(aRoad.x, dash, gone); vFade = min(1., half_ / wide * 1.15) * (1. - smoothstep(900., 1500., gone)); vTint = aRoad.w; vSide = aRoad.y;
      if (vTint > 5.5) { vM.y = aRoad.z; vM.z = 0.; vFade = gone < 140. ? uStreet : 0.; }`,
    vertEnd: NEARER.replace('(3. + .004 * L)', '(uLay.x + uLay.y * L)') + 'if (vFade <= 0.) gl_Position = vec4(0., 0., 2., 1.);',
    fragPars: `varying vec4 vM; varying float vFade, vSide; flat varying float vTint; uniform float uNight; ${SURFACE}${WORN}`,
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
      float worn = mix(1., smoothstep(.56, .9, rub), .72 * (1. - smoothstep(60., 200., vM.w)));
      vec3 col = vTint < .5 ? vec3(.72, .72, .69) : vTint < 1.5 ? vec3(.76, .47, .06) : vTint < 2.5 ? vec3(.55, .08, .06) : vTint < 3.5 ? vec3(.012) : vTint < 4.5 ? vec3(.29, .285, .27) * (.55 + .9 * texture2D(uGrain, p / 2.).r) : vec3(.12, .118, .115);
      // Tactile tiles, the only paint in steps of 30 cm: rows of domes, dull and dirty in between
      if (vM.z > .29 && vM.z < .31) { float dome = length(fract(vec2(vM.x, vSide) / .06) - .5); col = vec3(.62, .43, .1) * (.6 + .6 * texture2D(uGrain, p / 1.7).r) * mix(1., 1.25 - .5 * smoothstep(.2, .42, dome), 1. - smoothstep(5., 14., vM.w)); worn = max(worn, .92); }
      // The channel, 4, and its gratings, 3 and 5, only show from close by and do not wear off
      float solid = vTint > 2.5 ? uStreet * (1. - smoothstep(60., 125., vM.w)) * (vTint > 3.5 && vTint < 4.5 ? .75 : 1.) : worn * mix(.8, .95, uStreet);
      diffuseColor = vec4(col, on * vFade * solid);
      if (vTint > 5.5) { diffuseColor = used(vec2(p.x, -p.y), vM.x, vSide, floor(vM.y + .5), vM.w); diffuseColor.a *= vFade; gTar = uStreet; }`,
  }), { uLay: deck ? new THREE.Vector2(0.3, 0.0024) : new THREE.Vector2(3, 0.004) }));
}

const kerbMaterial = () => batched(patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'street-kerb', {
  vertPars: 'attribute float aRun; varying vec3 vAt; varying float vRun;',
  vert: 'transformed.y *= uLift; vAt = (modelMatrix * vec4(transformed, 1.)).xyz; vRun = aRun;',
  vertEnd: 'if (distance(vAt, cameraPosition) > 420.) gl_Position = vec4(0., 0., 2., 1.);',
  fragPars: `varying vec3 vAt; varying float vRun; uniform vec3 uRoadCol[8]; uniform float uNight; ${SURFACE}`,
  frag: /* glsl */ `
    float n = texture2D(uPaving, vAt.xz / 1.9 + vAt.y).r;
    vec3 stone = vec3(.56, .55, .52) * (.5 + 1. * n);
    if (vRun >= 0.) {
      // Blocks of .6 m, black and white in turn, that blend to grey where they get finer than a pixel
      float w = max(fwidth(vRun) / 1.2, 1e-4), t = abs(fract(vRun / 1.2) - .5) * 2., white = mix(clamp((t - .5) / (2. * w) + .5, 0., 1.), .5, smoothstep(.3, 1., w));
      float rub = smoothstep(.62, .9, texture2D(uGrain, vAt.xz / 1.3 + vAt.y).r * .6 + texture2D(uGrain, vAt.zx / 5.1).r * .55);
      stone = mix(mix(vec3(.035), vec3(.7, .7, .67), white) * (.7 + .6 * n), stone * .8, rub * .6);
    }
    diffuseColor.rgb = mix(uRoadCol[4] * .8, stone, uStreet);`,
  fragEnd: 'outgoingLight += diffuseColor.rgb * LAMPLIGHT * .6 * uNight * uStreet;',
}));

interface Tile { group: THREE.Group; held: { held: Held; at: THREE.Sphere; far: number }[]; clear(): void; used: number }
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
  private batches: Batches;

  constructor(private from: Source, private most: number) {
    this.batches = new Batches((o) => from.ready(o)); this.root.add(this.batches.root, this.kit.root);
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
    this.batches.follow(eye.x, eye.z);
    for (const t of this.tiles.values()) this.thin(t);
    this.kit.follow(eye, U.uNight.value > 0.02);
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
      const layers = new THREE.Group(), spots: { at: THREE.Sphere; far: number }[] = [];
      const lay = (parts: Piece[], material: THREE.Material, order: number, far: number) => {
        for (const c of parts) {
          const g = this.from.shape(c.mesh);
          g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...c.centre), c.radius + 60); // the land is stretched a little when drawn
          const o = new THREE.Mesh(g, material);
          o.renderOrder = order; o.receiveShadow = true;
          spots.push({ at: g.boundingSphere.clone().translate(new THREE.Vector3(x, 0, -y)), far });
          layers.add(o);
        }
      };
      lay(d.ground, this.mat.ground, -12.5, Infinity); lay(d.detail, this.mat.paint, -12.2, 130); lay(d.marks, this.mat.paint, -12, 900);
      lay(d.kerbs, this.mat.kerb, -9.5, 300); lay(d.deckMarks, this.mat.deckPaint, -7.5, 900);
      group.position.set(x, 0, -y); layers.position.copy(group.position);
      const clear = this.kit.build(d.roadside, group, group.position, lay);
      // The simple roads stay until these can be drawn
      await this.from.ready(group);
      const held = (await this.batches.take(layers)).map((h, i) => ({ held: h, ...spots[i] })), t: Tile = { group, held, clear, used: this.frame };
      this.root.add(group);
      this.tiles.set(key, t);
      this.mark(tx, ty, 255);
      this.thin(t);
    } catch { this.failed.add(key); } finally { this.loading.delete(key); }
  }
  /** Hides what is too small to see from the camera. */
  private thin({ group, held }: Tile) {
    const eye = this.eye, half = this.from.size / 2, night = U.uNight.value > 0.02;
    for (const o of group.children as THREE.Mesh[]) {
      const { far, dark } = o.userData, d = Math.hypot(Math.max(0, Math.abs(eye.x - group.position.x) - half), Math.max(0, Math.abs(eye.z - group.position.z) - half), eye.y);
      o.visible = d < far && (!dark || night);
    }
    for (const { held: h, at, far } of held) h.show(at.center.distanceTo(eye) - at.radius < far);
  }
  private drop(key: string) {
    const t = this.tiles.get(key)!, [tx, ty] = key.split('_').map(Number);
    this.root.remove(t.group);
    for (const { held } of t.held) held.remove();
    t.clear();
    for (const o of t.group.children) if (o instanceof THREE.InstancedMesh) o.dispose();
    for (const o of (t.group.userData.own ?? []) as { dispose(): void }[]) o.dispose();
    this.tiles.delete(key);
    this.mark(tx, ty, 0);
  }
  private mark(tx: number, ty: number, v: number) { (mask.image.data as Uint8Array)[(ty + SIDE / 2) * SIDE + tx + SIDE / 2] = v; mask.needsUpdate = true; }
  /** Hides the streets, and lets the ribbon roads know. */
  show(on: boolean) { this.root.visible = on; }
}
