import * as THREE from 'three';
import { patch, U } from '../../engine/materials';
import { network } from '../../travel/network';
import type { Open } from '../types';
import { Traffic, type Kind } from './drive';
import { MODELS, model } from './models';

type Name = keyof typeof MODELS;
/** Shares are a guess at the mix on an ordinary road. */
const KINDS: (Kind & { name: Name; width: number })[] = [
  { name: 'saloon', share: 27, length: 4.6, width: 1.9, top: 25, least: 6 }, { name: 'suv', share: 20, length: 4.5, width: 1.95, top: 25, least: 6 }, { name: 'hatch', share: 14, length: 3.95, width: 1.8, top: 25, least: 6 },
  { name: 'taxi', share: 9, length: 4.6, width: 1.9, top: 25, least: 6 }, { name: 'van', share: 9, length: 4.75, width: 1.9, top: 19, least: 6 }, { name: 'lorry', share: 6, length: 6.25, width: 2.1, top: 16, least: 5 },
  { name: 'bus', share: 4, length: 12, width: 2.55, top: 16, least: 4 }, { name: 'bike', share: 11, length: 1.95, width: 0.8, top: 24, least: 6 },
];
const CARS = ['#e9eaea', '#e9eaea', '#e9eaea', '#17181a', '#17181a', '#6d7276', '#6d7276', '#a9aeb2', '#a9aeb2', '#24344f', '#7d1a1c', '#4a3a30', '#31513f', '#2f6f9f'];
const PAINTS: Record<Name, string[]> = { hatch: [...CARS, '#d9b34a', '#b5392f'], saloon: CARS, suv: CARS, taxi: ['#1766b5', '#1766b5', '#1766b5', '#e9bd1f', '#c9202b', '#e8e8e4', '#2b8a5b'], van: ['#eeeeec', '#eeeeec', '#eeeeec', '#b9bcbd'], lorry: ['#eeeeec', '#3e6fa8', '#eeeeec', '#c5a23c'], bus: ['#4f9b3a', '#4f9b3a', '#4f9b3a', '#d8d8d4'], bike: ['#31343a', '#5d7f9f', '#8a2f2c', '#dedcd4', '#4d5a45'] };

const paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'traffic', {
  vertPars: 'attribute float aDo; attribute vec4 aLook; varying float vDo; varying float vBrake;',
  vert: 'vDo = aDo; vBrake = aLook.w;', vertEnd: '#ifdef USE_COLOR\nif (aDo > .5 && aDo < 1.5) vColor.rgb = aLook.rgb;\n#endif',
  fragPars: 'varying float vDo; varying float vBrake; uniform float uNight;',
  fragEnd: /* glsl */ `{
    float shine = pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.), day = 1. - uNight * .93;
    vec3 sky = vec3(.62, .74, .86) * day;
    float up = smoothstep(-.1, .8, (vec4(normal, 0.) * viewMatrix).y);
    if (vDo > 3.5 && vDo < 4.5) outgoingLight += sky * (.05 + .75 * shine + .1 * up);
    else if (vDo > .5 && vDo < 1.5) outgoingLight += sky * (.32 * shine + .04 * up);
    else if (vDo > 1.5 && vDo < 2.5) outgoingLight += vec3(1., .95, .82) * uNight * 2.4;
    else if (vDo > 2.5 && vDo < 3.5) outgoingLight += vec3(1., .06, .03) * (uNight * .7 + vBrake * 1.3);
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
      beams.setMatrixAt(n++, m4.compose(at, q, size.set(k.name === 'bike' ? 2.4 : 5, 1, 13)));
    }
    shade.count = n; beams.count = city.night > 0.05 ? n : 0; beams.visible = city.night > 0.05;
    for (const s of sets) { s.m.visible = s.m.count > 0; s.m.instanceMatrix.needsUpdate = s.looks.needsUpdate = true; }
    shade.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = true;
  };
  return { root, tick };
};
export default open;
