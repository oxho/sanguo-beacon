import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { assembleHtml } from './scripts/assemble';

const root = path.dirname(fileURLToPath(import.meta.url));

function sanguoSingleFile(): Plugin {
  return {
    name: 'sanguo-singlefile',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (url !== '/' && url !== '/index.html') return next();
        const html = assembleHtml();
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(html);
      });
    },
    closeBundle() {
      const outDir = path.resolve(root, 'dist');
      fs.mkdirSync(outDir, { recursive: true });
      for (const name of fs.readdirSync(outDir)) {
        if (name !== 'index.html') fs.rmSync(path.join(outDir, name), { recursive: true, force: true });
      }
      fs.writeFileSync(path.join(outDir, 'index.html'), assembleHtml());
    },
  };
}

export default defineConfig({
  plugins: [sanguoSingleFile()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    cssCodeSplit: false,
    modulePreload: false,
    reportCompressedSize: false,
    rollupOptions: {
      input: path.resolve(root, 'scripts/vite-entry.ts'),
      onwarn(warning, warn) {
        if (typeof warning.message === 'string' && warning.message.includes('empty chunk')) return;
        warn(warning);
      },
    },
  },
});
