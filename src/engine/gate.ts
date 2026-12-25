import type * as THREE from 'three';

interface Program { getUniforms(): unknown; isReady(): boolean }
const LATER = { later: true };

/**
 * Keeps new shaders from freezing the picture. three.js uses a shader the moment something needs it, and the browser then
 * stops everything until the driver has compiled it: up to four seconds on a fast Mac. Behind this gate the driver compiles in
 * the background, and whatever needs the shader is left out of the picture until it is done, usually well under a second.
 */
export class Gate {
  private open = false;
  /** Things left out of the last picture, and of the last shadow map. */
  waiting = 0;
  shadows = 0;
  /** Shaders that something waited for since the city opened. Each one can freeze the picture. */
  stalled = 0;
  private city: THREE.Scene | null = null;
  private now = false;

  constructor(private renderer: THREE.WebGLRenderer) {
    const gate = this, list = renderer.info.programs as unknown as Program[], draw = renderer.renderBufferDirect;
    // Every new program passes through this list before it is first used
    list.push = function (this: Program[], ...added: Program[]) { for (const p of added) gate.guard(p); return Array.prototype.push.apply(this, added); };
    renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      // Pictures that a part makes for itself in the middle of a frame are made once, so they do wait
      gate.now = gate.open && ((scene as unknown) === null || scene === gate.city);
      try { draw.call(renderer, camera, scene, geometry, material, object, group); } catch (e) {
        if (e !== LATER) throw e;
        gate.waiting++;
        if (scene as unknown === null) gate.shadows++; // the shadow map passes no scene
      }
    };
  }
  private guard(p: Program) {
    const uniforms = p.getUniforms;
    p.getUniforms = () => {
      if (this.now && !p.isReady()) throw LATER;
      if (this.city && !p.isReady()) this.stalled++;
      p.getUniforms = uniforms; // from here on nothing is in the way
      return uniforms.call(p);
    };
  }
  /** Draws without ever waiting for a shader. */
  render(scene: THREE.Scene, camera: THREE.Camera) {
    this.open = true; this.city = scene; this.waiting = this.shadows = 0;
    try { this.renderer.render(scene, camera); } finally { this.open = this.now = false; }
  }
}
