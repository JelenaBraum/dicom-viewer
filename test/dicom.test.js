import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDicom, defaultWindow, renderDicom } from '../src/dicom.js';

function element(group, tag, vr, value) {
  let bytes = typeof value === 'string' ? Buffer.from(value, 'ascii') : Buffer.from(value);
  if (bytes.length % 2) bytes = Buffer.concat([bytes, Buffer.from([vr === 'UI' ? 0 : 32])]);
  const long = ['OB', 'OW', 'SQ', 'UN', 'UT'].includes(vr);
  const header = Buffer.alloc(long ? 12 : 8);
  header.writeUInt16LE(group, 0);
  header.writeUInt16LE(tag, 2);
  header.write(vr, 4, 'ascii');
  if (long) header.writeUInt32LE(bytes.length, 8);
  else header.writeUInt16LE(bytes.length, 6);
  return Buffer.concat([header, bytes]);
}

function us(value) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(value);
  return b;
}

function makeFile({ syntax = '1.2.840.10008.1.2.1', values = [0, 2047, 2048, 4095], frames = 1, rows = 2, columns = 2, signed = 1, bitsStored = 12 } = {}) {
  const pixels = Buffer.alloc(values.length * 2);
  values.forEach((value, i) => pixels.writeUInt16LE(value, i * 2));
  const preamble = Buffer.alloc(132);
  preamble.write('DICM', 128);
  const bytes = Buffer.concat([
    preamble,
    element(0x0002, 0x0010, 'UI', syntax),
    element(0x0008, 0x0018, 'UI', '1.2.3.4.5'),
    element(0x0020, 0x000d, 'UI', '1.2.3'),
    element(0x0020, 0x000e, 'UI', '1.2.3.4'),
    element(0x0028, 0x0002, 'US', us(1)),
    element(0x0028, 0x0004, 'CS', 'MONOCHROME2'),
    element(0x0028, 0x0008, 'IS', String(frames)),
    element(0x0028, 0x0010, 'US', us(rows)),
    element(0x0028, 0x0011, 'US', us(columns)),
    element(0x0028, 0x0100, 'US', us(16)),
    element(0x0028, 0x0101, 'US', us(bitsStored)),
    element(0x0028, 0x0102, 'US', us(bitsStored - 1)),
    element(0x0028, 0x0103, 'US', us(signed)),
    element(0x7fe0, 0x0010, 'OW', pixels),
  ]);
  return { name: 'synthetic.dcm', size: bytes.length, lastModified: 0, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}

function fakeCanvas() {
  const canvas = {};
  const context = {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: image => { canvas.data = image.data; },
  };
  canvas.getContext = () => context;
  return canvas;
}

test('reads identifiers and renders signed 12-bit samples', async () => {
  const image = await parseDicom(makeFile());
  assert.equal(image.studyId, '1.2.3');
  assert.equal(image.seriesId, '1.2.3.4');
  assert.deepEqual(defaultWindow(image), { center: 0, width: 4096 });
  const canvas = fakeCanvas();
  renderDicom(canvas, image, { center: 0, width: 4096 });
  assert.deepEqual([canvas.data[0], canvas.data[4], canvas.data[8], canvas.data[12]], [128, 255, 0, 127]);
});

test('renders selected frame and applies inversion', async () => {
  const image = await parseDicom(makeFile({ rows: 1, columns: 1, frames: 2, values: [0, 100], signed: 0 }));
  const canvas = fakeCanvas();
  renderDicom(canvas, image, { frame: 1, center: 50, width: 101, invert: true });
  assert.equal(canvas.data[0], 0);
  assert.throws(() => renderDicom(canvas, image, { frame: 2 }), /neexistuje/);
});

test('rejects compressed syntax, truncated pixels and invalid dimensions', async () => {
  await assert.rejects(parseDicom(makeFile({ syntax: '1.2.840.10008.1.2.4.50' })), /komprese/);
  await assert.rejects(parseDicom(makeFile({ values: [0] })), /neúplná/);
  await assert.rejects(parseDicom(makeFile({ rows: 0 })), /není podporováno/);
  await assert.rejects(parseDicom({ arrayBuffer: async () => new Uint8Array([0]).buffer }), /DICOM/);
});

test('builds a private package from synthetic data with local launchers', async () => {
  const project = fileURLToPath(new URL('../', import.meta.url));
  const input = await mkdtemp(join(tmpdir(), 'dicom-synthetic-'));
  const exportsRoot = resolve(project, 'exports');
  const output = resolve(exportsRoot, `test-${randomUUID()}`);
  assert.equal(dirname(output), exportsRoot);
  await mkdir(exportsRoot, { recursive: true });
  try {
    const bytes = Buffer.from(await makeFile().arrayBuffer());
    await writeFile(join(input, 'synthetic.dcm'), bytes);
    execFileSync(process.execPath, ['scripts/package-private.js', '--input', input, '--output', output], { cwd: project });
    const manifest = JSON.parse(await readFile(join(output, 'dataset', 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.files, [{ path: 'dataset/000001.dcm', name: '000001.dcm' }]);
    assert.deepEqual(await readFile(join(output, manifest.files[0].path)), bytes);
    assert.match(await readFile(join(output, 'index.html'), 'utf8'), /dicom-viewer-dataset/);
    for (const helper of ['local-server.py', 'start-local.cmd', 'start-local.sh']) {
      assert.ok((await readFile(join(output, helper))).length > 0);
    }
  } finally {
    await rm(input, { recursive: true, force: true });
    await rm(output, { recursive: true, force: true });
  }
});
