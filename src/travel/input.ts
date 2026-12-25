/** Keys, on-screen pads and looking around, turned into a few numbers. */
export class Input {
  throttle = 0; brake = 0; steer = 0;
  /** Camera offset the user is holding, radians, and the zoom factor. */
  yaw = 0; pitch = 0; zoom = 1;
  looking = false;
  private idle = 0;
  private held = new Set<string>();
  private pads = new Set<string>();
  private off: (() => void)[] = [];

  constructor(canvas: HTMLElement, private action: (a: 'view' | 'horn' | 'pause' | 'exit' | 'turn') => void) {
    const on = <K extends keyof WindowEventMap>(t: EventTarget, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o); this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.closest?.('input, textarea, select');
    on(window, 'keydown', (e) => {
      if (typing(e) || document.documentElement.hasAttribute('data-landing') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (KEYS[e.code]) { this.held.add(KEYS[e.code]); e.preventDefault(); return; }
      if (e.repeat) return;
      const a = ({ KeyC: 'view', KeyV: 'view', KeyH: 'horn', KeyP: 'pause', Escape: 'exit', KeyT: 'turn' } as const)[e.code];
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
    on(canvas, 'wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.55, Math.min(5, this.zoom * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  }

  /** On-screen buttons: 'up', 'down', 'left' or 'right'. */
  pad(k: string, on: boolean) { if (on) this.pads.add(k); else this.pads.delete(k); }

  update(dt: number, speed: number) {
    const is = (k: string) => (this.held.has(k) || this.pads.has(k) ? 1 : 0);
    this.throttle = is('up'); this.brake = is('down'); this.steer = is('right') - is('left');
    // The view swings back behind the craft once it moves and the user has let go
    if (!this.looking && speed > 1.5 && (this.idle += dt) > 1.6) { const k = Math.exp(-dt * 2.2); this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * k; this.pitch *= k; }
  }
  dispose() { this.off.forEach((f) => f()); }
}
const KEYS: Record<string, string> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
