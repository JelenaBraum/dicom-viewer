import { execFileSync } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const allowed = [
  /^(?:\.gitignore|\.gitattributes|LICENSE|README\.md|AGENTS\.md|CHANGELOG\.md|package(?:-lock)?\.json|vite\.config\.js|index\.html)$/,
  /^\.github\/(?:CODEOWNERS|workflows\/[a-zA-Z0-9_-]+\.yml)$/,
  /^docs\/decisions\/\d{4} [\w -]+\.md$/,
  /^docs\/self-hosting\.md$/,
  /^(?:src|scripts|test)\/[a-zA-Z0-9_.-]+\.(?:js|css|py|cmd|sh)$/,
];

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\0').filter(Boolean);
if (files.some(file => !allowed.some(pattern => pattern.test(file)))) {
  throw new Error('Public source check failed: an unexpected file is present. Review the Git file list locally.');
}

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const pages = process.argv.includes('--pages');
async function checkDist(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`;
    if (entry.isDirectory() && relative === 'assets') {
      await checkDist(resolve(directory, entry.name), 'assets/');
    } else if (!entry.isFile() || (pages && /\.(py|cmd|sh)$/.test(relative)) ||
        !/^(?:index\.html|local-server\.py|start-local\.(?:cmd|sh)|assets\/[\w.-]+\.(?:js|css))$/.test(relative)) {
      throw new Error('Public build check failed: unexpected artifact. Review the build locally.');
    } else if (pages && relative.endsWith('.js')) {
      const code = await readFile(resolve(directory, entry.name), 'utf8');
      if (/\bfetch\s*\(|manifest\.json|dicom-viewer-dataset/.test(code)) {
        throw new Error('Unexpected network or dataset code in Pages build.');
      }
    }
  }
}

try {
  if ((await stat(dist)).isDirectory()) await checkDist(dist);
} catch (error) {
  if (pages || error.code !== 'ENOENT') throw error;
}
if (pages) {
  const html = await readFile(resolve(dist, 'index.html'), 'utf8');
  if (!html.includes("connect-src 'none'") || html.includes('dicom-viewer-dataset')) {
    throw new Error('Pages must allow local imports only.');
  }
}
console.log(`Checked ${files.length} public source paths and available build artifacts.`);
