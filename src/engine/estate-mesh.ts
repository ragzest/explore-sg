import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FURNITURE, type Estate } from './estate';
import { U, patch } from './materials';
import { wallTextures } from './walls';
import { stands } from './stands';

/** Small things are drawn this close to the camera, large ones a little further, in metres. */
const NEAR = 85, REACH = 150, UNDER = 90;
/** How far the camera may go before the lists are filled again. */
const STEP = 8;

/** The block the camera is in, if any: middle, half length and width, then direction. Its walls are not drawn from inside, so nothing may hang on them. */
const INSIDE = { value: new THREE.Vector4() }, FACING = { value: new THREE.Vector2(1, 0) };
const PLACE = /* glsl */ `
  attribute vec4 aAt, aSize, aCol; uniform float uShow[14];
  vec3 onWall(vec3 p){ float s = sin(aSize.w), c = cos(aSize.w); return vec3(p.z * s - p.x * c, p.y, -p.x * s - p.z * c); }`;
const VERT = 'transformed = onWall(position * aSize.xyz) + vec3(aAt.x, aAt.y + aAt.w, aAt.z); if (aCol.w > 8.5) transformed.y += (aCol.x - 128.) * .01 * position.x; transformed.y *= uLift;';
const GONE = 'vec2 in_ = aAt.xz - uInside.xy; if (abs(dot(in_, uFacing)) < uInside.z && abs(dot(in_, vec2(-uFacing.y, uFacing.x))) < uInside.w) gl_Position = vec4(0., 0., 2., 1.);';
const HIDE = 'if (uShow[1] < .5) gl_Position = vec4(0., 0., 2., 1.);';
const boxes = (skins: ReturnType<typeof wallTextures>) => {
  const m = patch(new THREE.MeshLambertMaterial(), 'estate', {
    vertPars: `${PLACE} uniform vec4 uInside; uniform vec2 uFacing; varying vec3 vTone, vBox, vSize, vN; flat varying int vPart; varying float vSeed;`, vert: VERT,
    vertEnd: `${HIDE} ${GONE} vTone = aCol.rgb / 255.; vPart = int(aCol.w + .5); vBox = position; vSize = aSize.xyz; vN = normal; vSeed = fract(aAt.x * .37 + aAt.y * .61 + aAt.z * .23);`,
    fragPars: 'varying vec3 vTone, vBox, vSize, vN; flat varying int vPart; varying float vSeed; uniform float uNight, uData, uStreet; uniform sampler2D uPlaster;',
    frag: /* glsl */ `
      vec3 col = vTone, at = vBox * vSize; bool face = abs(vN.z) > .5, side = abs(vN.x) > .5;
      vec2 flat_ = face ? at.xy : side ? at.zy : at.xz;
      float px = max(fwidth(flat_.x), fwidth(flat_.y));
      if (vPart == 0 || vPart == 6) {
        col *= .55 + .9 * texture2D(uPlaster, flat_ / 1.7 + vSeed).b;
        // Rain stains the tops, and drips off the edge
        col *= 1. - (vN.y > .5 ? .38 : .22 * smoothstep(.4, .8, vnoise(vec2(flat_.x * 9. + vSeed * 50., 1.)))) ;
      } else if (vPart == 1) {
        if (face) {
          vec2 q = at.xy - vec2(-.12, .28); float d = length(q), ring = abs(fract(d * 26.) - .5);
          col = mix(col, vec3(.05), (1. - smoothstep(.22, .22 + px, d)) * mix(.55, step(.22, ring), 1. - smoothstep(.01, .03, px)) * .85);
          col = mix(col, vec3(.42), 1. - smoothstep(.04, .04 + px, d));
          col *= 1. - .3 * step(.24, at.x) * step(.5, fract(at.y * 24.)) * (1. - smoothstep(.01, .03, px));
        } else if (side) col *= 1. - .35 * step(.5, fract(at.y * 22.)) * (1. - smoothstep(.01, .03, px));
        col *= .82 + .25 * vnoise(flat_ * 7. + vSeed * 30.);
      } else if (vPart == 2) {
        // Each half metre of pole holds a shirt, a towel or trousers
        // The tone is a seed here. It reaches each pixel with a tiny error, so round it, or every pixel would hang out its own shirt
        vec2 own = floor(vTone.rg * 255. + .5);
        float c = floor(at.z / .46), h = h21(vec2(c, own.x + 1.) + own.y / 256.), x = fract(at.z / .46) - .5, y = 1. - vBox.y;
        float half_ = h < .4 ? (y < .28 ? .47 : .30) : h < .7 ? .42 : (y < .2 ? .30 : abs(x) < .035 ? 0. : .28);
        float far_ = smoothstep(.04, .10, px); // from far away the clothes touch, or the gaps between them would break into pixels
        if (far_ > .5) { if (y > .55 + .3 * h21(vec2(c, h))) discard; }
        else if (h < .7 && abs(x) > half_ || h >= .7 && (half_ == 0. || abs(x) > half_) || y > .6 + .4 * h21(vec2(c, h)) || h21(vec2(h, c + 3.)) < .12) discard;
        vec3 dye = .50 + .17 * cos(6.283 * (h * 7.3 + vec3(0., .33, .67)));
        col = fract(h * 17.) < .45 ? vec3(.80, .79, .75) : fract(h * 17.) < .62 ? vec3(.10, .12, .17) : dye; col *= col;
        col *= mix((.8 + .2 * sin(at.z * 40. + y * 5.)) * (fract(h * 29.) < .3 ? .75 + .25 * step(.5, fract(y * 9.)) : 1.), .8, far_);
        col = mix(col, vec3(.28, .28, .28) + .10 * cos(6.283 * (own.x / 97. + vec3(0., .33, .67))), smoothstep(.12, .3, px));
      } else if (vPart == 3) {
        col *= (.72 + .4 * vnoise(vec2(at.x * 30., at.y * .8 + vSeed * 40.))) * (1. - .35 * step(.94, fract(at.y / 2.8)));
      } else if (vPart == 4) {
        float slat = fract(at.y / .125);
        col *= vN.y > .5 ? .5 : mix(.62, .25 + .95 * smoothstep(.1, .6, slat), 1. - smoothstep(.03, .09, px));
      } else if (vPart == 7 && side && vSize.y > .5) { // a window sash standing open: a pale frame round glass
        vec2 rim_ = min(vec2(vSize.z, vSize.y) - at.zy, at.zy); float in_ = smoothstep(.045, .045 + px, min(rim_.x, rim_.y));
        col = mix(col, vec3(.16, .20, .21) + .16 * vBox.y, in_);
      } else if (vPart == 5) {
        vec3 q = (vBox - vec3(0., .5, .5)) * 2.;
        // The crown is round: its top and sides are only as wide as it still is there, or they would hang beside it
        float edge = length(vec2(face ? q.x : side ? q.z : q.x, side || face ? q.y : q.z)) - (face ? .72 : .30) - (face ? .5 : .35) * vnoise(flat_ * 22. + vSeed * 90.), leaf = vnoise(flat_ * 31. + vSeed * 70.);
        if (edge > 0.) discard;
        col *= (.35 + 1.2 * leaf) * mix(.6, 1.1, vBox.y);
        if (vSeed > .6) col = mix(col, vSeed > .8 ? vec3(.62, .06, .22) : vec3(.80, .74, .62), smoothstep(.74, .80, vnoise(flat_ * 37. + vSeed * 31.))); // bougainvillea and other flowers
      } else if (vPart == 8 && face) {
        // Letterboxes: rows of steel doors, each with a slot, a number and a lock
        vec2 q = (at.xy + vec2(1.2, 0.)) / vec2(.3, .16), id = floor(q), f = (fract(q) - .5) * vec2(.3, .16);
        float s = 1. - smoothstep(.004, .012, px), edge = max(abs(f.x) - .138, abs(f.y) - .068);
        col *= .82 + .22 * h21(id + vSeed) + .12 * f.y / .07;
        col = mix(col, vec3(.10), smoothstep(-px, px, edge) * mix(.35, .9, s));
        col = mix(col, vec3(.06), (1. - smoothstep(0., px, max(abs(f.x) - .085, abs(f.y - .035) - .008))) * s);
        col = mix(col, vec3(.12, .16, .30), (1. - smoothstep(0., px, max(abs(f.x + .07) - .035, abs(f.y + .02) - .014))) * s);
        col = mix(col, vec3(.75, .68, .45), (1. - smoothstep(.010, .010 + px, length(f - vec2(.10, -.02)))) * s);
      }
      else if (vPart == 9) { // a strip of concrete, with a steel grating over the drain in it
        col = vec3(.44, .42, .38) * (.55 + .9 * texture2D(uPlaster, flat_ / 1.7 + vSeed).b) * (.86 + .2 * vnoise(at.xz * vec2(1.3, 5.) + vSeed * 40.));
        if (vN.y > .5) {
          float in_ = max(abs(at.z - .29) - .11, 0.), bar_ = smoothstep(.2, .3, abs(fract(at.x / .036) - .5)), rim_ = 1. - smoothstep(.006, .006 + px, abs(abs(at.z - .29) - .115));
          col = mix(col, mix(vec3(.030, .031, .030), vec3(.27, .28, .28), mix(bar_, .45, smoothstep(.008, .02, px))), 1. - smoothstep(0., px, in_));
          col = mix(col, vec3(.30, .31, .31), rim_ * .8);
          col *= 1. - .3 * (1. - smoothstep(.006, .006 + px, abs(fract(at.x) - .5) * 1.)) * (1. - smoothstep(.01, .05, px));
        }
      }
      col = mix(col, vec3(dot(col, vec3(.33))), uData);
      diffuseColor.rgb = mix(col, col * mix(vec3(.50, .56, .74), vec3(.60, .58, .56), uStreet), uNight); // as the walls behind`,
    fragEnd: 'if (vPart == 8) outgoingLight += diffuseColor.rgb * vec3(1., .9, .7) * .5 * uNight;',
  }), inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { inner.call(m, s, r); Object.assign(s.uniforms, skins, { uInside: INSIDE, uFacing: FACING }); s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = onWall(normal);'); };
  return m;
};
const unit = () => {
  const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0.5), n = g.getAttribute('normal'), keep: number[] = [], ix = g.index!.array;
  for (let i = 0; i < ix.length; i += 3) if (n.getZ(ix[i]) > -0.5) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  g.setIndex(keep);
  return g;
};

