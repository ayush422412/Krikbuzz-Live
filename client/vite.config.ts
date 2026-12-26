import { defineConfig, transformWithOxc } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export default defineConfig({ plugins: [react(), tailwindcss(), {
  name: 'krikbuzz-shell',
  configureServer(server) {
    server.middlewares.use('/dev-alerts.js', async (_request, response, next) => {
      try {
        const source = readFileSync(new URL('./src/worker.ts', import.meta.url), 'utf8');
        const { code } = await transformWithOxc(source, 'worker.ts');
        response.setHeader('Content-Type', 'text/javascript');
        response.setHeader('Cache-Control', 'no-store');
        response.end('const shell = {version:"dev", paths:[]};\n' + code);
      } catch (error) { next(error); }
    });
  },
  async writeBundle({ dir }, bundle) {
    if (!dir) throw new Error('Missing client build directory');
    const files = ['index.html', 'offline.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
      ...Object.keys(bundle).filter(file => /^assets\/.+\.(js|css|svg|woff2|png|webp|jpe?g)$/.test(file))];
    const worker = readFileSync(new URL('./src/worker.ts', import.meta.url), 'utf8');
    const hash = createHash('sha256').update(worker);
    for (const file of files) hash.update(file).update(readFileSync(join(dir, file)));
    const shell = { version: hash.digest('hex').slice(0, 16), paths: files.map(file => '/' + file) };
    const { code } = await transformWithOxc(worker, 'worker.ts');
    writeFileSync(join(dir, 'sw.js'), 'const shell = ' + JSON.stringify(shell) + ';\n' + code);
  },
}] });
