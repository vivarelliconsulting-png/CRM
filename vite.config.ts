import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Writes this build's version and file list into dist/sw.js, so a new build installs a new Service Worker and drops the old cache. */
function serviceWorkerManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'crm-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const sw = path.join(outDir, 'sw.js');
      if (!fs.existsSync(sw)) return;
      const assets = fs.readdirSync(path.join(outDir, 'assets')).map(f => `/assets/${f}`).sort();
      const icons = fs.readdirSync(path.join(outDir, 'icons')).map(f => `/icons/${f}`).sort();
      const version = Date.now().toString(36);
      const text = fs.readFileSync(sw, 'utf8')
        .replace("'__BUILD__'", JSON.stringify(version))
        .replace('/* __PRECACHE__ */ []', JSON.stringify([...assets, ...icons]));
      fs.writeFileSync(sw, text);
    },
  };
}

// In development the API runs separately (npm run dev:server); Vite forwards /api to it.
export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorkerManifest()],
  server: { proxy: { '/api': 'http://localhost:3100' } },
});
