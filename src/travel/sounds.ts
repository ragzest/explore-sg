import type { Motion, Sound } from './types';

/** Sounds are made in the browser from noise and oscillators, so there is nothing to download. */
export function noise(a: AudioContext, seconds = 2) {
  const b = a.createBuffer(1, a.sampleRate * seconds, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = a.createBufferSource();
  s.buffer = b; s.loop = true;
  return s;
}
/** A filtered hiss whose loudness and pitch can follow speed. */
export function hiss(a: AudioContext, out: AudioNode, type: BiquadFilterType, freq: number, q = 0.7) {
  const n = noise(a), f = a.createBiquadFilter(), g = a.createGain();
  f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
  n.connect(f).connect(g).connect(out); n.start();
  return { set(gain: number, frequency = freq) { g.gain.setTargetAtTime(gain, a.currentTime, 0.1); f.frequency.setTargetAtTime(frequency, a.currentTime, 0.1); }, stop() { n.stop(); } };
}
/** Set while src/city plays the real surroundings, so birds are not heard twice. */
export const surroundings = { on: false };
/** Birds by day, crickets by night. A stand-in for when the surroundings are not playing. */
export function outdoors(a: AudioContext, out: AudioNode) {
  let next = a.currentTime + 2;
  return (m: Motion) => {
    if (surroundings.on || a.currentTime < next || a.state !== 'running') return;
    const night = m.night > 0.5, t = a.currentTime + 0.05, g = a.createGain(), o = a.createOscillator(), pan = a.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8; o.type = 'sine';
    o.connect(g).connect(pan).connect(out); g.gain.value = 0;
    const n = night ? 5 : 2 + Math.floor(Math.random() * 4), base = night ? 4300 : 2100 + Math.random() * 1500, len = night ? 0.045 : 0.1, loud = night ? 0.012 : 0.03;
    for (let i = 0; i < n; i++) {
      const s = t + i * (night ? 0.07 : 0.16);
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(loud, s + len * 0.3); g.gain.linearRampToValueAtTime(0, s + len);
      o.frequency.setValueAtTime(base, s); if (!night) o.frequency.linearRampToValueAtTime(base * (0.75 + Math.random() * 0.6), s + len);
    }
    o.start(t); o.stop(t + n * 0.2 + 0.2);
    next = a.currentTime + (night ? 0.8 : 1.5) + Math.random() * (night ? 1.5 : 5);
  };
}
const tone = (a: AudioContext, out: AudioNode, type: OscillatorType, freq: number, at: number, len: number, gain: number, decay = false) => {
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq; o.connect(g).connect(out);
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.01);
  if (decay) g.gain.exponentialRampToValueAtTime(0.0005, at + len); else { g.gain.setValueAtTime(gain, at + len - 0.04); g.gain.linearRampToValueAtTime(0, at + len); }
  o.start(at); o.stop(at + len + 0.02);
};

/** A knock against something solid. `power` is 0 to 1. */
export function thud(a: AudioContext, out: AudioNode, power: number) {
  const t = a.currentTime, n = noise(a, 0.4), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(900 * power + 250, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.25);
  g.gain.setValueAtTime(0.5 * power, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.32);
  tone(a, out, 'sine', 70, t, 0.22, 0.35 * power, true);
}

/** Combustion engine with gears. `pitch` below 1 suits a bus. */
export function engineSound(a: AudioContext, out: AudioNode, o = { pitch: 1, horn: [420, 530] }): Sound {
  const f = a.createBiquadFilter(), g = a.createGain(), low = a.createOscillator(), high = a.createOscillator(), hg = a.createGain();
  f.type = 'lowpass'; f.frequency.value = 300; f.Q.value = 1.2; g.gain.value = 0; hg.gain.value = 0.35;
  low.type = 'sawtooth'; high.type = 'square';
  low.connect(f); high.connect(hg).connect(f); f.connect(g).connect(out); low.start(); high.start();
  const tyres = hiss(a, out, 'lowpass', 500), wind = hiss(a, out, 'bandpass', 900, 0.5), nature = outdoors(a, out);
  const gears = [0, 5, 10, 16, 23, 60];
  return {
    update(m) {
      const v = Math.abs(m.speed), k = gears.findIndex((s, i) => v >= s && v < gears[i + 1]), t = a.currentTime;
      const rev = 0.22 + 0.78 * Math.min(1, (v - gears[k] * 0.55) / (gears[k + 1] - gears[k] * 0.55)), hz = (30 + 95 * rev) * o.pitch, inside = m.view === 'first' ? 0.65 : 1;
      low.frequency.setTargetAtTime(hz, t, 0.09); high.frequency.setTargetAtTime(hz * 2.01, t, 0.09);
      f.frequency.setTargetAtTime((180 + 700 * rev * (0.4 + 0.6 * m.throttle)) * inside, t, 0.12);
      g.gain.setTargetAtTime((0.05 + 0.09 * m.throttle + 0.03 * rev) * inside, t, 0.12);
      tyres.set(Math.min(0.2, v * 0.007) * inside, 250 + v * 26); wind.set(Math.min(0.07, v * v * 0.0001), 500 + v * 22);
      nature(m);
    },
    horn() { for (const h of o.horn) tone(a, out, 'sawtooth', h, a.currentTime, 0.42, 0.09); },
    stop() { low.stop(); high.stop(); tyres.stop(); wind.stop(); },
  };
}

/** Tyres on tarmac, the freewheel, and wind in the ears. */
export function cycleSound(a: AudioContext, out: AudioNode): Sound {
  const wind = hiss(a, out, 'bandpass', 500, 0.6), tyres = hiss(a, out, 'highpass', 2200), nature = outdoors(a, out);
  let ticks = 0;
  return {
    update(m) {
      const v = Math.abs(m.speed);
      wind.set(Math.min(0.12, v * v * 0.0013), 350 + v * 45); tyres.set(Math.min(0.018, v * 0.002));
      nature(m);
      // The freewheel only ticks when the pedals stop
      const n = Math.floor(m.distance / 0.22);
      if (n !== ticks && !m.throttle && v > 0.8) tone(a, out, 'square', 2600, a.currentTime, 0.012, 0.012);
      ticks = n;
    },
    horn() { for (const [d, f] of [[0, 2350], [0.13, 2350]]) for (const k of [1, 2.76]) tone(a, out, 'sine', f * k, a.currentTime + d, 0.9, 0.09 / k, true); },
    stop() { wind.stop(); tyres.stop(); },
  };
}

/** The whine of a small electric motor over the sounds of a bicycle. */
export function scooterSound(a: AudioContext, out: AudioNode): Sound {
  const ride = cycleSound(a, out), o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain(), g2 = a.createGain();
  o.type = 'triangle'; o2.type = 'sine'; g.gain.value = g2.gain.value = 0;
  o.connect(g).connect(out); o2.connect(g2).connect(out); o.start(); o2.start();
  return {
    update(m) {
      const v = Math.abs(m.speed), t = a.currentTime, on = Math.min(1, v / 1.5);
      // The motor never freewheels, so the ticking of a bicycle is left out
      ride.update({ ...m, throttle: 1 });
      o.frequency.setTargetAtTime(120 + v * 62, t, 0.08); o2.frequency.setTargetAtTime(480 + v * 190, t, 0.08);
      g.gain.setTargetAtTime(on * (0.012 + 0.026 * m.throttle), t, 0.1); g2.gain.setTargetAtTime(on * (0.002 + 0.006 * m.throttle), t, 0.1);
    },
    horn: () => ride.horn?.(),
    stop() { ride.stop(); o.stop(); o2.stop(); },
  };
}
