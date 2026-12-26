# Contributing

Thank you for helping. You don't have to write code: somebody who knows a street, a void deck or a bus stop can correct what no dataset says.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).

## Ways to help

| You want to | Do this |
| --- | --- |
| Say that a place is wrong | [Report a place](https://github.com/ragzest/explore-sg/issues/new?template=place.yml), with the address from the address bar: it holds the exact view |
| Report something broken | [Report a bug](https://github.com/ragzest/explore-sg/issues/new?template=bug.yml) |
| Suggest something | [Share an idea](https://github.com/ragzest/explore-sg/issues/new?template=idea.yml) |
| Fix a small thing | Send a pull request straight away |
| Add or change something large | Open an issue first, so that nobody does work that can't be merged |
| Find something to do | Look at the [roadmap](docs/ROADMAP.md) and at [good first issues](https://github.com/ragzest/explore-sg/labels/good%20first%20issue) |

If a building, name or road is wrong on [OpenStreetMap](https://www.openstreetmap.org) as well, please correct it there. Everybody gains, and it reaches this map with the next refresh.

## Set up

Fork the repository, then:

```sh
git clone --depth 1 https://github.com/<your name>/explore-sg.git
cd explore-sg
npm install
npm run dev
```

You need Node 20.19 or 22.12 and newer. Python 3.12 or newer is needed only for the data:

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -r pipeline/requirements.txt
```

The tools that take pictures and measure rides need a browser: `npm install --no-save playwright && npx playwright install chromium`.

## Make a change

1. Make a branch in your fork. One change for each pull request, small enough to review in ten minutes.
2. Follow [docs/STANDARDS.md](docs/STANDARDS.md) if you touch the city: how a part is built, what it may cost to draw, and which data may be used.
3. Add a test for what you fix or add, where a test can catch it.
4. Update the note in `docs` that describes what you changed.
5. Run the checks:

   ```sh
   npm run lint
   npm test
   npm run build
   python -m pytest -n auto pipeline     # if you touched pipeline/ or public/
   node tools/ride-audit.mjs             # if you touched traffic or people
   node tools/ride.mjs --seconds 30      # after npm run build, if you touched anything that is drawn
   ```

6. Open the pull request and fill in the form. For anything visible, add a picture before and after: `node tools/look.mjs --out shots 'go=car,2290,-8135,3.1'` takes one.

## Code style

There is no automatic formatter, so please don't reformat files you are not changing.

- Write like the code around you. Two spaces in TypeScript, four in Python.
- TypeScript is strict. Avoid `any`, and don't silence the compiler without saying why.
- Comments say why, in plain words. State units: metres, radians, scene coordinates.
- Name the source of every number that comes from somewhere, and call a guess a guess.
- Create materials and models once, not for every block or frame. New shaders are expensive, see the budgets in the standards.
- A new package needs a good reason, because everybody downloads it. Say in the pull request why it is worth it.
- Words in the app and in the docs: plain English, British spelling, short sentences.

## Data and other people's work

This is where most changes fail, so please check before you start.

- **Accepted licences** are listed under [Where data comes from](docs/STANDARDS.md#where-data-comes-from). **Never** use Google Maps, Google Earth or Street View, OneMap content that needs a token, or anything that is proprietary, non-commercial or no-derivatives. That also means: don't trace or measure from them.
- Check the licence of the single file, not of the website. Add it to the part's `manifest.json` through its pipeline script, and to [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) if it is a new source or a new kind of file.
- No real logos. No photographs of people who can be recognised. No names, phone numbers or number plates of private people.
- **Don't send rebuilt files from `public/data` or `public/bus`.** Nobody can review them, and Git can't merge them. Send the change to the script and say what it should do. A maintainer rebuilds the files. A new part's own folder in `public/city` is fine.

## Using AI tools

You may use them, and much of this project was written with one. You are still the author: understand what you send, run it, and check every fact and licence yourself. We close pull requests that nobody seems to have read.

## Licence of your contribution

You keep the copyright in your work. By sending it you agree that your code and text are shared under the [MIT License](LICENSE), and map data that you make from the sources here under the ODbL 1.0. You also confirm that you have the right to do so. There is nothing to sign.

## What happens next

> The automatic checks are paused while the city is being built, so please run them yourself, and expect slower answers for now.

- A maintainer looks at it, usually within two weeks. If you hear nothing by then, a friendly reminder is fine.
- On your first pull request the checks wait until a maintainer has started them. That is a GitHub safety setting and says nothing about you.
- It is merged when all of these hold: the checks are green, one maintainer has approved it, every question is answered, the licences are clear, and it stays inside the budgets.
- It may be turned down if it slows the app, passes a guess off as fact, uses data we can't share, or does not fit the direction in the roadmap. We say why.
- We usually squash the commits into one, with you as the author.
- After 60 days without an answer to a question we close it. You can reopen it at any time.

How maintainers work is written down too: [docs/MAINTAINING.md](docs/MAINTAINING.md).
