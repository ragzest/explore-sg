# Maintaining

How changes get in, and how the repository should be set up. For contributors: this is what happens on the other side.

## Who decides

The owner, [ragzest](https://github.com/ragzest), decides about direction, licences and who becomes a maintainer. Someone who has sent several good changes and reviewed others may be asked to join.

**The owner may merge without a review, and the contribution checks skip the owner's own pull requests.** The tests and the build run for everybody.

## Reviewing a contribution

1. **Read it before you start the checks** of a first-time contributor. Look hard at changes to `.github`, `package.json`, `package-lock.json`, `requirements*.txt`, `vite.config.ts` and `tools`: they run on our machines.
2. **Licences.** Every new file, number and picture has a source on the accepted list, and is credited in the manifest and, if new, in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). If it is unclear, it waits.
3. **Truth.** Recorded things are where the record says. Guesses are called estimates.
4. **Look at it.** Run it, by day and at night, at the places in the description.
5. **Cost.** The `ride` check passes and the change stays within the [budgets](STANDARDS.md#budgets).
6. **Data.** No rebuilt files from `public/data` or `public/bus`. Rebuild them yourself from the changed script, in a pull request of your own.

Merge with squash. Keep the contributor as author. Close with a reason and thanks when something does not fit.

Never add a workflow with `pull_request_target`, and never give a workflow that runs a contributor's code a secret or write access.

## Checks

| Workflow | Runs on | What it does |
| --- | --- | --- |
| `ci.yml` | Every pull request, and `main` | Tests, type check, build, a ride in a browser, tests of the data |
| `contributions.yml` | Pull requests from anybody but the owner | Lint, secrets, new packages with known holes or an unsuitable licence, new files without a licence |
| `codeql.yml` | The same, and `main` once a week | Looks for security mistakes in the code |
| Dependabot | Once a month | Proposes updates for packages and actions |

### Paused checks

**Since 26 December 2026 everything in this table is paused**, so that the city can be built without waiting. Nothing runs by itself on pull requests or on `main`, and Dependabot opens no pull requests. Vercel still publishes `main`. Until then, whoever makes a change runs the tests first: `npm test`, `npm run build` and `python -m pytest -n auto pipeline`.

`ci.yml` and `codeql.yml` can still be started by hand, under **Actions**, **Run workflow**. `contributions.yml` needs a pull request to look at, so it does nothing when started by hand.

To switch them back on, before asking for contributions:

1. In the three files in `.github/workflows`, remove the `#` in front of the lines under `on:`, and the note at the top.
2. In `.github/dependabot.yml`, remove the three `open-pull-requests-limit: 0` lines and the note.
3. Remove this section, the note in [CONTRIBUTING.md](../CONTRIBUTING.md) and the one in [STANDARDS.md](STANDARDS.md#pull-requests).
4. Import the ruleset, see below. Not earlier: it waits for checks that would never run.

## Settings on GitHub

These can't be set by a file in the repository.

- **Settings, Advanced Security:** turn on private vulnerability reporting ([SECURITY.md](../SECURITY.md) and the code of conduct depend on it), Dependabot alerts and Dependabot security updates. Secret scanning and push protection are on.
- **Settings, Actions, General:** require approval for first-time contributors, or for all outside contributors. Workflow permissions: read only.
- **Settings, Rules, Rulesets:** import [`.github/rulesets/main.json`](../.github/rulesets/main.json). On `main` it asks for a pull request, one approval from a code owner, answered comments and green checks, and forbids deleting or rewriting the branch. Administrators can bypass it. Outsiders can't push to `main` in any case, so it matters most once somebody else gets write access.
- **Vercel:** keep Git Fork Protection on, so that a fork's preview needs your approval.

## Releases

`main` is always live. To mark a version: raise `version` in `package.json`, tag it `v1.2.3`, and let GitHub draft the notes. The middle number goes up for something new to see, the last for fixes, the first when the format of the data files changes for people who use them.

After newer data has been fetched, check that the dates in [DATA.md](DATA.md) and the notices are right, and that no source has changed its licence.
