import { hiss, noise } from '../sounds';
import type { Sound } from '../types';

/** A helicopter: the beat of its blades, the whine of the turbine, the tail, and the wind. All of it made here, nothing to download. */
export function rotorSound(a: AudioContext, out: AudioNode): Sound {
  // The beat is noise and a low tone, let through once for every blade
  const beat = a.createGain(), chop = a.createGain(), wave = a.createOscillator(), shape = a.createWaveShaper(), depth = a.createGain(), air = noise(a, 3), dull = a.createBiquadFilter(), low = a.createOscillator(), lowGain = a.createGain(), muffle = a.createBiquadFilter();
  const curve = new Float32Array(257); for (let i = 0; i < 257; i++) curve[i] = Math.max(0, (i / 128 - 1)) ** 2.4;
  shape.curve = curve; wave.type = 'sine'; wave.frequency.value = 19; wave.connect(shape).connect(depth); depth.gain.value = 1; chop.gain.value = 0.12; depth.connect(chop.gain);
  dull.type = 'lowpass'; dull.frequency.value = 240; dull.Q.value = 0.9; air.connect(dull).connect(chop);
  low.type = 'triangle'; low.frequency.value = 39; lowGain.gain.value = 0.5; low.connect(lowGain).connect(chop);
  muffle.type = 'lowpass'; muffle.frequency.value = 6000; beat.gain.value = 0; chop.connect(beat).connect(muffle).connect(out);
  const whine = a.createOscillator(), whine2 = a.createOscillator(), wg = a.createGain(), tail = a.createOscillator(), tg = a.createGain(), tf = a.createBiquadFilter();
  whine.type = 'sine'; whine2.type = 'sine'; wg.gain.value = 0; whine.connect(wg); whine2.connect(wg); wg.connect(muffle);
  tail.type = 'sawtooth'; tf.type = 'lowpass'; tf.frequency.value = 420; tg.gain.value = 0; tail.connect(tf).connect(tg).connect(muffle);
  const jet = hiss(a, muffle, 'bandpass', 2600, 0.8), wind = hiss(a, out, 'bandpass', 500, 0.5);
  air.start(); for (const o of [wave, low, whine, whine2, tail]) o.start();
  return {
    update(m) {
      const s = m.air; if (!s) return;
      const t = a.currentTime, r = s.rotor, v = m.speed, set = (p: AudioParam, x: number, k = 0.12) => p.setTargetAtTime(x, t, k), inside = m.view === 'first', far = m.view === 'high' ? 0.7 : 1;
      set(wave.frequency, Math.max(0.6, 19 * r)); set(low.frequency, Math.max(8, 39 * r));
      // Blades slap when they are pulled hard, and most in a descent through their own wash
      const work = s.pull + Math.max(0, -s.climb) * 0.03;
      set(beat.gain, r ** 1.6 * (0.55 + 0.45 * work) * (inside ? 0.6 : 0.8) * far); set(dull.frequency, (150 + 190 * work) * (0.4 + 0.6 * r)); set(muffle.frequency, inside ? 1500 : 6500);
      set(whine.frequency, 300 + 1150 * r); set(whine2.frequency, 460 + 1760 * r); set(wg.gain, r > 0.02 ? 0.006 + 0.004 * s.pull : 0);
      set(tail.frequency, 20 + 82 * r); set(tg.gain, r * r * 0.035 * far);
      jet.set(r * 0.035 * (0.6 + 0.4 * s.pull) * far, 1500 + 1900 * r); wind.set(Math.min(0.12, v * v * 0.000028) * (inside ? 0.8 : 1), 300 + v * 11);
    },
    stop() { air.stop(); for (const o of [wave, low, whine, whine2, tail]) o.stop(); jet.stop(); wind.stop(); },
  };
}
