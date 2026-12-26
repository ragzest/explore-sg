# Shop names

`pipeline/city/shopnames.py`, drawn by `src/city/shopnames`. Real names of shops, clinics and eating places, on boards over the shop fronts.

- **Source:** Overture Places, release in `pipeline/config.py`. Every record names its own source and licence: Meta, Microsoft and AllThePlaces (CDLA-Permissive-2.0, AllThePlaces CC0 1.0) and Foursquare (Apache-2.0). Records from other sources are left out.
- **Recorded:** the name, the kind of place and the building it is in.
- **Made up:** which shop front of the building a name hangs over, the colours, the typeface and the shape of the sign. A sign never copies a logo or the lettering of a firm.
- **Freshness:** a record counts if Overture is at least 55% sure that the place exists and it was updated since June 2025, or if it is 95% sure. Some shops will have closed since, and nobody here can tell which.
- **Left out:** places on another floor (from the unit number, and "30B" on shophouses), offices, homes, cash machines, stalls, home businesses under HDB blocks without a ground floor unit, names in letters that the sheet does not have, and names longer than 28 letters.
- **Tidied:** company forms such as "Pte Ltd", branch names after a dash or an @, and what stands in brackets. Chinese characters go on a second line.

## How a name finds its shop front

`bays()` in `shopfronts.py` lists every shop front that the walls show, malls and offices included. The places with a ground floor unit and the most certain ones choose first. Each takes the free front of its building that costs least: metres from its point, 6 more if the wall shows another trade there, 10 more if no road runs in front. Under a block it may be up to 45 m away, because the record often marks the middle of the block. On shophouses, 14 m. In a large mall many records only give the middle of the building, so a shop that is known to be on the ground floor and is still without a place gets a free front of that mall: the name and the mall are right, the wall is a guess. Fronts that are left then go to shops of the mall whose record names no floor. Such a shop may really be upstairs. Food court stalls, basement units and clinics are left out (`INNER`).

What the shop sells comes from its name, or else from its kind (`BY_NAME`, `KIND` and `BY_KIND`). For a plain "restaurant" nothing says what they cook, so it gets one of five rooms. The part writes the trades of the shops near the rider into a small map (`src/engine/trades.ts`), and the wall shader looks there first. So the goods behind the glass suit the name. `shopfronts.py` reads the same trades for what stands outside.

**Old quarters.** In Little India, Kampong Glam and Chinatown (URA's subzones), four in five shophouse fronts without a name on record get a plain sign with a trade that the quarter is known for, such as sarees, spices, carpets or dried seafood (`QUARTERS`), with a second line in Tamil or Chinese. Which front sells what is made up, and no such sign names a shop.

**Any other shop front without a name on record** keeps a plain sign with its trade, in one of 16 pairs of colours (`signPaint()` in `src/engine/facades.ts`).

## How it is drawn

- `public/textures/letters.webp` holds distance fields of the letters: Latin in Inter, Liberation Serif and Carlito, and the Chinese characters that at least two signs need in WenQuanYi Zen Hei. Tamil letters join, so whole words in FreeSerif are cut into cells side by side. Letters stay sharp up close.
- One mesh for each block of 500 m, all letters within 110 m, plain boards to 260 m.

## How it runs

Run `shopnames.py` (25 seconds) before `shopfronts.py`, after the building tiles change: `sites.py`, `hawkers.py`, `shopnames.py`, `shopfronts.py`, `names.py`, then `people.py shops`. It needs `data/raw/place.parquet` from `pipeline/download.py`.
