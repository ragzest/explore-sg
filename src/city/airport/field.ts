import earcut from 'earcut';
import * as THREE from 'three';
import type { Sections } from '../../data/schema';
import { polygons } from '../../engine/geometry';
import { NEARER, SURFACE, patch } from '../../engine/materials';

/** The paved ground of an airfield: aprons, taxiways, runways, painted lines and lamps. Drawn in layers over the base map. */
const CHUNK = 3000;
const LAY = 'transformed.y += terra((modelMatrix * vec4(transformed, 1.)).xz).x * uLift;';
const NIGHT = 'uniform float uNight, uData;';

/** Concrete slabs on aprons, asphalt on taxiways. At night the aprons are lit by tall masts. */
const paved = patch(new THREE.MeshLambertMaterial({ depthWrite: false }), 'airport-paved', {
  flat: true, vertPars: 'attribute float aKind; flat varying float vKind;', vert: `${LAY} vKind = aKind;`, vertEnd: NEARER,
  fragPars: `flat varying float vKind; ${NIGHT} ${SURFACE}`,
  frag: /* glsl */ `
    vec2 p = vec2(vGround.x, -vGround.y); float away = distance(cameraPosition.xz, vGround);
    vec3 col = asphalt(p, away) * (vKind > 1.5 ? 1.12 : 1.42);
    if (vKind < .5) {
      // Slabs of 7.5 m, turned with the runways: 23 degrees at Changi, 33 at Seletar
      float a = p.x > 10000. ? .4014 : .5815; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / 7.5, f = abs(fract(q) - .5), w = fwidth(q);
      float fine = 1. - smoothstep(.02, .12, max(w.x, w.y)), joint = max(smoothstep(.492 - w.x, .492, f.x), smoothstep(.492 - w.y, .492, f.y));
      float slab = h21(floor(q)) - .5, grime = texture2D(uWear, p / 57.).r - .5, oil = smoothstep(.62, .8, vnoise(p * .11)) * .16;
      col = vec3(.43, .42, .385) * (1. + .12 * slab * fine + .55 * grime - oil) * (1. - .4 * joint * fine);
    }
    diffuseColor.rgb = mix(col, vec3(.62), uData * .8);`,
  fragEnd: 'if (vKind < .5) outgoingLight += diffuseColor.rgb * vec3(1., .86, .64) * uNight * mix(.10, .24, smoothstep(.25, .8, vnoise(vGround * .018))) * (1. - uData);',
});

