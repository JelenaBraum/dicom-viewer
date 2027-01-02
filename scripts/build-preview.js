import { execFileSync } from 'node:child_process';
import { build } from 'vite';

const revision = execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], { encoding: 'utf8' }).trim();
if (!/^[a-f0-9]{10,40}$/.test(revision)) throw new Error('Invalid preview revision');

await build({
  mode: 'pages',
  build: { outDir: 'build/preview' },
  plugins: [{
    name: 'mark-test-build',
    transformIndexHtml(html) {
      return html.replace('<head>', '<head><meta name="robots" content="noindex,nofollow">')
        .replace('<title>', '<title>[TEST] ')
        .replace('<h1>', '<h1><span id="preview-label" style="display:block;background:#ffcd63;color:#221c0c;font-size:14px;padding:4px 8px;border-radius:4px">TEST · revize ' + revision + ' · Jen ukázková data</span>');
    },
  }],
});
