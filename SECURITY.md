# Security

## Report a problem

**Please do not open a public issue for a security problem.** Use the [private report form](https://github.com/ragzest/explore-sg/security/advisories/new). Only you and the maintainers can read it. If GitHub does not show you the form, open an issue that says only that you have something to report in private, without any detail.

Tell us what you found, how to repeat it, and what somebody could do with it. A proof of concept helps. Please don't try it on visitors of the live site.

This is a hobby project without a paid team. We try to answer within a week, and to fix or explain within a month. We say thank you in the release or advisory unless you would rather not be named. There is no bounty.

## What is covered

The code on `main` and the live site, https://explore-sg-2026.vercel.app. Only the newest version gets fixes.

The app has no accounts, no server and no database, asks for no key, and collects nothing itself. Game progress is kept in the browser. "My location" in the journey planner asks the browser for your position, uses it on the page and sends it nowhere. So these matter most:

- a way to run somebody else's script on the page, for example through the address or a name in the map data
- a harmful package or GitHub Action among the ones we use
- a way for a pull request to reach secrets or write access
- a private detail, password or key in the repository or its history

A wrong place or height is not a security problem: [report it as an ordinary issue](https://github.com/ragzest/explore-sg/issues/new/choose).
