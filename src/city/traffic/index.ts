import * as THREE from 'three';
import { patch, U } from '../../engine/materials';
import { network } from '../../travel/network';
import type { Open } from '../types';
import { Traffic, type Kind } from './drive';
import { MODELS, model } from './models';

type Name = keyof typeof MODELS;
const kind = (name: Name, share: number, length: number, width: number, top: number, least = 6) => ({ name, share, length, width, top, least });
/** Out of about a hundred vehicles. Starts from the registered numbers, see docs/city/traffic.md. */
const KINDS: (Kind & { name: Name; width: number })[] = [
  kind('saloon', 24, 4.6, 1.9, 25), kind('suv', 21, 4.5, 1.95, 25), kind('hatch', 12, 3.95, 1.8, 25), kind('taxi', 7, 4.6, 1.9, 25), kind('van', 8, 4.75, 1.9, 19), kind('lorry', 3.5, 6.25, 2.1, 16, 5), kind('crew', 2.5, 6.25, 2.1, 16, 5),
  kind('tipper', 1.4, 7.8, 2.4, 16, 4), kind('mixer', 1.1, 8.3, 2.4, 16, 4), kind('trailer', 1.5, 13.7, 2.45, 16, 4), kind('bus', 2, 12, 2.55, 16, 4), kind('single', 2, 12, 2.55, 16, 4), kind('bike', 9, 1.95, 0.8, 24), kind('courier', 4, 1.95, 0.8, 19), kind('police', 0.6, 4.6, 1.9, 25), kind('ambulance', 0.5, 4.75, 1.9, 22),
];
const times = (n: number, c: string) => Array<string>(n).fill(c);
const CARS = ['#e9eaea', '#e9eaea', '#e9eaea', '#17181a', '#17181a', '#6d7276', '#6d7276', '#a9aeb2', '#a9aeb2', '#24344f', '#7d1a1c', '#4a3a30', '#31513f', '#2f6f9f'];
// Each operator's main colour, in proportion to its fleet in March 2026
const TAXIS = [...times(22, '#1766b5'), ...times(9, '#e9bd1f'), ...times(8, '#c9202b'), ...times(7, '#6d1f2c'), ...times(2, '#a9683c'), '#0f5a3c'];
const WHITE = '#eeeeec', BUSES = [...times(6, '#4f9b3a'), '#d8d8d4'];
const PAINTS: Record<Name, string[]> = {
  hatch: [...CARS, '#d9b34a', '#b5392f'], saloon: CARS, suv: CARS, taxi: TAXIS, van: [WHITE, WHITE, WHITE, '#b9bcbd'], lorry: [WHITE, '#3e6fa8', WHITE, '#c5a23c'], crew: [WHITE, '#3e6fa8', WHITE, '#4f8a63'],
  tipper: ['#d8792a', '#3b6ea5', '#c9a227', '#7c8488'], mixer: ['#3b7d4f', '#2f62a3', '#c23b30'], trailer: ['#a8402f', '#2c5f8a', '#d17a2c', '#3f7a58', '#8d9296'], bus: BUSES, single: BUSES,
  bike: ['#31343a', '#5d7f9f', '#8a2f2c', '#dedcd4', '#4d5a45'], courier: ['#12a150', '#12a150', '#e0568f', '#e8692c'], police: [WHITE], ambulance: [WHITE],
};

const paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'traffic', {
  vertPars: 'attribute float aDo; attribute vec4 aLook; varying float vDo; varying float vBrake;',
  vert: 'vDo = aDo; vBrake = aLook.w;', vertEnd: '#ifdef USE_COLOR\nif (aDo > .5 && aDo < 1.5) vColor.rgb = aLook.rgb;\n#endif',
  fragPars: 'varying float vDo; varying float vBrake; uniform float uNight, uTime;',
  fragEnd: /* glsl */ `{
    float shine = pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.), day = 1. - uNight * .93;
    vec3 sky = vec3(.62, .74, .86) * day;
    float up = smoothstep(-.1, .8, (vec4(normal, 0.) * viewMatrix).y);
    if (vDo > 3.5 && vDo < 4.5) outgoingLight += sky * (.05 + .75 * shine + .1 * up);
    else if (vDo > .5 && vDo < 1.5) outgoingLight += sky * (.32 * shine + .04 * up);
    else if (vDo > 1.5 && vDo < 2.5) outgoingLight += vec3(1., .95, .82) * uNight * 2.4;
    else if (vDo > 2.5 && vDo < 3.5) outgoingLight += vec3(1., .06, .03) * (uNight * .7 + vBrake * 1.3);
    else if (vDo > 5.5) outgoingLight += diffuseColor.rgb * step(.5, fract(uTime * 1.6 + (diffuseColor.r > diffuseColor.b ? .5 : 0.))) * 2.2;
    else if (vDo > 4.5) outgoingLight += diffuseColor.rgb * uNight * .9;
  }`,
});
/** A soft patch of shade under each vehicle, or of light ahead of it. Drawn a little nearer than the road. */
const under = (light: boolean) => {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, ...(light ? { blending: THREE.AdditiveBlending } : { color: '#05070a' }) });
  return patch(m, `traffic-under-${light}`, {
    vertPars: 'varying vec2 vP;', vert: 'vP = uv * 2. - 1.;', fragPars: 'varying vec2 vP; uniform float uNight;',
    frag: light
      ? `float t = vP.y * .5 + .5, w = .3 + .7 * t; diffuseColor = vec4(vec3(1., .88, .66) * .34 * uNight, smoothstep(0., .1, t) * pow(1. - t, 1.4) * pow(max(0., 1. - vP.x * vP.x / (w * w)), 1.5));`
      : `vec2 q = max(abs(vP) - vec2(.55, .78), 0.) / vec2(.45, .22); diffuseColor.a = pow(max(0., 1. - dot(q, q)), 1.3) * .72;`,
  });
};
const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const MOST = 180;

const open: Open = (city) => {
  const root = new THREE.Group(), net = network(city.roads);
  const flow = new Traffic(net, city.roads, KINDS, (key) => city.load(`lanes_${key}.bin`));
  const sets = KINDS.map((k) => {
    const g = model(k.name), looks = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage), m = new THREE.InstancedMesh(g, paint, MOST);
    g.setAttribute('aLook', looks);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; root.add(m);
    return { m, looks, colours: PAINTS[k.name].map((c) => new THREE.Color(c)) };
  });
  const layer = (light: boolean) => { const m = new THREE.InstancedMesh(flat, under(light), MOST); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; m.renderOrder = light ? 2 : 1; root.add(m); return m; };
  const shade = layer(false), beams = layer(true);
  const at = new THREE.Vector3(), turn = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), size = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4(), step = new THREE.Vector3();
  let lift = U.uLift.value, load = 0;

  const tick = (dt: number, time: number) => {
    const { x, y, distance } = city.focus, near = city.riding || distance < 900;
    // Heights are the drawn ones, so start again when the hills are stretched
    if (U.uLift.value !== lift || !near) { lift = U.uLift.value; flow.clear(); }
    root.visible = near;
    if (!near) return;
    if ((load -= dt) <= 0) { load = 2; void net.load(x, y).catch(() => {}); }
    const rider = city.rider, reach = city.riding ? 350 : THREE.MathUtils.clamp(distance * 0.9, 350, 800), most = (city.riding ? 90 : MOST) * (city.lite ? 0.45 : 1);
    if (dt > 0) flow.update(dt, time, x, y, reach, Math.floor(most), rider ? [{ ...rider, length: 4 }] : []);
    for (const s of sets) s.m.count = 0;
    let n = 0;
    for (const v of flow.all) {
      const s = sets[v.kind], k = KINDS[v.kind], i = s.m.count++, c = s.colours[Math.floor(v.tone * s.colours.length)];
      q.setFromEuler(turn.set(v.pitch, -v.heading, 0));
      s.m.setMatrixAt(i, m4.compose(at.set(v.x, v.z, -v.y), q, size.setScalar(1)));
      s.looks.setXYZW(i, c.r, c.g, c.b, v.braking ? 1 : 0);
      at.y += 0.04;
      shade.setMatrixAt(n, m4.compose(at, q, size.set(k.width * 1.35, 1, k.length * 1.16)));
      at.add(step.set(0, 0, -(k.length / 2 + 6.5)).applyQuaternion(q));
      beams.setMatrixAt(n++, m4.compose(at, q, size.set(k.width < 1 ? 2.4 : 5, 1, 13)));
    }
    shade.count = n; beams.count = city.night > 0.05 ? n : 0; beams.visible = city.night > 0.05;
    for (const s of sets) { s.m.visible = s.m.count > 0; s.m.instanceMatrix.needsUpdate = s.looks.needsUpdate = true; }
    shade.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  };
  return { root, tick };
};
export default open;
