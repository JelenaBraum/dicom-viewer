import { execFileSync } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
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
async function checkDist(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = `${prefix}${entry.name}`;
    if (entry.isDirectory() && relative === 'assets') {
      await checkDist(resolve(directory, entry.name), 'assets/');
    } else if (!entry.isFile() || !/^(?:index\.html|local-server\.py|start-local\.(?:cmd|sh)|assets\/[\w.-]+\.(?:js|css))$/.test(relative)) {
      throw new Error('Public build check failed: unexpected artifact. Review the build locally.');
    }
  }
}

try {
  if ((await stat(dist)).isDirectory()) await checkDist(dist);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
console.log(`Checked ${files.length} public source paths and available build artifacts.`);