const strip = (glyphs: THREE.Texture) => {
  const m = patch(new THREE.MeshLambertMaterial({ depthWrite: false }), 'airport-runway', {
    flat: true, vertPars: 'attribute vec4 aRun; attribute float aCell; attribute vec2 aSkip; varying vec4 vRun; varying vec2 vSkip; flat varying float vCell;', vert: `${LAY} vRun = aRun; vCell = aCell; vSkip = aSkip;`, vertEnd: NEARER,
    fragPars: `varying vec4 vRun; varying vec2 vSkip; flat varying float vCell; uniform sampler2D uGlyphs; ${NIGHT} ${SURFACE}
      float bar(float x, float half_, float w){ return clamp((half_ + w * .5 - abs(x)) / max(w, .001), 0., 1.) * min(1., 2. * half_ / max(w, .001)); }`,
    frag: /* glsl */ `
      vec2 p = vec2(vGround.x, -vGround.y); float away = distance(cameraPosition.xz, vGround);
      float len = vRun.z, wide = vRun.w, far = step(len * .5, vRun.x), u = mix(vRun.x, len - vRun.x, far), v = mix(vRun.y, -vRun.y, far), s = abs(v), wu = fwidth(vRun.x), wv = fwidth(vRun.y);
      u -= mix(vSkip.x, vSkip.y, far); // counted from the threshold, which may lie further in
      bool big = wide > 50.;
      // Grooved asphalt, with tyre rubber where aircraft touch down
      float rubber = smoothstep(120., 330., u) * (1. - smoothstep(600., 1100., u)) * (1. - smoothstep(3., 13., s)) * (.6 + .5 * vnoise(vec2(v * 1.7, u * .02)));
      vec3 col = asphalt(p, away) * mix(1.25, .82, step(s, wide * .5)) * (1. - .55 * rubber);
      float paint = bar(s - (wide * .5 - 1.), .45, wv);
      float dash = mod(u - 90., 50.); paint = max(paint, bar(v, .45, wv) * step(90., u) * bar(dash - 15., 15., wu));
      // Before a displaced threshold: a bar across, and arrows that point to it
      if (u < 0. && mix(vSkip.x, vSkip.y, far) > 0.) {
        float w = mod(-u, 60.), tip = w - 12.;
        paint = max(paint, max(bar(u + .9, .9, wu) * step(s, wide * .5), max(bar(v, .45, wv) * bar(tip - 15., 15., wu), bar(s - tip * .3, .5, wv) * bar(tip - 5., 5., wu))));
      }
      // Threshold stripes, touchdown marks and the aiming point
      float pitch = big ? 3.6 : 3.4, k = s - 1.8 - pitch * .5 + pitch * .5;
      paint = max(paint, bar(mod(s - 1.8, pitch) - .9, .9, wv) * step(1.8, s) * step(s, (big ? 27.6 : 19.)) * bar(u - 21., 15., wu));
      if (big) for (int i = 0; i < 5; i++) {
        float at = i == 0 ? 150. : i == 1 ? 300. : i == 2 ? 600. : i == 3 ? 750. : 900., n = i < 1 ? 3. : i < 3 ? 2. : 1.;
        paint = max(paint, bar(mod(s - 9., 4.5) - 1.5, 1.5, wv) * step(9., s) * step(s, 9. + n * 4.5) * bar(u - at - 11.25, 11.25, wu));
      }
      float aim = big ? 400. : 300.; paint = max(paint, bar(s - (big ? 14. : 10.), big ? 5. : 3.5, wv) * bar(u - aim - 26., 26., wu));
      vec2 g = vec2(v / 24. + .5, (u - 44.) / 36.);
      if (g.x > 0. && g.x < 1. && g.y > 0. && g.y < 1.) paint = max(paint, texture2D(uGlyphs, vec2((vCell + far + g.x) / 16., g.y)).r);
      col = mix(col, vec3(.80), paint * .88 * (1. - .35 * rubber));
      diffuseColor.rgb = mix(col, vec3(.62), uData * .8);`,
  });
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); s.uniforms.uGlyphs = { value: glyphs }; };
  return m;
};

/** 0 taxiway centre, 1 taxiway edge, 2 stop bar on a stand, 3 stand outline, 4 broken holding line. Thin lines widen to a pixel and fade. */
const HALF = [0.16, 0.3, 0.2, 0.12, 0.15];
const paint = patch(new THREE.MeshLambertMaterial({ depthWrite: false, transparent: true, side: THREE.DoubleSide }), 'airport-lines', {
  flat: true, vertPars: 'attribute vec2 aOff; attribute vec4 aLine; uniform float uPx; varying vec3 vLine; varying float vFade; flat varying float vWhat;',
  vert: /* glsl */ `
    vec3 c = (modelMatrix * vec4(position, 1.)).xyz; c.y += terra(c.xz).x * uLift;
    float half_ = aLine.y, wide = max(half_, .6 * uPx * distance(c, cameraPosition)); vFade = half_ / wide; transformed.xz += aOff * wide;
    ${LAY} vLine = vec3(aLine.z, aLine.w * wide, half_); vWhat = aLine.x;`,
  vertEnd: NEARER, fragPars: `varying vec3 vLine; varying float vFade; flat varying float vWhat; ${NIGHT}`,
  frag: /* glsl */ `
    vec3 col = vWhat < 1.5 || vWhat > 3.5 ? vec3(.80, .52, .02) : vWhat < 2.5 ? vec3(.8) : vec3(.62, .07, .05);
    float on = vWhat > 3.5 ? step(.5, fract(vLine.x / 1.8)) : 1.;
    if (vWhat > .5 && vWhat < 1.5 && vFade > .9) on = step(.08, abs(vLine.y)); // the edge of a taxiway is a double line
    diffuseColor = vec4(col, on * pow(vFade, .8) * .92 * (1. - uData));`,
});

/** 0 runway edge, 1 threshold and end, 2 and 3 centre line, 4 touchdown, 5 approach, 6 taxiway centre, 7 taxiway edge, 8 and 9 glide path.
 * On moving aircraft: 10 landing light, 11 red beacon, 12 white strobe. On a tower: 13 beacon, white and green in turn */
