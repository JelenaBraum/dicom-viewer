import { execFileSync } from 'node:child_process';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkLicences } from './licences.js';

await checkLicences();

const root = new URL('../', import.meta.url);
const allowed = [
  /^THIRD_PARTY\.txt$/,
  /^(?:\.gitignore|\.gitattributes|LICENSE|README\.md|AGENTS\.md|CHANGELOG\.md|package(?:-lock)?\.json|vite\.config\.js|index\.html)$/,
  /^\.github\/(?:CODEOWNERS|FUNDING\.yml|workflows\/[a-zA-Z0-9_-]+\.yml)$/,
  /^docs\/decisions\/\d{4} [\w -]+\.md$/,
  /^docs\/self-hosting\.md$/,
  /^(?:src|scripts|test)\/[a-zA-Z0-9_.-]+\.(?:js|css|py|cmd|sh)$/,
];

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\0').filter(Boolean);
if (files.some(file => /^src\/demo(?:-worker)?\.js$/.test(file))) throw new Error('Experimental demo source in public tree');
if (files.some(file => !allowed.some(pattern => pattern.test(file)))) {
  throw new Error('Public source check failed: an unexpected file is present. Review the Git file list locally.');
}

const preview = process.argv.includes('--preview');
const dist = fileURLToPath(new URL(preview ? '../build/preview' : '../dist', import.meta.url));
const pages = preview || process.argv.includes('--pages');
async function checkDist(directory, prefix = '') {
  for (const name of await readdir(directory)) {
    // Windows directory entries can report synced files as links. Inspect the
    // path without following links and accept only regular files/directories.
    const entry = await lstat(resolve(directory, name));
    const relative = `${prefix}${name}`;
    if (/fifink|demo-worker/i.test(relative)) throw new Error('Experimental asset in public build');
    if (entry.isDirectory() && relative === 'assets') {
      await checkDist(resolve(directory, name), 'assets/');
    } else if (entry.isFile() && ['assets/THIRD_PARTY.txt', 'assets/LICENSE.txt'].includes(relative)) {
      const expected = await readFile(new URL(relative === 'assets/LICENSE.txt' ? 'LICENSE' : 'THIRD_PARTY.txt', root));
      if (!expected.equals(await readFile(resolve(directory, name)))) throw new Error('Invalid notices');
    } else if (!entry.isFile() || (pages && /\.(py|cmd|sh)$/.test(relative)) ||
        !/^(?:index\.html|local-server\.py|start-local\.(?:cmd|sh)|assets\/[\w.-]+\.(?:js|css))$/.test(relative)) {
      throw new Error('Public build check failed: unexpected artifact. Review the build locally.');
    } else if (pages && relative.endsWith('.js')) {
      const code = await readFile(resolve(directory, name), 'utf8');
      if (/fifink|demo-worker/i.test(code)) throw new Error('Experimental demo in public build');
      if (/\bfetch\s*\(|manifest\.json|dicom-viewer-dataset/.test(code)) {
        throw new Error('Unexpected network or dataset code in Pages build.');
      }
    }
  }
}

try {
  if (!(await lstat(dist)).isDirectory()) throw new Error('Invalid public build directory.');
  await checkDist(dist);
  await lstat(resolve(dist, 'assets/THIRD_PARTY.txt'));
  await lstat(resolve(dist, 'assets/LICENSE.txt'));
} catch (error) {
  if (pages || error.code !== 'ENOENT') throw error;
}
if (pages) {
  const html = await readFile(resolve(dist, 'index.html'), 'utf8');
  if (/fifink|id="demo"/i.test(html)) throw new Error('Experimental demo in public HTML');
  if (preview !== html.includes('id="preview-label"') ||
      preview !== html.includes('<meta name="robots" content="noindex,nofollow">')) {
    throw new Error('Incorrect preview markers for this deployment.');
  }
  if (!html.includes("connect-src 'none'") || html.includes('dicom-viewer-dataset')) {
    throw new Error('Pages must allow local imports only.');
  }
}
console.log(`Checked ${files.length} public source paths and available build artifacts.`);
