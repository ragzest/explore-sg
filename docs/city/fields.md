# Running tracks and football fields

`pipeline/city/fields.py`, drawn by `src/city/fields` with the shared material of the street furniture.

- **Recorded:** where each running track and field lies, its outline and the sport, from OpenStreetMap through Overture Maps (ODbL). 37 tracks and 139 fields, most of them in schools.
- **Estimates:** the number of lanes where the map does not give it (from the width of the mapped band, or the length of the track), the lines inside a field, which follow the usual markings and shrink with small fields, the goals, and the colours. Bends mapped with a few points are rounded.
- **Left out:** tracks and fields under a roof or on a road, outlines that are no oval or no rectangle, and fields under 900 m², which `play.py` draws as courts.
- **Gaps:** OpenStreetMap does not have the track or field of every school. Schools without one keep plain ground.
- **Order:** after the building tiles and the streets.
- **Checked:** the tracks of two schools and the field of Hougang Stadium, against the middle of their plots in URA's Master Plan 2019.
