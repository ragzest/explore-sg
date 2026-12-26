import * as THREE from 'three';
import { own, patch } from '../../engine/materials';
import { berthServices, busBerths, busNetwork } from '../../travel/busroute';
import { HALL, HIGH, RAMP, TUNNEL, tunnels } from '../../travel/tunnels';
import { unpack } from '../blocks';
import { guests, type Guest } from '../people/guests';
import type { Open, Spot } from '../types';
import { solids } from '../../travel/solids';
import { board, boards, numbers, type Berth } from './berths';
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
/** Metres around the rider within which people wait at the berths. */
const CROWD = 90;

const HOLE = 'transformed.y += terra(position.xz).x * uLift;';
const hole = patch(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 'tunnel-hole', { vert: HOLE, vertEnd: 'gl_Position.z -= .0004 * gl_Position.w;' });
hole.setValues({ ...BIT, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
/** Moves what is behind the openings out of the way, or what is behind the whole picture. */
const wipe = (all: boolean) => new THREE.ShaderMaterial({ ...BIT, stencilFunc: all ? THREE.AlwaysStencilFunc : THREE.EqualStencilFunc, stencilZPass: THREE.ZeroStencilOp, colorWrite: false, depthFunc: THREE.AlwaysDepth,
  vertexShader: 'void main(){ gl_Position = vec4(position.xy, 1., 1.); }', fragmentShader: 'void main(){ gl_FragColor = vec4(0.); }' });

/** Concrete outside. Inside, asphalt with lane lines, light wall panels and two rows of lamps. Lit by itself: the sun does not reach in. */
const concrete = (cover: number) => own(patch(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false }), 'tunnel', {
  vertPars: 'attribute vec4 aAt; varying vec4 vAt; varying vec3 vW;', vert: `transformed.y += terra(position.xz).x * uLift; vAt = aAt; vW = transformed;`,
  fragPars: 'varying vec4 vAt; varying vec3 vW; uniform float uNight; uniform vec3 uSunDir; uniform int uCovered;',
  frag: /* glsl */ `{
    int kind = int(vAt.w + .5); bool ramp = uCovered == ${RAMP}, tunnel = uCovered == ${TUNNEL}, hall = uCovered == ${HALL};
    float fine = 1. - smoothstep(.04, .5, fwidth(vAt.y)), grain = vnoise(vW.xz * 2.7 + vW.y * 3.1) * .6 + vnoise(vW.xz * 19. + vW.y * 13.) * .4 * fine, x = vAt.x, s = vAt.y;
    float day = mix(.78, .1, uNight);
    vec3 col = vec3(.52, .51, .48) * (.85 + .3 * grain);
    // Measured on abs(d): where a pattern starts again d jumps, which left dotted lines between the lanes
    #define LINE(d, w) (1. - smoothstep(w, w + max(fwidth(abs(d)), .01), abs(d)))
    if (kind == 0) {
      col = vec3(.115, .118, .122) * (.75 + .5 * grain);
      if (hall) { if (vAt.z > 5.2) col = vec3(.2, .2, .195) * (.85 + .3 * grain); else col *= 1.5; } // concrete in an interchange, asphalt where a street passes through
      else {
      float edge = vAt.z - .5;
      col = mix(col, vec3(.72), LINE(abs(x) - edge, .07));
      if (vAt.z > 5.) { float n = floor(edge * 2. / 3.5), lane = edge * 2. / n, g = (x + edge) / lane, d = (fract(g + .5) - .5) * lane;
        if (g > .5 && g < n - .5) col = mix(col, vec3(.72), LINE(d, .07) * step(fract(s / 6.), .45)); }
      }
    } else if (kind == 1) {
      col = (hall ? vec3(.55, .55, .53) : vec3(.16, .165, .17)) * (.9 + .2 * grain);
    } else if (kind == 2) {
      float slab = ramp ? 6. : 3., joint = fine * LINE((fract(s / slab) - .5) * slab, .025);
      if (ramp) { float streak = vnoise(vec2(s * 2.1, x * .25)); col *= 1. - .35 * smoothstep(.45, .8, streak); }
      else if (tunnel) { if (x > .8 && x < 3.6) col = vec3(.70, .69, .62) * (.94 + .1 * grain); else if (x >= 3.6) col = vec3(.2, .205, .21); col = mix(col, vec3(.8, .55, .1), LINE(x - .72, .06)); }
      else { if (x > .5 && x < 2.9) col = mix(vec3(.16, .25, .27), vec3(.75, .77, .74), step(.93, fract(s / 3.)) + step(2.7, x)); else col = vec3(.66, .66, .62); if (x < .5) col *= .6; }
      col *= 1. - .5 * joint;
    }
    float light = day;
    if (ramp) { light *= kind == 0 ? .95 : .62 + .38 * clamp(x / max(vAt.z, .1), 0., 1.); light += uNight * .1; }
    else {
    if (gl_FrontFacing || kind == 0) {
      // Pools of light under the lamps
      float lamp = abs(fract(s / 8.) - .5) * 2., row = abs(abs(x) - vAt.z * .5);
      light = (hall ? .72 : .5) + .16 * (1. - lamp);
      if (kind == 1) { light = .55; float on = step(lamp, .42) * LINE(row, .13); col = mix(col, (hall ? vec3(1., .98, .92) : vec3(1., .93, .8)) * 2.2, on); }
      if (kind == 2) light *= .75 + .25 * smoothstep(0., 3., x);
    }
    if (kind == 4) {
      // Tiles, a row of studs for the blind along the edge, and a yellow edge
      col = vec3(.5, .49, .46) * (.9 + .2 * grain) * (1. - .22 * fine * max(LINE(fract(s / .6) * .6 - .3, .008), LINE(fract(x / .6) * .6 - .3, .008)));
      if (x > .45 && x < .75) { vec2 q = fract(vec2(x, s) / .075) - .5; col = vec3(.78, .62, .16) * (1. - .3 * fine * smoothstep(.16, .3, length(q))); }
      if (x < .12) col = vec3(.85, .66, .08);
      light = .74 - .12 * smoothstep(vAt.z - .8, vAt.z, x);
    }
    if (kind == 5) {
      // The front of the waiting room: panes with a lit room behind, and a sliding door where s is 0
      float pane = (fract(s / 1.55 + .5) - .5) * 1.55, door = step(abs(s), .775);
      float deep = vnoise(vec2(s * .9, 3.)) * .5 + vnoise(vec2(s * 3.1, x * 1.3)) * .25;
      col = mix(vec3(.3, .37, .37), vec3(.62, .66, .62), smoothstep(.5, 2.4, x) * .7 + deep * .4);
      col = mix(col, vec3(.95, .96, .9), LINE(x - 2.32, .05) * step(.35, abs(pane)));
      col *= .8 + .2 * smoothstep(.0, .5, x);
      // A band at eye level so that nobody walks into the glass
      col = mix(col, vec3(.84, .87, .85), .7 * LINE(x - 1.25, .05) * (1. - .5 * door));
      float frame = max(max(LINE(abs(pane) - .775, .035), LINE(x - 2.42, .05)), max(LINE(x - .06, .06), door * LINE(s, .03)));
      col = mix(col, vec3(.2, .22, .23), frame);
      if (x > 2.44) col = vec3(.13, .2, .22);
      light = .92;
    }
    if (kind == 6) {
      // Yellow lines round the bus, over the floor of the hall
      float line = max(LINE(x - .18, .06), LINE(abs(s) - vAt.z + .1, .06));
      col = mix(vec3(.2, .2, .195) * (.85 + .3 * grain), vec3(.8, .62, .1) * (.85 + .3 * grain), line);
      // Drips and tyre marks where buses stand
      col *= 1. - .3 * smoothstep(.5, .9, vnoise(vW.xz * 1.3)) - .16 * max(LINE(x - .75, .16), LINE(x - 2.85, .16));
    }
    if (kind == 7) { col = vAt.xyz; light = .8; }
    if (kind == 3) { col = vec3(.52, .51, .48) * (.85 + .3 * grain); light = day + uNight * .12; if (x < .4) { col = mix(vec3(.05), vec3(.85, .6, .05), step(.5, fract((s + x) / 1.2))); } }
    }
    diffuseColor.rgb = col * light;
  }`,
}), { uCovered: cover });