export const lamps = patch(new THREE.PointsMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }), 'airport-lamps', {
  vertPars: 'attribute vec2 aLamp; uniform float uPx, uNight, uTime; varying vec4 vGlow;',
  vert: /* glsl */ `
    float k = aLamp.x; if (k < 9.5) transformed.y += terra(position.xz).x * uLift + .5;
    float a = aLamp.y; vec3 to = cameraPosition - transformed; float d = length(to), ahead = dot(vec2(sin(a), -cos(a)), normalize(to.xz));
    // Landing pilots look along the heading, so they stand behind the lamp
    vec3 col = k < .5 ? vec3(1., .93, .8) : k < 1.5 ? (ahead < 0. ? vec3(.05, 1., .35) : vec3(1., .08, .04)) : k < 2.5 ? (ahead > 0. ? vec3(1., .12, .06) : vec3(1., .95, .85)) : k < 5.5 ? vec3(1., .96, .88)
      : k < 6.5 ? vec3(.06, 1., .4) : k < 7.5 ? vec3(.12, .3, 1.) : k < 8.5 || (k > 10.5 && k < 11.5) ? vec3(1., .1, .05) : vec3(1.);
    if (k > 12.5) col = fract(uTime / 5.) < .5 ? vec3(1.) : vec3(.05, 1., .35);
    float beat = fract(uTime * .9 + a * 3.), on = k < 9.5 ? 1. : k < 10.5 ? .15 + .85 * pow(max(ahead, 0.), 6.) : k < 11.5 ? step(beat, .12) : k < 12.5 ? step(abs(beat - .5), .04) : step(fract(uTime / 2.5), .12);
    float size = (k < 1.5 ? 3.2 : k > 9.5 ? (k < 10.5 ? 7. : 1.8) : k > 7.5 ? 3.5 : k > 5.5 ? 1.7 : 2.4) / max(uPx * d, 1e-5), px = clamp(size, 3., k > 9.5 ? 44. : 18.);
    vGlow = vec4(col, (k > 10.5 ? mix(.35, 1., uNight) : k > 9.5 ? mix(.45, 1., uNight) : uNight) * on * min(1., .45 + size / px) * (1. - smoothstep(5000., 12000., d)));`,
  vertEnd: NEARER,
  fragPars: 'varying vec4 vGlow;',
  frag: 'float r = length(gl_PointCoord - .5) * 2.; diffuseColor = vec4(vGlow.rgb, vGlow.a * (smoothstep(1., .1, r) + .8 * smoothstep(.45, .2, r)));',
});
const inner = lamps.onBeforeCompile;
lamps.onBeforeCompile = (s, r) => { inner.call(lamps, s, r); s.vertexShader = s.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = px;'); };

/** Runway numbers, one cell for each end. */
function numbers(code: ArrayLike<number>) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 96;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 96); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < code.length; i += 2) {
    const at = (i / 2) * 64 + 32, letter = ' LCR'[code[i + 1]];
    // The letter stands nearer to the threshold than the number
    x.font = '700 48px "Arial Narrow", Arial, sans-serif'; x.fillText(String(code[i]).padStart(2, '0'), at, letter === ' ' ? 48 : 24, 60);
    if (letter !== ' ') x.fillText(letter, at, 72, 60);
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  return t;
}

const attributes = (g: THREE.BufferGeometry, all: [string, number[], number][]) => { for (const [k, v, n] of all) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); return g; };
const place = (g: THREE.BufferGeometry, m: THREE.Material, order: number, cx: number, cy: number) => {
  g.computeBoundingSphere(); g.boundingSphere!.radius += 80;
  const o = new THREE.Mesh(g, m);
  o.position.set(cx, 0, -cy); o.renderOrder = order; o.receiveShadow = true;
  return o;
};

