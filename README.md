# Explore SG

Singapore as an interactive 3D miniature, in the browser. 245,000 buildings on their real footprints, HDB blocks with their numbers painted on, the MRT network, reservoirs, parks and over thirty landmarks. Built from open data.

## Run it

```sh
npm install
npm run dev
```

Needs Node 20.19 or newer. The processed map data is in `public/data`, so nothing else is required. There are no environment variables.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local server |
| `npm test` | Geometry, search and data checks |
| `npm run build` | Type check and production build into `dist` |
| `npm run preview` | Serve the production build |

## Deploy on Vercel

Import the repository at [vercel.com/new](https://vercel.com/new). `vercel.json` sets everything, so accept the defaults.

## Controls

Drag to move, scroll to zoom, right-drag to turn, double-click to go closer. Press `/` to search. Click any building for its details.

Pick **Bicycle**, **Electric scooter** or **Car** on the left to travel at street level. Arrow keys or WASD move, `C` changes between the seat and the view from behind, `T` turns round, `B` sounds the bell or horn, `Shift` goes faster on the bicycle, `Esc` opens the menu with the time of day, and `M` goes back to the map. **Cable car** is a ride rather than a drive: it follows the real Mount Faber and Sentosa lines, and `G` changes line.

## More

- [Data sources, licences and how to refresh them](docs/DATA.md)
- [Architecture and performance](docs/ARCHITECTURE.md)
- [Building standards, and how to add a part of the city](docs/STANDARDS.md)
- [What is checked against official registers, and known errors](docs/CHECKS.md)

## Credits

Map data © OpenStreetMap contributors (ODbL), through Overture Maps. HDB outlines and records, SLA contour lines and URA Master Plan 2025 layers, from data.gov.sg under the Singapore Open Data Licence. Street codes linked with help from the NUS Urban Analytics Lab HDB 3D model. Heights with no record from Google Open Buildings 2.5D Temporal (CC BY 4.0). Low ground produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. This is a hobby project, not an official map.