const full = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const open: Open = async (city) => {
  const root = new THREE.Group(), map = await tunnels(city.roads), doors: Door[] = [];
  const manifest = await (await fetch(city.url('manifest.json'))).json() as { tiles: string[] };
  for (const key of manifest.tiles) {
    const s = await city.load(`${key}.bin`), [x, y] = key.split('_').map(Number);
    for (const spots of unpack(s, x, y).values()) for (const p of spots as Spot[]) doors.push({ x: p.x, y: p.y, heading: p.heading, half: s.d_half[p.i] / 10, down: s.d_down[p.i] / 50, hall: p.kind === HALL });
  }
  const file = await busBerths({ url: (p) => city.url(`../${p}`) });
  const berths = Object.entries(file).flatMap(([code, l]) => l.map(([x, y, heading, deep], i): Berth => ({ code, no: i + 1, x, y, heading, deep, down: map.find(x, y)?.down ?? 0 })));
  const all = squares(map, doors, berths), have = new Map<string, THREE.Group>();
  const solid = [RAMP, TUNNEL, HALL].map(concrete), screen = (m: THREE.Material, order: number) => { const o = new THREE.Mesh(full, m); o.frustumCulled = false; o.renderOrder = order; o.visible = false; root.add(o); return o; };
  const some = wipe(false), early = screen(some, EARLY + 0.1), late = screen(some, LATE + 0.1), whole = screen(wipe(true), LATE + 0.05);
  const inner: THREE.Mesh[] = [], hidden: THREE.Object3D[] = [];
  const signs = new Map<string, THREE.Material>(), people = new Map<Berth, Guest[]>();
  let scan = 0, sunk = false, seen = '';
  /** Where the rider's own bus stands, and for how many seconds. */
  let mine: Berth | undefined, since = 0;
  /** People wait at the berths near by. The people part draws them. */
  const fill = (x: number, y: number) => {
    const near = berths.filter((b) => Math.hypot(b.x - x, b.y - y) < CROWD), key = near.map((b) => b.code + b.no + city.ground(b.x, b.y).toFixed(2)).join();
    if (key === seen) return;
    seen = key; people.clear();
    for (const b of near) people.set(b, board(b, city.ground(b.x, b.y), b === mine ? since : 0));
    guests.set('berths', [...people.values()].flat());
  };
  const serve = (dt: number) => {
    const me = solids.movers.find((m) => m.id === 'me' && m.kind === 'bus');
    if (!me || me.speed > 0.1) return;
    const at = [...people.keys()].find((b) => Math.hypot(b.x - me.x, b.y - me.y) < 1.5 && Math.cos(b.heading - me.heading) > 0.95);
    if (!at) return;
    if (at !== mine) { mine = at; since = 0; }
    if (since > 12) return;
    since += dt;
    // The same people keep their looks, so only their places change
    const list = people.get(at)!, now = board(at, city.ground(at.x, at.y), since);
    people.set(at, now.map((g) => Object.assign(list.find((o) => o.id === g.id) ?? {}, g)));
    guests.set('berths', [...people.values()].flat());
  };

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
    for (const code of new Set(q.berths.map((b) => b.code))) {
      const hang = (sign: THREE.Material) => { const o = new THREE.Mesh(boards(q.berths.filter((b) => b.code === code)), sign); o.renderOrder = LATE + 0.25; g.add(o); }, made = signs.get(code);
      if (made) hang(made);
      else void busNetwork(city.roads).then((net) => { if (!signs.has(code)) signs.set(code, numbers(berthServices(net, code))); if (have.get(key) === g) hang(signs.get(code)!); }).catch(() => {});
    }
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
        fill(x, y);
        const near = (k: string, reach: number) => { const [i, j] = k.split('_').map(Number); return Math.hypot(Math.max(i * CHUNK - x, 0, x - (i + 1) * CHUNK), Math.max(j * CHUNK - y, 0, y - (j + 1) * CHUNK)) < reach; };
        for (const [k, g] of have) if (!near(k, REACH * 1.3)) drop(k, g);
        // One square at a time, nearest first
        const next = all.keys.filter((k) => !have.has(k) && near(k, REACH)).sort((a, b) => Number(near(b, 1)) - Number(near(a, 1)))[0];
        if (next) { build(next); scan = 0.05; }
      }
      serve(dt);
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