const STANDS = 'attribute float aFloor; uniform float uShow[14];', STAND = 'transformed.y = (transformed.y + aFloor) * uLift;';
const kit = () => patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'estate-kit', {
  vertPars: `${STANDS} varying vec3 vAt;`, vert: `vAt = position; ${STAND}`, vertEnd: HIDE,
  fragPars: 'varying vec3 vAt; uniform float uNight;', frag: 'diffuseColor.rgb *= (.90 + .20 * vnoise(vAt.xz * 23. + vAt.y * 17.)) * mix(vec3(1.), vec3(.62, .60, .58), uNight);',
  fragEnd: 'outgoingLight += diffuseColor.rgb * vec3(1., .9, .7) * .35 * uNight;', // under the lamps of void decks and corridors
});
const tint = (g: THREE.BufferGeometry, colour: string) => {
  const c = new THREE.Color(colour), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), c);
const drum = (r: number, h: number, x: number, y: number, z: number, c: string, n = 12, r2 = r) => tint(new THREE.CylinderGeometry(r, r2, h, n).translate(x, y + h / 2, z), c);

/** Terrazzo table with four stools, the kind that stands in nearly every void deck. */
function table() {
  const p = [drum(0.5, 0.07, 0, 0.7, 0, '#b9b2a4', 16), drum(0.09, 0.7, 0, 0, 0, '#8f897d', 8, 0.2)];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; p.push(drum(0.17, 0.44, Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82, '#a8a193', 10, 0.13)); }
  for (let i = 0; i < 16; i++) if ((i + (i >> 2)) % 2) p.push(box(0.1, 0.006, 0.1, ((i % 4) - 1.5) * 0.1, 0.77, ((i >> 2) - 1.5) * 0.1, '#4b4640')); // a chess board set into the top
  for (const a of [0.78, 0.78 + Math.PI]) { // two of the stools have a back of bent steel tube
    const at = (across: number, y: number, h: number, w: number) => p.push(tint(new THREE.BoxGeometry(0.03, h, w).translate(0.985, y + h / 2, across).rotateY(-a), '#8d8f8e'));
    at(-0.19, 0.4, 0.46, 0.03); at(0.19, 0.4, 0.46, 0.03); for (const y of [0.56, 0.68, 0.83]) at(0, y, 0.03, 0.4);
  }
  return mergeGeometries(p);
}
/** Pots that somebody on the first floor waters: palms, crotons and money plants, in whatever pots there were. */
function plants() {
  const p: THREE.BufferGeometry[] = [], some = (i: number) => (Math.sin(i * 78.23 + 1.7) * 43758.5) % 1;
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.4 + some(i) * 0.05, z = i % 2 ? 0.16 : -0.14, r = 0.13 + 0.04 * Math.abs(some(i + 9)), h = 0.24 + 0.1 * Math.abs(some(i + 4)), tall = 0.45 + 0.75 * Math.abs(some(i + 20));
    p.push(drum(r, h, x, 0, z, ['#9a4a2c', '#3c5d78', '#a8a399', '#9a4a2c', '#5f3a26', '#c9c4b6'][i], 10, r * 0.72));
    for (let k = 0; k < 11; k++) { // leaves arch outwards from the middle
      const a = k * 2.4, lean = 0.25 + 0.55 * Math.abs(some(i * 13 + k)), l = tall * (0.6 + 0.4 * Math.abs(some(k + i * 7)));
      const g = new THREE.PlaneGeometry(0.1, l, 1, 2).translate(0, l / 2, 0), q = g.getAttribute('position');
      for (let v = 0; v < q.count; v++) { const y = q.getY(v) / l; q.setZ(v, y * y * lean * l); q.setX(v, q.getX(v) * (y > 0.9 ? 0.15 : y > 0.4 ? 1 : 0.4)); }
      g.computeVertexNormals();
      p.push(tint(g.rotateY(a).translate(x, h - 0.02, z), i === 3 && k % 2 ? '#8d3b2a' : i === 1 ? '#5c7f33' : ['#2f5a28', '#3f6d2c', '#28502a'][k % 3]));
    }
  }
  return mergeGeometries(p);
}
/** Two drinks machines side by side, no real brand. */
function machines() {
  const p: THREE.BufferGeometry[] = [];
  [['#b3231f', '#f1efe8'], ['#1f5b8f', '#f1efe8']].forEach(([c, light], i) => {
    const x = (i - 0.5) * 1.02;
    p.push(box(0.96, 1.83, 0.74, x, 0, 0, c), box(0.8, 0.98, 0.02, x, 0.72, -0.375, light), box(0.56, 0.2, 0.02, x - 0.08, 0.16, -0.375, '#17191a'), box(0.1, 0.26, 0.02, x + 0.33, 0.4, -0.375, '#2b2d2e'));
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) p.push(drum(0.034, 0.15, x + (k - 3) * 0.105, 0.8 + r * 0.31, -0.4, ['#c0392b', '#2e7d4f', '#d9a520', '#30557f', '#7a3f7d', '#d8d6cf', '#d9692a'][(k + r * 3 + i * 2) % 7], 6));
  });
  return mergeGeometries(p);
}
/** Chairs that used to be in somebody's flat, round a low table. */
function chairs() {
  const p = [box(0.8, 0.04, 0.5, 0, 0.4, -0.75, '#7a5230')];
  for (const [x, z] of [[-0.36, -0.96], [0.36, -0.96], [-0.36, -0.54], [0.36, -0.54]]) p.push(box(0.04, 0.4, 0.04, x, 0, z, '#5d3d24'));
  [['#8f2f2b', 0.56], ['#e8e6df', 0.46], ['#2f6fa3', 0.46]].forEach(([c, w], i) => {
    const s = w as number, colour = c as string, all = [box(s, 0.06, 0.46, 0, 0.4, 0, colour), box(s, 0.44, 0.05, 0, 0.46, 0.23, colour)];
    for (const e of [-1, 1]) { all.push(box(0.05, 0.2, 0.42, e * s / 2, 0.44, 0, colour)); for (const z of [-0.2, 0.2]) all.push(box(0.04, 0.4, 0.04, e * (s / 2 - 0.03), 0, z, i ? colour : '#4a3020')); }
    for (const g of all) p.push(g.rotateY([-0.55, 0.12, 0.8][i]).translate([-0.95, 0.02, 0.98][i], 0, [-0.1, 0.12, -0.25][i]));
  });
  p.push(box(0.3, 0.012, 0.21, 0.1, 0.44, -0.78, '#d9d6cb'), drum(0.035, 0.09, -0.22, 0.44, -0.72, '#d9692a', 8));
  return mergeGeometries(p);
}
function bench() {
  const p = [-0.7, 0.7].map((x) => box(0.12, 0.42, 0.42, x, 0, 0, '#9b958a'));
  for (let i = 0; i < 4; i++) p.push(box(1.9, 0.04, 0.09, 0, 0.42, (i - 1.5) * 0.115, '#8a5b36'));
  return mergeGeometries(p);
}
function bicycles() {
  const p = [box(2.4, 0.05, 0.05, 0, 0.45, 0.1, '#a7acae'), box(0.05, 0.45, 0.05, -1.15, 0, 0.1, '#a7acae'), box(0.05, 0.45, 0.05, 1.15, 0, 0.1, '#a7acae')];
  const bar = (a: number[], b: number[], c: string, r = 0.02) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), g = new THREE.BoxGeometry(r * 2, d.length(), r * 2);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    p.push(tint(g, c));
  };
  ['#a32020', '#1d4f7c', '#2b2d2f', '#3f7a4a'].forEach((c, i) => {
    const x = (i - 1.5) * 0.58;
    for (const z of [-0.5, 0.52]) p.push(tint(new THREE.RingGeometry(0.27, 0.32, 14).rotateY(Math.PI / 2).translate(x, 0.32, z), '#17181a'));
    bar([x, 0.32, 0.52], [x, 0.78, 0.22], c); bar([x, 0.78, 0.22], [x, 0.82, -0.36], c); bar([x, 0.3, 0.05], [x, 0.8, -0.34], c); bar([x, 0.3, 0.05], [x, 0.78, 0.22], c);
    bar([x, 0.32, -0.5], [x, 0.98, -0.32], c); bar([x - 0.25, 0.98, -0.3], [x + 0.25, 0.98, -0.3], '#222');
    p.push(box(0.13, 0.06, 0.25, x, 0.88, 0.26, '#1b1b1b'), box(0.3, 0.22, 0.24, x, 0.72, -0.62, '#6d7377'));
  });
  return mergeGeometries(p);
}
function board() {
  const p = [box(0.07, 2.1, 0.07, -0.9, 0, 0, '#6b7276'), box(0.07, 2.1, 0.07, 0.9, 0, 0, '#6b7276'), box(1.8, 1.15, 0.08, 0, 0.9, 0, '#5a6166'), box(1.7, 1.02, 0.1, 0, 0.96, 0, '#2f5d50')];
  for (const z of [-0.055, 0.055]) [['#f1efe6', -0.6, 1.35, 0.34, 0.46], ['#d9443a', -0.2, 1.3, 0.3, 0.42], ['#f3c94b', 0.18, 1.42, 0.34, 0.26], ['#e9eef2', 0.58, 1.3, 0.32, 0.46], ['#4c86b8', -0.5, 1.02, 0.42, 0.24], ['#f1efe6', 0.02, 1.0, 0.24, 0.3], ['#ead9e6', 0.5, 1.0, 0.4, 0.24]]
    .forEach(([c, x, y, w, h]) => p.push(box(w as number, h as number, 0.004, x as number, y as number, z, c as string)));
  return mergeGeometries(p);
}

