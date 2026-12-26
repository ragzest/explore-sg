/** Small sounds for good news, made on the spot. */
let ctx: AudioContext | undefined;
const SONGS = { place: [659, 988], step: [784], good: [523, 659, 784, 1047], bad: [330, 262] };
export function chime(name: keyof typeof SONGS) {
  try {
    ctx ??= new AudioContext();
    SONGS[name].forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * 0.11;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.13, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.55);
    });
  } catch { /* No sound here. The picture tells it as well. */ }
}