export function field(s: Sections) {
  const root = new THREE.Group(), bins = new Map<string, { pos: number[]; kind: number[] }>();
  // The file lists shoulders before taxiways, so both fit in one mesh and are painted in that order.
  // Aprons lie under the service roads. Taxiways lie over them, because public roads pass below in tunnels
  for (const { i, flat, holes } of polygons(s, 'g', 0.1)) {
    const kind = s.g_kind[i], key = `${Math.floor(flat[0] / CHUNK)}_${Math.floor(flat[1] / CHUNK)}_${kind ? 1 : 0}`;
    let b = bins.get(key);
    if (!b) bins.set(key, (b = { pos: [], kind: [] }));
    const [cx, cy] = key.split('_').map((v) => (Number(v) + 0.5) * CHUNK), tri = earcut(flat, holes);
    for (let t = 0; t < tri.length; t += 3) {
      const [a, c, e] = [tri[t], tri[t + 1], tri[t + 2]], turn = (flat[c * 2] - flat[a * 2]) * (flat[e * 2 + 1] - flat[a * 2 + 1]) - (flat[e * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]);
      for (const v of turn > 0 ? [a, c, e] : [a, e, c]) { b.pos.push(flat[v * 2] - cx, 0, cy - flat[v * 2 + 1]); b.kind.push(kind); }
    }
  }
  for (const [key, b] of bins) {
    const [bx, by, kind] = key.split('_').map(Number);
    root.add(place(attributes(new THREE.BufferGeometry(), [['position', b.pos, 3], ['aKind', b.kind, 1]]), paved, kind ? -11.95 : -15.5, (bx + 0.5) * CHUNK, (by + 0.5) * CHUNK));
  }

  const runway = strip(numbers(s.r_code)), n = s.r_width.length;
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by] = [0, 1, 2, 3].map((k) => s.r_xy[i * 4 + k] / 20), len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, wide = s.r_width[i], half = wide / 2 + 7.5;
    const pos: number[] = [], run: number[] = [], cell: number[] = [], skip: number[] = [], steps = Math.ceil(len / 60), at = (k: number, v: number) => { const u = (k / steps) * len; pos.push(ux * u + uy * v, 0, -(uy * u - ux * v)); run.push(u, v, len, wide); cell.push(i * 2); skip.push(s.r_skip[i * 2], s.r_skip[i * 2 + 1]); };
    for (let k = 0; k < steps; k++) for (const [a, v] of [[k, half], [k + 1, half], [k, -half], [k, -half], [k + 1, half], [k + 1, -half]]) at(a, v);
    root.add(place(attributes(new THREE.BufferGeometry(), [['position', pos, 3], ['aRun', run, 4], ['aCell', cell, 1], ['aSkip', skip, 2]]), runway, -11.8, ax, ay));
  }

  const lines = new Map<string, { pos: number[]; off: number[]; line: number[] }>();
  for (let i = 0, c = 0; i < s.l_n.length; i++) {
    const m = s.l_n[i], kind = s.l_kind[i], P = (k: number) => [s.l_xy[(c + k) * 2] / 20, s.l_xy[(c + k) * 2 + 1] / 20], [x0, y0] = P(0), key = `${Math.floor(x0 / CHUNK)}_${Math.floor(y0 / CHUNK)}`;
    let b = lines.get(key);
    if (!b) lines.set(key, (b = { pos: [], off: [], line: [] }));
    const [cx, cy] = key.split('_').map((v) => (Number(v) + 0.5) * CHUNK);
    for (let k = 0, along = 0; k + 1 < m; k++) {
      const [ax, ay] = P(k), [bx, by] = P(k + 1), l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l;
      for (const [x, y, side, d] of [[ax, ay, 1, 0], [bx, by, 1, l], [ax, ay, -1, 0], [ax, ay, -1, 0], [bx, by, 1, l], [bx, by, -1, l]]) { b.pos.push(x - cx, 0, cy - y); b.off.push(nx * side, -ny * side); b.line.push(kind, HALF[kind], along + d, side); }
      along += l;
    }
    c += m;
  }
  for (const [key, b] of lines) {
    const [bx, by] = key.split('_').map(Number), o = place(attributes(new THREE.BufferGeometry(), [['position', b.pos, 3], ['aOff', b.off, 2], ['aLine', b.line, 4]]), paint, -11.7, (bx + 0.5) * CHUNK, (by + 0.5) * CHUNK);
    o.userData.reach = 3500;
    root.add(o);
  }

  const p: number[] = [], l: number[] = [];
  for (let i = 0; i < s.m_kind.length; i++) { p.push(s.m_xy[i * 2] / 10, 0, -s.m_xy[i * 2 + 1] / 10); l.push(s.m_kind[i], (s.m_dir[i] / 256) * Math.PI * 2); }
  const glow = new THREE.Points(attributes(new THREE.BufferGeometry(), [['position', p, 3], ['aLamp', l, 2]]), lamps);
  glow.frustumCulled = false; glow.renderOrder = 2;
  root.add(glow);
  return { root, glow };
}
