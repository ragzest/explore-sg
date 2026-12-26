# Light and weather

- **Hours.** `palette.ts` holds the three looks (day, dusk, night) and `hours.ts` mixes them for any hour. `top`, `horizon` and `sun` colour the map. `zenith`, `haze` and `glow` colour the sky seen from the street, and `uStreet` blends from one to the other.
- **Sky.** `sky.ts` draws one dome: blue that pales into haze, a sheet of clouds, heaps of cloud at the horizon, the sun, and the colours round a low sun. The noise for the clouds is worked out once (`puffs`), so a pixel costs eleven texture reads and no loops.
- **Haze.** `air.ts` adds haze to the fog that every three.js material already has, so it needs no new shader. `AIR.x` is the share of light lost per metre: 1/13000 by day. Fog is mixed in after tone mapping, so `shown()` in `Engine.ts` works out the colour that the dome ends up with.
- **Shadows.** The same file replaces the sampling of the shadow map: nine weighted samples on a grid in place of five random ones, which showed as dots.
- **Uniforms for everybody** (in `U`, `materials.ts`): `uSky` horizon, `uZenith` overhead, `uSunDir`, `uNight`, `uCloud`, `uRain`, `uWet`, `uFlash`. Weather never switches a define, because a new shader in a ride freezes the picture.
- Look at the sky by day, dusk and night, facing the sun and away from it, and from a boat, before changing a colour here: everything in the city is lit by it.
