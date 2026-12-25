# Container ports

- **Sources:** ports, quays and lanes from OpenStreetMap through Overture Maps (ODbL). Heights of June 2023 seen by satellite from Google's Open Buildings 2.5D Temporal (CC BY 4.0).
- **Recorded:** the quay lines and yard lanes of Pasir Panjang, Brani, Keppel, Tuas, Jurong Port and the Jurong Island terminal.
- **Placed by satellite:** 224 quay cranes and 28 ships stand where something tall showed at the quay in June 2023. Cranes roll and ships leave, so this is one likely day, not today. At Tuas and Jurong Port, stacks stand only where the satellite saw something.
- **Made up:** every container, its colour and the height of its stack, the yard cranes, the paint of the cranes, and which way each ship points. Yards at Pasir Panjang, Brani and Keppel are filled between the mapped lanes.
- **Replaced:** 2,432 unnamed outlines. In the container terminals, computers traced stacks and cranes as houses, so those that nobody has checked are hidden. A few may be real sheds.
- **Boats keep clear.** `keep.bin` holds the ship outlines, so run `pipeline/waters.py` after this.
- **Gaps:** Keppel and Brani have been moving to Tuas since 2023, so they are probably emptier now than drawn. No lorries or light masts yet. Oil jetties are in [jetties](jetties.md).
- **Look:** `src/city/ports/index.ts`. A stack is one box, and the shader draws its containers. Far away, up to six bays share a box.