/** Cars on the decks of car parks. White paint takes the colour of each car. */
function car() {
  // Between two level outlines, each given as half its width, front and back, and height
  const loft = ([w, f, b, y]: number[], [W, F, B, Y]: number[], colour: string, lid = false) => {
    const lo = [[-w, y, f], [w, y, f], [w, y, b], [-w, y, b]], hi = [[-W, Y, F], [W, Y, F], [W, Y, B], [-W, Y, B]], v: number[] = [];
    const quad = (a: number[], c: number[], d: number[], e: number[]) => v.push(...a, ...c, ...d, ...a, ...d, ...e);
    for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; quad(lo[k], lo[i], hi[i], hi[k]); }
    if (lid) quad(hi[3], hi[2], hi[1], hi[0]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2));
    return tint(g, colour);
  };
  const p = [
    loft([0.8, -2.05, 2.05, 0.2], [0.87, -2.17, 2.17, 0.48], '#ffffff'), loft([0.87, -2.17, 2.17, 0.48], [0.83, -2.02, 2.12, 0.74], '#ffffff'), loft([0.83, -2.02, 2.12, 0.74], [0.77, -0.95, 1.95, 0.95], '#ffffff', true),
    loft([0.76, -0.98, 1.86, 0.93], [0.6, -0.22, 1.38, 1.4], '#1b2126'), loft([0.62, -0.3, 1.42, 1.39], [0.55, -0.12, 1.25, 1.46], '#ffffff', true),
    box(0.36, 0.11, 0.05, -0.6, 0.62, -2.1, '#dfe3e6'), box(0.36, 0.11, 0.05, 0.6, 0.62, -2.1, '#dfe3e6'), box(0.3, 0.14, 0.05, -0.64, 0.64, 2.14, '#8a1515'), box(0.3, 0.14, 0.05, 0.64, 0.64, 2.14, '#8a1515'),
    box(0.7, 0.12, 0.03, 0, 0.36, -2.15, '#17191b'), box(0.46, 0.1, 0.02, 0, 0.5, 2.17, '#eeeeea'),
  ];
  for (const x of [-0.6, 0.6]) p.push(box(0.05, 0.05, 1.7, x * 1.12, 0.93, 0.45, '#ffffff'));
  for (const z of [-1.32, 1.32]) p.push(tint(new THREE.CylinderGeometry(0.31, 0.31, 1.75, 10).rotateZ(Math.PI / 2).translate(0, 0.31, z), '#141516'), tint(new THREE.CylinderGeometry(0.18, 0.18, 1.77, 8).rotateZ(Math.PI / 2).translate(0, 0.31, z), '#9ba0a4'));
  return mergeGeometries(p);
}
const PAINT = ['#e4e5e5', '#e4e5e5', '#b7babd', '#84898d', '#50555a', '#1b1d20', '#1b1d20', '#26364f', '#7c1f1f', '#2f5a68'].map((c) => new THREE.Color(c));

