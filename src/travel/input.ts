export type Action = 'view' | 'horn' | 'hold' | 'menu' | 'map' | 'turn' | 'reset' | 'photo' | 'routes' | 'sound' | `mode${number}`;

/** Keys, on-screen pads and looking around, turned into a few numbers. */
export class Input {
  throttle = 0; brake = 0; steer = 0; sprint = false;
  /** Set while a menu is open. */
  asleep = false;
  /** Camera offset the user is holding, radians, and the zoom factor. */
  yaw = 0; pitch = 0; zoom = 1;
  looking = false;
  /** The view stays where it was turned to. */
  still = false;
  private idle = 0;
  private held = new Set<string>();
  private pads = new Set<string>();
  private off: (() => void)[] = [];

  constructor(canvas: HTMLElement, private action: (a: Action) => void) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.closest?.('input, textarea, select');
    on(window, 'keydown', (e) => {
      if (typing(e) || document.documentElement.hasAttribute('data-landing') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (this.asleep && e.code !== 'Escape' && e.code !== 'KeyM') return;
      if (KEYS[e.code]) { this.held.add(KEYS[e.code]); e.preventDefault(); return; }
      if (e.repeat) return;
      const a = ACTIONS[e.code];
      if (a) this.action(a);
    });
    on(window, 'keyup', (e) => { this.held.delete(KEYS[e.code]); });
    on(window, 'blur', () => { this.held.clear(); this.pads.clear(); });
    let last: [number, number] | null = null;
    on(canvas, 'pointerdown', (e) => { last = [e.clientX, e.clientY]; this.looking = true; });
    on(window, 'pointermove', (e) => {
      if (!last) return;
      this.yaw += (e.clientX - last[0]) * 0.005; this.pitch = Math.max(-0.5, Math.min(1.1, this.pitch + (e.clientY - last[1]) * 0.004));
      last = [e.clientX, e.clientY]; this.idle = 0;
    });
    for (const k of ['pointerup', 'pointercancel'] as const) on(window, k, () => { last = null; this.looking = false; });
    on(canvas, 'wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.55, Math.min(this.still ? 14 : 5, this.zoom * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  }

  /** On-screen buttons: 'up', 'down', 'left' or 'right'. */
  pad(k: string, on: boolean) { if (on) this.pads.add(k); else this.pads.delete(k); }

  update(dt: number, speed: number) {
    const is = (k: string) => (this.held.has(k) || this.pads.has(k) ? 1 : 0);
    this.throttle = is('up'); this.brake = is('down'); this.steer = is('right') - is('left'); this.sprint = !!is('sprint');
    // The view swings back behind the craft once it moves and the user has let go
    if (!this.looking && !this.still && speed > 1.5 && (this.idle += dt) > 1.6) { const k = Math.exp(-dt * 2.2); this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * k; this.pitch *= k; }
  }
  release() { this.held.clear(); this.pads.clear(); }
  dispose() { this.off.forEach((f) => f()); }
}
const ACTIONS: Record<string, Action> = { KeyC: 'view', KeyV: 'view', KeyB: 'horn', KeyH: 'horn', KeyP: 'hold', Escape: 'menu', KeyM: 'map', KeyT: 'turn', KeyR: 'reset', KeyF: 'photo', KeyG: 'routes', KeyN: 'sound', Digit1: 'mode1', Digit2: 'mode2', Digit3: 'mode3', Digit4: 'mode4', Digit5: 'mode5', Digit6: 'mode6' };
const KEYS: Record<string, string> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'sprint', ShiftRight: 'sprint' };
