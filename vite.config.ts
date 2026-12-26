import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Serves the map files and city parts from folders named after their contents, such as /data-1a2b3c4d5e/. Browsers cache map files
 * for a long time, and new code cannot read old ones, so every change to the data needs new addresses.
 */
function versionedData(): Plugin {
  const folders: Record<string, string> = { data: 'data', city: 'city' };
  let out = 'dist';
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
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      for (const [dir, to] of Object.entries(folders)) if (to !== dir && existsSync(join(out, dir))) renameSync(join(out, dir), join(out, to));
    },
  };
}

export default defineConfig({
  plugins: [react(), versionedData()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900, license: { fileName: 'licences/packages.txt' } },
});
