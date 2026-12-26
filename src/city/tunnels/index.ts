import * as THREE from 'three';
import { patch } from '../../engine/materials';
import { HALL, HIGH, RAMP, TUNNEL, tunnels } from '../../travel/tunnels';
import { unpack } from '../blocks';
import type { Open, Spot } from '../types';
import { CHUNK, squares, type Batch, type Door } from './shape';

/**
 * Ramps, tunnels and halls below or inside what the map draws as solid. The ground cannot be cut and buildings have no
 * inside, so an opening is marked in the stencil, everything behind it is moved out of the way in the depth buffer, and
 * then the inside is drawn there. Bit 2 of the stencil belongs to this part, see docs/STANDARDS.md.
 */
const REACH = 750;
const BIT = { stencilWrite: true, stencilRef: 2, stencilFuncMask: 2, stencilWriteMask: 2 };
/** Ramps come straight after the ground, before anything that stands on it. Halls come after the buildings, and before the rider's own vehicle (20). */
const EARLY = -4, LATE = 15;

const HOLE = 'transformed.y += terra(position.xz).x * uLift;';
const hole = patch(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 'tunnel-hole', { vert: HOLE, vertEnd: 'gl_Position.z -= .0004 * gl_Position.w;' });
hole.setValues({ ...BIT, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
/** Moves what is behind the openings out of the way, or what is behind the whole picture. */
const wipe = (all: boolean) => new THREE.ShaderMaterial({ ...BIT, stencilFunc: all ? THREE.AlwaysStencilFunc : THREE.EqualStencilFunc, stencilZPass: THREE.ZeroStencilOp, colorWrite: false, depthFunc: THREE.AlwaysDepth,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' });

/** Concrete outside. Inside, asphalt with lane lines, light wall panels and two rows of lamps. Lit by itself: the sun does not reach in. */
const concrete = (cover: number) => patch(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), `tunnel-${cover}`, {
  vertPars: 'attribute vec4 aAt; varying vec4 vAt; varying vec3 vW;', vert: `transformed.y += terra(position.xz).x * uLift; vAt = aAt; vW = transformed;`,
  fragPars: 'varying vec4 vAt; varying vec3 vW; uniform float uNight; uniform vec3 uSunDir;',
  frag: /* glsl */ `{
    int kind = int(vAt.w + .5);
    float fine = 1. - smoothstep(.04, .5, fwidth(vAt.y)), grain = vnoise(vW.xz * 2.7 + vW.y * 3.1) * .6 + vnoise(vW.xz * 19. + vW.y * 13.) * .4 * fine, x = vAt.x, s = vAt.y;
    float day = mix(.78, .1, uNight);
    vec3 col = vec3(.52, .51, .48) * (.85 + .3 * grain);
    #define LINE(d, w) (1. - smoothstep(w, w + max(fwidth(d), .01), abs(d)))
    if (kind == 0) {
      col = vec3(.115, .118, .122) * (.75 + .5 * grain);
      ${cover === HALL ? 'if (vAt.z > 5.2) col = vec3(.2, .2, .195) * (.85 + .3 * grain); else col *= 1.5; // concrete in an interchange, asphalt where a street passes through' : `
      float edge = vAt.z - .5;
      col = mix(col, vec3(.72), LINE(abs(x) - edge, .07));
      if (vAt.z > 5.) { float n = floor(edge * 2. / 3.5), lane = edge * 2. / n, g = (x + edge) / lane, d = (fract(g + .5) - .5) * lane;
        if (g > .5 && g < n - .5) col = mix(col, vec3(.72), LINE(d, .07) * step(fract(s / 6.), .45)); }`}
    } else if (kind == 1) {
      col = vec3(${cover === HALL ? '.55, .55, .53' : '.16, .165, .17'}) * (.9 + .2 * grain);
    } else if (kind == 2) {
      float joint = fine * LINE((fract(s / ${cover === RAMP ? '6.' : '3.'}) - .5) * ${cover === RAMP ? '6.' : '3.'}, .025);
      ${cover === RAMP ? 'float streak = vnoise(vec2(s * 2.1, x * .25)); col *= 1. - .35 * smoothstep(.45, .8, streak);' : cover === TUNNEL
      ? 'if (x > .8 && x < 3.6) col = vec3(.70, .69, .62) * (.94 + .1 * grain); else if (x >= 3.6) col = vec3(.2, .205, .21); col = mix(col, vec3(.8, .55, .1), LINE(x - .72, .06));'
      : 'if (x > .5 && x < 2.9) col = mix(vec3(.16, .25, .27), vec3(.75, .77, .74), step(.93, fract(s / 3.)) + step(2.7, x)); else col = vec3(.66, .66, .62); if (x < .5) col *= .6;'}
      col *= 1. - .5 * joint;
    }
    float light = day;
    ${cover === RAMP ? 'light *= kind == 0 ? .95 : .62 + .38 * clamp(x / max(vAt.z, .1), 0., 1.); light += uNight * .1;' : `
    if (gl_FrontFacing || kind == 0) {
      // Pools of light under the lamps
      float lamp = abs(fract(s / 8.) - .5) * 2., row = abs(abs(x) - vAt.z * .5);
      light = ${cover === HALL ? '.72' : '.5'} + .16 * (1. - lamp);
      if (kind == 1) { light = .55; float on = step(lamp, .42) * LINE(row, .13); col = mix(col, vec3(${cover === HALL ? '1., .98, .92' : '1., .93, .8'}) * 2.2, on); }
      if (kind == 2) light *= .75 + .25 * smoothstep(0., 3., x);
    }
    if (kind == 3) { col = vec3(.52, .51, .48) * (.85 + .3 * grain); light = day + uNight * .12; if (x < .4) { col = mix(vec3(.05), vec3(.85, .6, .05), step(.5, fract((s + x) / 1.2))); } }`}
    diffuseColor.rgb = col * light;
  }`,
});

const full = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const open: Open = async (city) => {
  const root = new THREE.Group(), map = await tunnels(city.roads), doors: Door[] = [];
  const manifest = await (await fetch(city.url('manifest.json'))).json() as { tiles: string[] };
  for (const key of manifest.tiles) {
    const s = await city.load(`${key}.bin`), [x, y] = key.split('_').map(Number);
    for (const spots of unpack(s, x, y).values()) for (const p of spots as Spot[]) doors.push({ x: p.x, y: p.y, heading: p.heading, half: s.d_half[p.i] / 10, down: s.d_down[p.i] / 50, hall: p.kind === HALL });
  }
  const all = squares(map, doors), have = new Map<string, THREE.Group>();
  const solid = [RAMP, TUNNEL, HALL].map(concrete), screen = (m: THREE.Material, order: number) => { const o = new THREE.Mesh(full, m); o.frustumCulled = false; o.renderOrder = order; o.visible = false; root.add(o); return o; };
  const some = wipe(false), early = screen(some, EARLY + 0.1), late = screen(some, LATE + 0.1), whole = screen(wipe(true), LATE + 0.05);
  const inner: THREE.Mesh[] = [], hidden: THREE.Object3D[] = [];
  let scan = 0, sunk = false;

  const build = (key: string) => {
    const g = new THREE.Group(), q = all.build(key);
    const add = (pos: number[], at: number[] | null, m: THREE.Material, order: number) => {
      if (!pos.length) return null;
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (at) b.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 4));
      b.computeBoundingSphere(); b.boundingSphere!.radius += 160;
      const o = new THREE.Mesh(b, m);
      o.renderOrder = order; g.add(o);
      return o;
    };
    q.hole.forEach((pos, i) => add(pos, null, hole, i ? LATE : EARLY));
    q.solid.forEach((b: Batch, i) => { const o = add(b.pos, b.at, solid[i], i === HALL ? LATE + 0.2 : EARLY + 0.2); if (o && i === TUNNEL) inner.push(o); });
    root.add(g); have.set(key, g);
  };
  const drop = (key: string, g: THREE.Group) => {
    root.remove(g); have.delete(key);
    for (const o of g.children as THREE.Mesh[]) { o.geometry.dispose(); const i = inner.indexOf(o); if (i >= 0) inner.splice(i, 1); }
  };
  /** The ground is painted on both sides. Seen from a ramp or tunnel below it, it would hide the sky. */
  const clear = () => { for (const o of hidden) o.layers.enable(0); hidden.length = 0; };

  return {
    root,
    tick(dt) {
      if (sunk) clear();
      root.visible = city.riding;
      if (!root.visible) return;
      const { x, z } = city.eye, y = -z, land = city.ground(x, y);
      if ((scan -= dt) <= 0) {
        scan = 0.4;
        const near = (k: string, reach: number) => { const [i, j] = k.split('_').map(Number); return Math.hypot(Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), Math.max(j * CHUNK - y, 0, y - (j + 1) * CHUNK)) < reach; };
        for (const [k, g] of have) if (!near(k, REACH * 1.3)) drop(k, g);
        // One square at a time, nearest first
        const next = all.keys.filter((k) => !have.has(k) && near(k, REACH)).sort((a, b) => Number(near(b, 1)) - Number(near(a, 1)))[0];
        if (next) { build(next); scan = 0.05; }
      }
      early.visible = late.visible = have.size > 0;
      const at = have.size ? map.find(x, y) : null, up = city.eye.y - land + (at?.down ?? 0), inside = !!at && at.cover !== RAMP && up > 0 && up < HIGH;
      whole.visible = inside;
      for (const o of inner) o.renderOrder = inside ? LATE + 0.2 : EARLY + 0.2;
      sunk = !!at && city.eye.y < land + 0.05;
      if (sunk) root.parent?.parent?.traverseVisible((o) => { if (o.renderOrder <= -7 && o.renderOrder > -29 && o instanceof THREE.Mesh && o.layers.isEnabled(0)) { o.layers.disable(0); hidden.push(o); } });
    },
  };
};
export default open;
