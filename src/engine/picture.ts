import * as THREE from 'three';

/**
 * Loads a picture for a material and unpacks it away from the main thread. An ordinary texture is unpacked in the frame that
 * first shows it, which can hold that frame up for a tenth of a second.
 */
export async function picture(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  // Turned over here, because three.js cannot turn unpacked pictures over
  const t = new THREE.Texture(await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false; t.needsUpdate = true;
  return t;
}
