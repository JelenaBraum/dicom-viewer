import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const normalized = text => text.replace(/\s+/g, ' ').trim();

export async function checkLicences() {
  const pkg = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  const expected = { 'dicom-parser': '1.8.21', 'jpeg-js': '0.4.4', three: '0.188.0' };
  if (JSON.stringify(Object.entries(pkg.dependencies).sort()) !== JSON.stringify(Object.entries(expected).sort())) {
    throw new Error('Review licences for changed runtime dependencies.');
  }
  for (const [name, version] of Object.entries({ ...expected, vite: '8.4.4' })) {
    const installed = JSON.parse(await read(`node_modules/${name}/package.json`));
    if (installed.version !== version || lock.packages[`node_modules/${name}`]?.version !== version) {
      throw new Error('Review licences for changed dependency versions.');
    }
  }
  const notices = normalized(await read('THIRD_PARTY.txt'));
  for (const path of ['node_modules/three/LICENSE', 'node_modules/dicom-parser/LICENSE', 'node_modules/jpeg-js/LICENSE', 'node_modules/vite/LICENSE.md']) {
    const license = (await read(path)).split('# Licenses of bundled dependencies')[0];
    if (!notices.includes(normalized(license))) throw new Error('Incomplete third-party licence text.');
  }
  for (const required of ['Copyright 2011 notmasteryet', 'Apache License', 'Version 2.0, January 2004',
    'END OF TERMS AND CONDITIONS', 'dicom-parser 1.8.21', 'Vite 8.4.4']) {
    if (!notices.includes(required)) throw new Error('Missing third-party attribution.');
  }
  const terms = notices.slice(notices.indexOf('Apache License'), notices.indexOf('END OF TERMS AND CONDITIONS') + 'END OF TERMS AND CONDITIONS'.length);
  if (createHash('sha256').update(terms).digest('hex') !== '59d8f0ba87ad9a2f1a431123c8d16646e5b89ba53653e818f16d136d77263c99') {
    throw new Error('Review changed Apache-2.0 decoder licence terms.');
  }
  if (notices.includes('The Sigstore Authors')) throw new Error('Unrelated attribution in decoder licence.');
  const html = await read('index.html');
  for (const required of ['© Lenka Příplatová', './assets/LICENSE.txt', './assets/THIRD_PARTY.txt',
    `https://github.com/JelenaBraum/dicom-viewer/tree/${pkg.version.includes('-') ? 'develop' : 'v'+pkg.version}`]) {
    if (!html.includes(required)) throw new Error('Missing application licence or versioned source link.');
  }
}
