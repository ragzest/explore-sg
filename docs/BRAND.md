# Logo and title screen

The logo is the name in Bricolage Grotesque ExtraBold, with the "o" replaced by the little red dot. The white road through the dot is an S.

| Use | File |
| --- | --- |
| On light backgrounds | `public/brand/logo.svg` |
| On dark backgrounds | `public/brand/logo-light.svg` |
| Small sizes, avatar, favicon | `public/brand/mark.svg` |
| App icons | `public/brand/icon-180.png`, `icon-512.png` |
| Link preview | `public/brand/share.jpg` |
| In code | `<Logo />` from `src/landing/Logo.tsx`, text follows `currentColor` |

Red `#e0342b`, ink `#0f2f38`, cream `#fff6e6`. The dot stays red on every background. `pipeline/logo.py` redraws the files.

## Title screen

`src/landing/` draws six places on one line: Marina Bay, Kampong Glam, Toa Payoh, East Coast, MacRitchie and Sentosa. The ride travels from one to the next by itself until the person chooses, and driving far enough also reaches the next. Each place is one entry in `src/landing/places.ts`: its picture (`far` and `near`), where rides start in the city, and which rides fit there. `tall` keeps a place below the logo on small screens.

Marina Bay is the skyline as seen from the Marina East shore. Building bearings, widths and heights come from the app's own tiles through `pipeline/skyline.py`, so rerun that after `build.py`. Heights are drawn 1.25 times taller, as in the miniature. Marina Bay Sands, the Flyer, the domes, the Supertrees and the other landmarks are drawn by hand at their true bearing. The Supertrees are drawn a further 1.35 times taller. The sky follows the clock in Singapore. A sky picked there carries into the city, which otherwise opens in daylight.

It shows when the address has no `#view` and no `?still`. Dispatch `explore-sg:title` on `window` to open it again. While it is open `<html>` carries `data-landing` and the engine rests.

The person picks a ride there, with the buttons or the keys 1 to 6, and it drives into the picture. The rides, walkers, otters and palms are in `src/landing/cast.ts`, and a new travel mode needs an entry in `RIDES` in that file. Below the places and the rides are three ways in, always in this order: explore, the game in the middle, the map on the right. Each says what it leads to, and the first one starts the chosen ride in the chosen place. At night Marina Bay Sands has its light beams, and a tap on the evening sky sets off fireworks. The buttons decide how much room is left for the scene, so a taller button bar moves the picture up by itself.
