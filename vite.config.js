import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [{
    name: 'local-launchers',
    async generateBundle() {
      for (const fileName of ['local-server.py', 'start-local.cmd', 'start-local.sh']) {
        this.emitFile({ type: 'asset', fileName, source: await readFile(new URL(`./scripts/${fileName}`, import.meta.url)) });
      }
    },
  }],
  build: {
    sourcemap: false,
    emptyOutDir: true,
  },
});
