# Cable cars

Both lines of the Singapore Cable Car: the Mount Faber Line (Faber Peak, HarbourFront, Sentosa) and the Sentosa Line (Siloso Point, Imbiah Lookout, Merlion).

- **Route, towers and stations:** OpenStreetMap through Overture, ODbL. The Faber Peak station is 33 m from the Singapore Tourism Board's position for the cable car.
- **Cable heights, Mount Faber Line:** 93 m above the sea at Mount Faber, 80 m at Tower 1, 69 m at HarbourFront, 88 m at Tower 2 and 47 m at Sentosa. Cabins 67 and 51, speeds 5 and 4 m/s, and the seven SkyOrb cabins added in March 2024. All from [Wikipedia](https://en.wikipedia.org/wiki/Singapore_Cable_Car), read on 25 December 2026. The heights fit the terrain: every support comes out above the ground, and the sea crossing clears 60 m.
- **Made up:** the sag (3% of each span, at most 16 m), Sentosa Line heights (9 m above ground at stations, 16 m at towers), and the look of cabins, towers and stations.
- **Replaced:** the mapped Faber Peak building, which has no height on record and was guessed tall enough to bury the station, and small outlines around tower feet.
- **The ride:** `src/travel/modes/cablecar.ts` takes the user along the same cable, at the real speed, in either line's full circle. The 7 second stop at each station, the sounds and the inside of the cabin are made up. The cabin the user is in hides the drawn cabin it would otherwise run through.
- **Gaps:** the other cabins do not slow down or open their doors at stations. The SkyRide chairlift is not drawn.
