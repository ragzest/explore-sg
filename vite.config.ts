import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Serves the map files from a folder named after their contents, such as /data-1a2b3c4d5e/. Browsers cache map files
 * for a long time, and new code cannot read old ones, so every change to the data needs new addresses.
 */
function versionedData(): Plugin {
  let folder = 'data', out = 'dist';
  return {
    name: 'versioned-data',
    config(_, { command, isPreview }) {
      if (command === 'build' && !isPreview) {
        const hash = createHash('sha256');
        for (const f of (readdirSync('public/data', { recursive: true }) as string[]).sort()) {
          if (/\.\w+$/.test(f)) hash.update(f).update(readFileSync(join('public/data', f)));
        }
        folder = `data-${hash.digest('hex').slice(0, 10)}`;
      }
      return { define: { __DATA__: JSON.stringify(folder) } };
    },
    configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      if (folder !== 'data' && existsSync(join(out, 'data'))) renameSync(join(out, 'data'), join(out, folder));
    },
  };
}

export default defineConfig({
  plugins: [react(), versionedData()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
