/**
 * Every version of the site serves its map files from folders of its own, and the folders of the version before are gone.
 * A page that was opened before an update can load nothing more, so it has to find out and start again.
 */
const SEEN = 'explore-sg:version', ENTER = 'explore-sg:enter';

/** What a page is made of: its script, and its folders of map files. */
export function version(html: string) {
  return { code: /assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? '', files: /<meta name="files" content="([^"]*)"/.exec(html)?.[1] ?? '' };
}
/** What this page can no longer load. `code` alone means that all map files are still there. */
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
    sessionStorage.setItem(SEEN, newest);
    if (going) { sessionStorage.setItem(ENTER, going); history.replaceState(null, '', location.pathname + location.search); }
  } catch { /* the title screen shows again */ }
};
/** Remembers where somebody is going, the map or the id of a ride, so that a new start goes on past the title screen. A click still counts while the page is on its way out. */
export function heading(to: string | null) { going = to; if (renewing) keep(); }
/** Loads the newest version. The address keeps the place on a trip and on the map. */
export function renew() { renewing = true; keep(); location.reload(); }
/** Where somebody was going when the page had to be loaded again. Older pages wrote 'ride'. */
export const entering = (() => {
  try { const e = sessionStorage.getItem(ENTER); sessionStorage.removeItem(ENTER); return e === 'ride' ? 'bicycle' : e; } catch { return null; }
})();
/** Fetches a map file. A browser may have kept an old "not found" for it, so a failure is asked for once more. */
export async function get(url: string) {
  const r = await fetch(url);
  return r.ok ? r : fetch(url, { cache: 'reload' });
}
