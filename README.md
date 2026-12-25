<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-light.svg">
    <img src="public/brand/logo.svg" alt="Explore SG" width="360">
  </picture>
</p>

Explore Singapore in 3D: fly over the whole island, or travel through it by bicycle, scooter, car, bus, boat or cable car. Built from open data.

**[Open the live site](https://explore-sg-2026.vercel.app)**

![Marina Bay on the map, with landmarks and MRT stations labelled](docs/images/map.jpg)

![Driving down Esplanade Drive](docs/images/street.jpg)

## What you can do

- **Fly over the island.** 245,000 buildings stand on their real footprints, with hills, reservoirs, parks, the MRT and LRT lines and more than thirty hand-made landmarks. HDB blocks carry their real numbers.
- **Look things up.** Search for a block, street or MRT station, or click a building to see what is on record, including whether its height is recorded or estimated.
- **Travel through it.** Six ways to get around on real roads, paths, bus routes and waters, freely or on a guided route.
- **Change the view.** Miniature, realistic or coloured by data such as year built and storeys, by day, at dusk or at night.

| Travel by | Where it goes |
| --- | --- |
| Bicycle, electric scooter | Mapped roads, cycling paths and park connectors, no expressways |
| Car | The road network, with its one-way streets |
| Bus | About 600 public bus services and their stops, from LTA data. You can also drive the bus yourself |
| Boat | Marina Bay and its rivers, the sea around the islands, and some reservoirs. Never over land |
| Cable car | The Mount Faber and Sentosa lines, as a ride |

## Controls

**On the map:** drag to move, scroll to zoom, right-drag to turn, double-click to go closer, `/` to search. On a phone, drag, pinch and twist.

**While travelling:**

| Key | Action |
| --- | --- |
| Arrow keys or `W` `A` `S` `D` | Move and steer |
| `Space` | Brake |
| `Shift` | Go faster on the bicycle |
| Drag, scroll | Look around, zoom |
| `C` | Switch between the seat and the view from behind |
| `G` | Guided routes, or cable car lines |
| `P` | Wait, or continue, on a route |
| `T` | Turn round |
| `R` | Go back onto the road, path or water |
| `B` | Bell or horn |
| `N` | Sound on or off |
| `F` | Save a photo |
| `1` to `6` | Change how you travel |
| `Esc` | Menu, with the time of day |
| `M` | Back to the map |

## Run it

```sh
npm install
npm run dev
```

Needs Node 20.19 or newer. The processed map data is in the repository, so there is nothing else to download and there are no environment variables.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local server |
| `npm test` | Checks the app and its data |
| `npm run build` | Type check and production build into `dist` |
| `npm run preview` | Serve the production build |

You need Python only to rebuild the map data: see [Refresh](docs/DATA.md#refresh).

Vercel deploys `main` to the live site and gives each pull request a preview. To host your own copy, import the repository at [vercel.com/new](https://vercel.com/new) and accept the defaults.

## How it is built

React and three.js in the browser, Vite for the build, and Python scripts that turn open datasets into small static files. There is no server.

| Folder | What is in it |
| --- | --- |
| `src/engine` | The 3D map |
| `src/travel` | Ways to travel |
| `src/city`, `pipeline/city` | City parts, such as petrol stations, building names and traffic |
| `src/ui`, `src/landing` | Panels and the title screen |
| `pipeline` | Scripts that make the map data |
| `public` | The map data and the logo |

- [Architecture and performance](docs/ARCHITECTURE.md)
- [Data sources, licences and how to refresh them](docs/DATA.md)
- [Building standards, and how to add a part of the city](docs/STANDARDS.md)
- [Checks](docs/CHECKS.md): against official registers, and that everything stands and moves where it can
- [Streets](docs/STREETS.md), [landmarks](docs/LANDMARKS.md), and a note for each [city part](docs/city)
- [Logo and title screen](docs/BRAND.md)

## What is real and what is not

Positions, outlines and routes come from published data. Many heights are estimates, and so are the heights of flyovers. Wall designs, vehicles, ships and most small details are made up to fit. The app says which is which under **About the data**, and [docs/DATA.md](docs/DATA.md) explains how each was worked out.

This is a hobby project, not an official map, and not for navigation.

## Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), through [Overture Maps](https://overturemaps.org).
- Contains information from HDB, LTA, NParks, SLA and URA datasets, from [data.gov.sg](https://data.gov.sg) and [LTA DataMall](https://datamall.lta.gov.sg), under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence). Bus data by way of [sgbusdata](https://github.com/cheeaun/sgbusdata).
- HDB street codes linked with help from the [NUS Urban Analytics Lab HDB 3D model](https://github.com/ualsg/hdb3d-data).
- Heights with no record from [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/) (CC BY 4.0).
- Low ground produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The full list, with dates and licences, is in [docs/DATA.md](docs/DATA.md) and in the app.
