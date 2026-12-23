import { build } from 'vite';
import { File } from 'node:buffer';
import { mkdir, readdir, readFile, writeFile, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDicom } from '../src/dicom.js';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exportsRoot = path.join(project, 'exports');
const args = process.argv.slice(2);
let inputArgument;
let outputArgument;
let validArguments = args.length === 4;
for (let index = 0; index < args.length; index += 2) {
  if (args[index] === '--input' && inputArgument === undefined) inputArgument = args[index + 1];
  else if (args[index] === '--output' && outputArgument === undefined) outputArgument = args[index + 1];
  else validArguments = false;
}

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const candidate = path.join(directory, entry.name);
    if (entry.isSymbolicLink() || (await lstat(candidate)).isSymbolicLink()) {
      throw new Error('Vstup obsahuje symbolický odkaz.');
    }
    if (entry.isDirectory()) files.push(...await collect(candidate));
    else if (entry.isFile() && (/\.dicom$/i.test(entry.name) || /\.dcm$/i.test(entry.name) || !path.extname(entry.name))) files.push(candidate);
  }
  return files;
}

async function run() {
  if (!validArguments || !inputArgument || !outputArgument || inputArgument.startsWith('--') || outputArgument.startsWith('--')) {
    throw new Error('Neplatné argumenty.');
  }
  if ((await lstat(inputArgument)).isSymbolicLink()) throw new Error('Vstupní složka nesmí být symbolický odkaz.');
  const input = await realpath(inputArgument);
  if (!(await lstat(input)).isDirectory()) throw new Error('Vstup musí být složka.');
  await mkdir(exportsRoot, { recursive: true });
  const rootInfo = await lstat(exportsRoot);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new Error('Složka exports musí být běžná složka.');
  const output = path.resolve(outputArgument);
  const relative = path.relative(exportsRoot, output);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || relative.includes(path.sep)) {
    throw new Error('Výstup musí být nová přímá podsložka složky exports.');
  }
  if (input === exportsRoot || input.startsWith(exportsRoot + path.sep) || exportsRoot.startsWith(input + path.sep)) throw new Error('Vstup a exports musí být oddělené složky.');
  const entries = await collect(input);
  if (!entries.length) throw new Error('Ve vstupu nebyly nalezeny kandidátní DICOM soubory.');
  // Creating the destination atomically prevents accidental overwrite.
  await mkdir(output);
  await build({ root: project, base: './', publicDir: false, logLevel: 'silent', build: { outDir: output, emptyOutDir: false } });
  const dataset = path.join(output, 'dataset');
  await mkdir(dataset);
  const manifest = { files: [] };
  for (const candidate of entries) {
    const bytes = await readFile(candidate);
    const file = new File([bytes], 'image.dcm', { type: 'application/dicom' });
    try { if ((await parseDicom(file)).directory) continue; } catch { throw new Error('Vstup obsahuje nepodporovaný nebo neplatný DICOM soubor.'); }
    const name = `${String(manifest.files.length + 1).padStart(6, '0')}.dcm`;
    await writeFile(path.join(dataset, name), bytes, { flag: 'wx' });
    manifest.files.push({ path: `dataset/${name}`, name });
  }
  if (!manifest.files.length) throw new Error('Chybí snímky.');
  await writeFile(path.join(dataset, 'manifest.json'), JSON.stringify(manifest));
  const indexPath = path.join(output, 'index.html');
  const html = await readFile(indexPath, 'utf8');
  const marker = '<meta name="dicom-viewer-dataset" content="enabled">';
  await writeFile(indexPath, html.replace('</head>', `${marker}</head>`));
  console.log(`Balíček obsahuje ${manifest.files.length} souborů.`);
}

run().catch(error => {
  // A partial output stays in the ignored exports directory for inspection/removal.
  console.error('Balíček nebyl vytvořen. Použití: npm run package:private -- --input <složka> --output exports/<nová-složka>. Ověřte vstup, výstup a podporu DICOM souborů. Částečný výstup může zůstat ve složce exports.');
  process.exitCode = 1;
});
