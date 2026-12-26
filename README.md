<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-light.svg">
    <img src="public/brand/logo.svg" alt="Explore SG" width="360">
  </picture>
</p>

Explore Singapore in 3D: fly over the whole island, travel through it by bicycle, scooter, car, bus, boat, cable car or helicopter, or play missions in it. Built from open data.

[![Code: MIT](https://img.shields.io/badge/code-MIT-e0342b)](LICENSE)
[![Map data: ODbL and others](https://img.shields.io/badge/map%20data-ODbL%20and%20others-0f2f38)](THIRD_PARTY_NOTICES.md)
[![Contributions welcome](https://img.shields.io/badge/contributions-welcome-2f7d5b)](CONTRIBUTING.md)

**[Open the live site](https://explore-sg-2026.vercel.app)** · [Contribute](CONTRIBUTING.md) · [Architecture](docs/ARCHITECTURE.md) · [Data](docs/DATA.md) · [Roadmap](docs/ROADMAP.md) · [Licences](THIRD_PARTY_NOTICES.md)

![Marina Bay on the map, with landmarks and MRT stations labelled](docs/images/map.jpg)

![Driving down Esplanade Drive](docs/images/street.jpg)

## Three ways to enjoy it

- **Explore.** Pick a place and a ride on the title screen and go through the streets at your own pace. Traffic, trains, people and birds are about.
- **Map.** Look over the whole island from above, search it, and click a building to see what is on record.
- **Game.** The same city with missions, places to find and vehicles to win. Explore and Map show nothing of it.

You can change between them at any time.

## Features

- **The whole island.** 245,000 buildings stand on their mapped outlines, with hills, reservoirs, parks, the MRT and LRT lines and more than thirty hand-made landmarks. HDB blocks carry their real numbers, and many shops their real names.
- **Go to any address.** Type an address, postal code, block or place. The app plans the way by car or bicycle on the mapped roads and paths, shows the turns, and drives you there, or lets you do the driving. Leave the route and it plans a new one. All of this runs in your browser.
- **Choose your vehicle.** Seven cars, two of them taxis, and four bicycles, in several colours. They are our own designs, without badges.
- **Weather and light.** Any hour of the day on a slider. Rain brings wet, mirroring roads, and a thunderstorm brings lightning, with thunder that arrives later from further away. You choose the weather: it is not the real weather of the moment.
- **Sound.** Traffic, trains, planes, hawker centres, playgrounds, birds, rain and thunder, each from where it is. Only while you travel, not on the map.
- **Game Mode.** Missions on real routes, more than 300 places to find, daily and weekly challenges, a passport that fills up, a garage, and links that let a friend race your ride. Progress stays in your browser, without an account.
- **Looks for the map.** Miniature, realistic, or coloured by data such as year built and storeys.

| Travel by | Where it goes |
| --- | --- |
| Bicycle, electric scooter | Mapped roads, cycling paths and park connectors, no expressways |
| Car | The road network, with its one-way streets |
| Bus | About 600 public bus services and their stops, from LTA data. You can also drive the bus yourself |
| Boat | Marina Bay and its rivers, the sea around the islands, and some reservoirs. Never over land |
| Cable car | The Mount Faber and Sentosa lines, as a ride |
| Helicopter | Anywhere, from the rooftops to 1,500 m, with guided sightseeing flights. It climbs over buildings by itself |

## Controls

**On the map:** drag to move, scroll to zoom, right-drag to turn, double-click to go closer. `/` or `Ctrl`/`Cmd` + `K` opens the search. On a phone, drag, pinch and twist.

**While travelling:** on a phone, use the buttons on the screen.

| Key | Action |
| --- | --- |
| Arrow keys or `W` `A` `S` `D` | Move and steer |
| `Space`, `S` or down arrow | Brake, then back up |
| `Shift` | Go faster on a bicycle, or past a red light |
| Drag, scroll | Look around, zoom |
| `C` or `V` | Next camera: from behind, from the seat, from above, free |
| `B` or `H` | Bell or horn |
| `P` | Wait, or continue, on a route |
| `T` | Turn round |
| `R` | Go back onto the road, path or water |
| `G` | Guided routes, or cable car lines |
| `N` | Sound on or off |
| `F` | Save a photo |
| `1` to `7` | Bicycle, scooter, car, bus, boat, cable car, helicopter |
| `Esc` | Menu, with the time of day, the weather and all keys |
| `M` | Back to the map |

**In the helicopter** let go of everything to hover. On a phone, the left thumb flies forward, back and round, the right thumb up, down and sideways.

| Key | Action |
| --- | --- |
| `W` `S`, `A` `D` | Forward and back, turn |
| `Space`, `Shift` | Climb, descend and land |
| `Q`, `E` | Slide sideways |
| `C` | Next camera: behind, cockpit, cinematic, orbit |
| `R` | Level off at sightseeing height |
| `G`, `P` | Sightseeing flights, hover on one |

## Quick start

You need [Git](https://git-scm.com) and [Node](https://nodejs.org) 20.19 or 22.12 and newer.

```sh
git clone --depth 1 https://github.com/ragzest/explore-sg.git
cd explore-sg
npm install
npm run dev
```

Open the address it prints. The processed map data is in the repository, so there is nothing else to download, no account and no key.

`--depth 1` leaves out the history. With it the download is about 150 MB, without it about 1.1 GB, because old versions of the map files are in there. `git fetch --unshallow` gets the rest later.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local server that follows your changes |
| `npm test` | Checks the app and its data, one to two minutes |
| `npm run lint` | Looks for likely mistakes |
| `npm run typecheck` | Type check only |
| `npm run build` | Type check and production build into `dist` |
| `npm run preview` | Serve the production build |

## Host your own

The build is a folder of static files, about 180 MB, that any web server can serve.

- **Vercel:** import your fork at [vercel.com/new](https://vercel.com/new) and accept the defaults. `vercel.json` has the settings. This project's own site is deployed that way from `main`.
- **Elsewhere:** run `npm run build` and upload `dist` to the root of a domain. The app asks for files from `/`, so it does not work in a subfolder such as `example.com/map/`. Folders named `data-<hash>` and `city-<hash>` never change, so let browsers cache them for a year, but not `index.html`.

Keep the credits in the app when you host it: see [Licences](#licences).

## Rebuild the map data

Only needed when you change how the data is made, or want newer data. It takes Python 3.12 or newer, about 800 MB of downloads and at least an hour. The steps have been run one by one, never all in one go.

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -r pipeline/requirements.txt
python pipeline/download.py
```

Then run the steps in [docs/DATA.md](docs/DATA.md#refresh), in that order. To check the data that is already here, `python -m pytest -n auto pipeline` is enough and needs no download.

## How it is built

```mermaid
flowchart LR
  A[Open datasets] -->|Python, pipeline/| B[Static files, public/]
  B -->|fetched around the camera| C[Web worker: makes shapes]
  C --> D[Engine: three.js]
  D <--> E[Panels: React]
```

There is no server and no database. Python scripts turn open datasets into small binary files, one per square of the map. The browser loads the squares around the camera, a worker turns them into shapes, and three.js draws them.

| Technology | Used for |
| --- | --- |
| [TypeScript](https://www.typescriptlang.org), [Vite](https://vite.dev) | The app and its build |
| [three.js](https://threejs.org), WebGL 2 | Drawing, with shaders of our own for walls, ground and water |
| [React](https://react.dev) | Panels, search and the title screen, not the 3D scene |
| Python with Shapely, NumPy, PyArrow, Rasterio | The data pipeline |
| [Vitest](https://vitest.dev), [pytest](https://pytest.org), [Playwright](https://playwright.dev) | Tests of the app, of the data, and of a real ride in a browser |

| Folder | What is in it |
| --- | --- |
| `src/engine` | The 3D map |
| `src/travel` | Ways to travel |
| `src/search`, `src/nav` | Finding places, and planning journeys to them |
| `src/game` | Game Mode, loaded only when somebody plays |
| `src/city`, `pipeline/city` | City parts, such as petrol stations, building names and traffic |
| `src/ui`, `src/landing` | Panels and the title screen |
| `pipeline` | Scripts that make the map data, and their tests |
| `public` | The map data, textures and the logo |
| `tools` | Pictures, measurements and audits for reviews |

More to read:

- [Architecture and performance](docs/ARCHITECTURE.md)
- [Data sources, method and refresh](docs/DATA.md)
- [Building standards, and how to add a part of the city](docs/STANDARDS.md)
- [Journeys](docs/NAVIGATION.md): search, planning, directions, and what they get wrong
- [Light and weather](docs/LIGHT.md), and [sounds](docs/city/sounds.md)
- [Checks](docs/CHECKS.md): against official registers, and that everything stands and moves where it can
- [Streets](docs/STREETS.md), [landmarks](docs/LANDMARKS.md), and a note for each [city part](docs/city)
- [Logo and title screen](docs/BRAND.md)

## What is real and what is not

| | From published data | Estimated or made up |
| --- | --- | --- |
| Buildings | Position and outline, HDB block numbers and storeys | Many other heights, most wall designs and small details |
| Roads and rails | Course, names, one-way streets, forbidden turns, bus routes and stops | Heights of flyovers. Traffic and people are simulated |
| Shops | Many names, from Overture Maps. Some shops may have closed since | Which exact shop front, the lettering and colours, and the plain trade signs in old quarters |
| Journeys | Roads, paths and addresses | Travel times. They know nothing of jams, closures or ERP charges |
| Sounds | Recordings of koels, hornbills and cicadas | Everything else is made by the computer |
| Vehicles and ships | | Our own designs |

The app says more under **About the data**, and [docs/DATA.md](docs/DATA.md) explains how each thing was worked out.

This is a hobby project, not an official map. Do not use its directions on a real road.

## Known limitations

- **It needs a fairly good graphics chip.** It is measured on one fast laptop. Ordinary laptops and phones get less detail, but nobody has measured them.
- **Browsers.** Built and tested in Chrome. Safari and Firefox are not tested.
- **Accessibility** has not been audited. The 3D scene has no text alternative.
- **Addresses.** 18,000 street addresses are known, and the HDB blocks. Many private houses are found only by their street. Directions are not spoken.
- **Heights.** Most low-rise, industrial and private buildings have no published height.
- **Around Singapore.** Johor and Batam are drawn flat.
- **The data is a snapshot** of December 2026. It does not update by itself, and nothing in it is live.

What we would like to do about these is in the [roadmap](docs/ROADMAP.md).

## Contribute

Corrections from people who know a place are as welcome as code. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to report a wrong place, set up the project, and get a change merged. The automatic checks on GitHub are paused while the city is still being built, so please run `npm test` and `npm run build` yourself. Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [in private](SECURITY.md).

## Licences

**Code: [MIT](LICENSE).** Use it, change it, share it and sell it, as long as you keep the copyright and licence notice. It comes as is, without warranty of any kind, and the authors are not liable for what comes of using it. A link back to this project is appreciated.

**Map data and other people's work: their own licences, not MIT.** The processed map data is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/), and its sources ask for credit. Some sounds are share-alike. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) says which file has which terms and what you have to do.

The main sources:

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), through [Overture Maps](https://overturemaps.org).
- Contains information from HDB, LTA, NParks, SLA and URA datasets, from [data.gov.sg](https://data.gov.sg) and [LTA DataMall](https://datamall.lta.gov.sg), under the [Singapore Open Data Licence](https://data.gov.sg/open-data-licence). Bus data by way of [sgbusdata](https://github.com/cheeaun/sgbusdata).
- HDB street codes linked with help from the [NUS Urban Analytics Lab HDB 3D model](https://github.com/ualsg/hdb3d-data).
- Heights with no record from [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/) (CC BY 4.0).
- Low ground produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

The full list, with dates and licences, is in [docs/DATA.md](docs/DATA.md), in the notices and in the app.