const MOST = 30000;
/** How many of each kind of FURNITURE at most, and how far off they are drawn. */
const SEATS = [160, 160, 160, 160, 700, 100, 60, 100], AWAY = [UNDER, UNDER, UNDER, UNDER, 130, 60, UNDER, 60];
/** One list of boxes and one of each kind of furniture, filled with whatever is around the camera. */
export class Estates {
  readonly root = new THREE.Group();
  private tiles = new Map<number, Estate>();
  private from = new THREE.Vector3(Infinity, 0, 0);
  private walls: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private things: THREE.InstancedMesh[];

  constructor(private lite: boolean) {
    const g = new THREE.InstancedBufferGeometry(), u = unit(), n = lite ? MOST / 3 : MOST;
    g.setAttribute('position', u.getAttribute('position')); g.setAttribute('normal', u.getAttribute('normal')); g.setIndex(u.index);
    for (const [k, a] of [['aAt', new Float32Array(n * 4)], ['aSize', new Float32Array(n * 4)], ['aCol', new Uint8Array(n * 4)]] as const) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    this.walls = new THREE.Mesh(g, boxes(wallTextures()));
    this.walls.customDepthMaterial = patch(new THREE.MeshDepthMaterial(), 'estateDepth', { vertPars: PLACE, vert: VERT, vertEnd: HIDE });
    const mat = kit(), depth = patch(new THREE.MeshDepthMaterial(), 'estateKitDepth', { vertPars: STANDS, vert: STAND, vertEnd: HIDE });
    this.things = [table, bench, bicycles, board, car, plants, machines, chairs].map((make, kind) => {
      const shape = make(), m = new THREE.InstancedMesh(shape, mat, SEATS[kind]);
      if (kind === FURNITURE.CAR) m.setColorAt(0, PAINT[0]);
      shape.setAttribute('aFloor', new THREE.InstancedBufferAttribute(new Float32Array(SEATS[kind]), 1));
      m.customDepthMaterial = depth;
      return m;
    });
    for (const m of [this.walls, ...this.things]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.visible = false; this.root.add(m); }
  }
  add(id: number, e: Estate) { stands.set(id, e.stand); this.tiles.set(id, e); this.from.x = Infinity; }
  drop(id: number) { stands.delete(id); if (this.tiles.delete(id)) this.from.x = Infinity; }

