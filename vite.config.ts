import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Gives the map files and city parts addresses named after their contents, such as /data-1a2b3c4d5e/. Browsers cache map files
 * for a long time, and new code cannot read old ones, so every change to the data needs new addresses. The files themselves stay
 * in /data/ and /city/, and every such address leads there (vercel.json, and below for the preview). So a page that was open
 * before an update still finds its files.
 */
function versionedData(): Plugin {
  const folders: Record<string, string> = { data: 'data', city: 'city' };
  return {
    name: 'versioned-data',
    config(_, { command, isPreview }) {
      if (command === 'build' && !isPreview) for (const dir of Object.keys(folders)) {
        const hash = createHash('sha256');
        for (const f of (readdirSync(`public/${dir}`, { recursive: true }) as string[]).sort()) {
          if (/\.\w+$/.test(f)) hash.update(f).update(readFileSync(join('public', dir, f)));
        }
        folders[dir] = `${dir}-${hash.digest('hex').slice(0, 10)}`;
      }
      return { define: { __DATA__: JSON.stringify(folders.data), __CITY__: JSON.stringify(folders.city) } };
    },
    // A page that is still open compares this with the live one, see src/data/version.ts
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'files', content: `${folders.data} ${folders.city}` }, injectTo: 'head' }],
    configurePreviewServer(server) {
      server.middlewares.use((req, _, next) => { req.url = req.url?.replace(/^\/(data|city)-\w+\//, '/$1/'); next(); });
    },
  };
}

/**
 * Takes the scripts of the versions of the last day along into a new one. A page that was open before an update fetches some of its
 * scripts only later, and would otherwise find them gone. assets.json says when each was last in use.
 */
function olderScripts(): Plugin {
  const DAY = 86400e3;
  let out = 'dist';
  return {
    name: 'older-scripts',
    apply: 'build',
    configResolved(c) { out = c.build.outDir; },
    async closeBundle() {
      const now = Date.now(), dir = join(out, 'assets'), used: Record<string, number> = Object.fromEntries(readdirSync(dir).map((f) => [f, now])), own = Object.keys(used).length;
      const site = process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL;
      if (site) try {
        const get = async (path: string) => { const r = await fetch(`https://${site}/${path}`, { signal: AbortSignal.timeout(20000) }); if (!r.ok || r.headers.get('content-type')?.includes('html')) throw new Error(`${path}: ${r.status}`); return r; };
        const before = (await (await get('assets.json')).json()) as Record<string, number>;
        await Promise.all(Object.entries(before).filter(([f, at]) => !(f in used) && /^[\w.-]+$/.test(f) && now - at < DAY).map(async ([f, at]) => {
          try { writeFileSync(join(dir, f), Buffer.from(await (await get(`assets/${f}`)).arrayBuffer())); used[f] = at; } catch (e) { console.warn('Older script not kept:', e); }
        }));
      } catch (e) { console.warn('No older scripts kept:', e); }
      writeFileSync(join(out, 'assets.json'), JSON.stringify(used));
      console.log(`Scripts: ${own} of this version, ${Object.keys(used).length - own} older`);
    },
  };
}

export default defineConfig({
  plugins: [react(), versionedData(), olderScripts()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, license: { fileName: 'licences/packages.txt' } },
});
