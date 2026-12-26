# Light and weather

- **Hours.** `palette.ts` holds the three looks (day, dusk, night) and `hours.ts` mixes them for any hour. `top`, `horizon` and `sun` colour the map. `zenith`, `haze` and `glow` colour the sky seen from the street, and `uStreet` blends from one to the other.
- **Sky.** `sky.ts` draws one dome: blue that pales into haze, a sheet of clouds, heaps of cloud at the horizon, the sun, and the colours round a low sun. The noise for the clouds is worked out once (`puffs`), so a pixel costs eleven texture reads and no loops.
- **Haze.** `air.ts` adds haze to the fog that every three.js material already has, so it needs no new shader. `AIR.x` is the share of light lost per metre: 1/13000 by day. Fog is mixed in after tone mapping, so `shown()` in `Engine.ts` works out the colour that the dome ends up with.
- **Shadows.** The same file replaces the sampling of the shadow map: nine weighted samples on a grid in place of five random ones, which showed as dots.
- **Street lamps.** `halos.ts` collects the lamps within 900 m. It draws the glow round each in one call, and `lamplight.ts` draws them from above into a small picture (560 m wide) that every material made with `patch()` reads: road, grass, walls, people, vehicles. Any number of lamps costs one texture read, and nothing by day. Lamps further off still have the flat pools of `roadside-layer.ts`.
- **Windows after dark.** `rooms()` in `facades.ts`: offices light a few whole floors in stretches, homes about a third of their rooms, unevenly bright. `afar()` does the same for distant towers.
- **Uniforms for everybody** (in `U`, `materials.ts`): `uSky` horizon, `uZenith` overhead, `uSunDir`, `uNight`, `uCloud`, `uRain`, `uWet`, `uFlash`. Weather never switches a define, because a new shader in a ride freezes the picture.
- Look at the sky by day, dusk and night, facing the sun and away from it, and from a boat, before changing a colour here: everything in the city is lit by it.
