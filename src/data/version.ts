/**
 * Every version of the site has addresses of its own for its map files. The addresses of older versions lead to the newest files,
 * so a page that was opened before an update goes on, but old code does not always understand new files. So it starts again as
 * soon as that disturbs nobody.
 */
const SEEN = 'explore-sg:version', ENTER = 'explore-sg:enter', LOST = 'explore-sg:lost';

/** What a page is made of: its script, and its folders of map files. */
export function version(html: string) {
  return { code: /assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? '', files: /<meta name="files" content="([^"]*)"/.exec(html)?.[1] ?? '' };
}
/** What has changed since this page was opened. `code` alone means that all map files are the same. */
export function behind(mine: ReturnType<typeof version>, live: ReturnType<typeof version>): '' | 'code' | 'files' {
  if (!live.files || !live.code) return ''; // not our page: offline, or a sign-in screen in between
  return live.files !== mine.files ? 'files' : live.code !== mine.code ? 'code' : '';
}
/** Asks the server whether there is a newer version. */
export async function outdated(): Promise<'' | 'code' | 'files'> {
  if (import.meta.env.DEV) return '';
  try {
    const r = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' });
    if (!r.ok) return '';
    const live = version(await r.text()), old = behind(version(document.documentElement.outerHTML), live);
    newest = `${live.code} ${live.files}`;
    // Once for each version, in case something on the way keeps serving the old page
    return old && sessionStorage.getItem(SEEN) === newest ? '' : old;
  } catch { return ''; }
}
let newest = '', going: string | null = null, renewing = false;
const keep = () => {
  try {
    if (newest) sessionStorage.setItem(SEEN, newest);
    if (going) { sessionStorage.setItem(ENTER, going); history.replaceState(null, '', location.pathname + location.search); }
  } catch { /* the title screen shows again */ }
};
/** Remembers where somebody is going, the map or the id of a ride, so that a new start goes on past the title screen. A click still counts while the page is on its way out. */
export function heading(to: string | null) { going = to; if (renewing) keep(); }
/** Loads the newest version. The address keeps the place on a trip and on the map. */
export function renew() { renewing = true; keep(); location.reload(); }
/** The graphics card gave up on this page. Starts again in the same place, but not over and over: false if it did so just before. */
export function recover() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(LOST) ?? 0) < 60000) return false;
    sessionStorage.setItem(LOST, String(Date.now()));
  } catch { return false; }
  renew();
  return true;
}
/** Where somebody was going when the page had to be loaded again. Older pages wrote 'ride'. */
export const entering = (() => {
  try { const e = sessionStorage.getItem(ENTER); sessionStorage.removeItem(ENTER); return e === 'ride' ? 'bicycle' : e; } catch { return null; }
})();
/** Fetches a map file. A browser may have kept an old "not found" for it, so a failure is asked for once more, where the files really are. */
export async function get(url: string) {
  const r = await fetch(url);
  return r.ok ? r : fetch(url.replace(/\/(data|city)-\w+\//, '/$1/'), { cache: 'reload' });
}
