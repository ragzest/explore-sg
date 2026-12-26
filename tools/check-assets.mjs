// Checks the files a pull request adds or changes. Usage: node tools/check-assets.mjs [base commit, default origin/main]
// A picture, sound, model or data file must lie in a place whose licence THIRD_PARTY_NOTICES.md states, or be named there. Runs in contributions.yml.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';

const base = process.argv[2] ?? 'origin/main';
const changed = execFileSync('git', ['diff', '--name-only', '--diff-filter=d', '-z', base, 'HEAD'], { encoding: 'utf8' }).split('\0').filter(Boolean);
const added = new Set(execFileSync('git', ['diff', '--name-only', '--diff-filter=A', '-z', base, 'HEAD'], { encoding: 'utf8' }).split('\0'));
const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
const ASSET = /\.(webp|png|jpe?g|gif|avif|svg|ico|mp3|ogg|wav|m4a|mp4|webm|glb|gltf|obj|fbx|stl|ktx2|hdr|exr|bin|gz|zip|pbf|geojson|csv|parquet|tiff?|woff2?|ttf|otf)$/i;
const MB = 1024 * 1024, wrong = [];

/** A city part names the licence of each source in its manifest, and test_city.py checks them. */
const byManifest = (f) => { const id = f.match(/^public\/city\/([^/]+)\//)?.[1]; return id && existsSync(`public/city/${id}/manifest.json`); };

for (const f of changed) {
  if (/^public\/(data|bus)\//.test(f)) wrong.push(`${f}: made by the pipeline. Please send the change to the script only, a maintainer rebuilds the files`);
  else if (added.has(f) && ASSET.test(f) && !byManifest(f) && !notices.includes(f)) wrong.push(`${f}: whose work is it, and under which licence? Name the file in THIRD_PARTY_NOTICES.md`);
  if (statSync(f).size > MB && f !== 'package-lock.json') wrong.push(`${f}: larger than 1 MB`);
}
for (const w of wrong) console.log(process.env.GITHUB_ACTIONS ? `::error::${w}` : w);
console.log(`${changed.length} files looked at, ${wrong.length} to sort out`);
process.exit(wrong.length ? 1 : 0);