  /** Returns true when what is shown has changed. */
  update(camera: THREE.Camera) {
    const eye = camera.position, k = this.lite ? 0.6 : 1;
    this.enter(eye);
    if (Math.hypot(eye.x - this.from.x, eye.y - this.from.y, eye.z - this.from.z) < STEP) return false;
    this.from.copy(eye);
    const near: { e: Estate; i: number; d: number }[] = [], low = this.high(eye);
    for (const e of this.tiles.values()) for (let i = 0; i < e.cells.length; i += 5) {
      const d = Math.hypot(e.cells[i] - eye.x, e.cells[i + 1] - eye.z, low) - 35;
      if (d < REACH * k) near.push({ e, i, d });
    }
    near.sort((a, b) => a.d - b.d);
    const g = this.walls.geometry, at = g.getAttribute('aAt') as THREE.InstancedBufferAttribute, size = g.getAttribute('aSize') as THREE.InstancedBufferAttribute, col = g.getAttribute('aCol') as THREE.InstancedBufferAttribute;
    let n = 0;
    for (const { e, i, d } of near) {
      const a = e.cells[i + 2], b = Math.min(e.cells[i + (d < NEAR * k ? 4 : 3)], a + at.count - n);
      (at.array as Float32Array).set(e.at.subarray(a * 4, b * 4), n * 4); (size.array as Float32Array).set(e.size.subarray(a * 4, b * 4), n * 4); (col.array as Uint8Array).set(e.tone.subarray(a * 4, b * 4), n * 4);
      n += b - a;
      if (n >= at.count) break;
    }
    g.instanceCount = n; this.walls.visible = n > 0;
    for (const a of [at, size, col]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }

    const count = this.things.map(() => 0), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    if (low < UNDER) for (const { stand } of this.tiles.values()) for (let i = 0; i < stand.length; i += 5) {
      const x = stand[i], z = stand[i + 1], kind = stand[i + 4];
      if (!this.things[kind] || Math.hypot(x - eye.x, z - eye.z) > AWAY[kind] * k || count[kind] >= SEATS[kind]) continue;
      const m = this.things[kind], c = count[kind]++;
      m.setMatrixAt(c, m4.compose(p.set(x, 0, z), q.setFromAxisAngle(up, -stand[i + 3]), one));
      if (kind === FURNITURE.CAR) m.setColorAt(c, PAINT[Math.floor(Math.abs(Math.sin(x * 12.9898 + z * 78.233 + stand[i + 2]) * 43758.5) % PAINT.length)]);
      (m.geometry.getAttribute('aFloor') as THREE.InstancedBufferAttribute).setX(c, stand[i + 2]);
    }
    this.things.forEach((m, i) => { m.count = count[i]; m.visible = count[i] > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.geometry.getAttribute('aFloor').needsUpdate = true; });
    return true;
  }
  /** Looks for a block around the camera. */
  private enter(eye: THREE.Vector3) {
    INSIDE.value.set(0, 0, 0, 0);
    for (const { blocks: b } of this.tiles.values()) for (let i = 0; i < b.length; i += 7) {
      const x = eye.x - b[i], z = eye.z - b[i + 1];
      if (Math.abs(x) > 150 || Math.abs(z) > 150) continue;
      // Angles run anticlockwise from east, and z points south
      const c = Math.cos(b[i + 4]), s = -Math.sin(b[i + 4]), lift = U.uLift.value;
      if (Math.abs(x * c + z * s) > b[i + 2] || Math.abs(z * c - x * s) > b[i + 3] || eye.y < (b[i + 5] + 3.2) * lift || eye.y > (b[i + 5] + b[i + 6]) * lift) continue;
      INSIDE.value.set(b[i], b[i + 1], b[i + 2] + 2, b[i + 3] + 2); FACING.value.set(c, s);
      return;
    }
  }
  /** How far the camera is above street level: from high up none of this can be seen. */
  private high(eye: THREE.Vector3) {
    let low = 0;
    for (const e of this.tiles.values()) for (let i = 0; i < e.cells.length; i += 5) if (Math.abs(e.cells[i] - eye.x) < 100 && Math.abs(e.cells[i + 1] - eye.z) < 100) { low = e.at[e.cells[i + 2] * 4 + 3] * U.uLift.value; return Math.max(0, eye.y - low - 40); }
    return Math.max(0, eye.y - 60 * U.uLift.value);
  }
}

