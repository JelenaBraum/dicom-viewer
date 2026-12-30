import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { checkLicences } from './scripts/licences.js';

export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: false,
  worker: { format: 'es' },

  plugins: [{
    name: 'third-party-notices',
    async buildStart() { await checkLicences(); },
    async generateBundle() {
      const source = await readFile(new URL('./THIRD_PARTY.txt', import.meta.url));
      this.emitFile({ type: 'asset', fileName: 'assets/THIRD_PARTY.txt', source });
      this.emitFile({ type: 'asset', fileName: 'assets/LICENSE.txt', source: await readFile(new URL('./LICENSE', import.meta.url)) });
    },
  }, ...(mode === 'pages' ? [{
    name: 'pages-local-import-only',
    transformIndexHtml(html) {
      return html.replace("connect-src 'self'", "connect-src 'none'");
    },
  }] : [{
    name: 'local-launchers',
    async generateBundle() {
      for (const fileName of ['local-server.py', 'start-local.cmd', 'start-local.sh']) {
        this.emitFile({ type: 'asset', fileName, source: await readFile(new URL(`./scripts/${fileName}`, import.meta.url)) });
      }
    },
  }])],
  build: {
    modulePreload: mode === 'pages' ? false : {},
    sourcemap: false,
    emptyOutDir: true,
  },
}));
