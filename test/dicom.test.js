import { droppedFiles } from '../src/drop.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readReport, indexDicom, readFrame, parseDicom, defaultWindow, renderDicom } from '../src/dicom.js';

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

function makeFile({ imageType, syntax = '1.2.840.10008.1.2.1', values = [0, 2047, 2048, 4095], frames = 1, rows = 2, columns = 2, signed = 1, bitsAllocated = 16, bitsStored = 12, planar, color = 'RGB' } = {}) {
  const pixels = bitsAllocated === 8 ? Buffer.from(values) : Buffer.alloc(values.length * 2);
  if (bitsAllocated === 16) values.forEach((value, i) => pixels.writeUInt16LE(value, i * 2));
  const preamble = Buffer.alloc(132);
  preamble.write('DICM', 128);
  const bytes = Buffer.concat([
    preamble,
    element(0x0002, 0x0010, 'UI', syntax),
    ...(imageType ? [element(8, 8, 'CS', imageType), element(8, 0x60, 'CS', 'CT')] : []),
    element(0x0008, 0x0018, 'UI', '1.2.3.4.5'),
    element(0x0020, 0x000d, 'UI', '1.2.3'),
    element(0x0020, 0x000e, 'UI', '1.2.3.4'),
    element(0x0028, 0x0002, 'US', us(planar == null ? 1 : 3)),
    element(0x0028, 0x0004, 'CS', planar == null ? 'MONOCHROME2' : color),
    ...(planar == null ? [] : [element(0x0028, 0x0006, 'US', us(planar))]),
    element(0x0028, 0x0008, 'IS', String(frames)),
    element(0x0028, 0x0010, 'US', us(rows)),
    element(0x0028, 0x0011, 'US', us(columns)),
    element(0x0028, 0x0100, 'US', us(bitsAllocated)),
    element(0x0028, 0x0101, 'US', us(bitsStored)),
    element(0x0028, 0x0102, 'US', us(bitsStored - 1)),
    element(0x0028, 0x0103, 'US', us(signed)),
    element(0x7fe0, 0x0010, 'OW', pixels),
  ]);
  if (syntax === '1.2.840.10008.1.2.2') {
    // File meta stays little endian. Convert the synthetic dataset in place.
    let pos = 140 + bytes.readUInt16LE(138);
    while (pos < bytes.length) {
      const vr = bytes.toString('ascii', pos + 4, pos + 6);
      const long = vr === 'OW';
      const size = long ? bytes.readUInt32LE(pos + 8) : bytes.readUInt16LE(pos + 6);
      bytes.subarray(pos, pos + 4).swap16();
      if (long) bytes.subarray(pos + 8, pos + 12).swap32();
      else bytes.subarray(pos + 6, pos + 8).swap16();
      pos += long ? 12 : 8;
      if (long || vr === 'US') bytes.subarray(pos, pos + size).swap16();
      pos += size;
    }
  }
  return { name: 'synthetic.dcm', size: bytes.length, lastModified: 0, arrayBuffer: async () => Uint8Array.from(bytes).buffer };
}

test('rejects excessive input before reading or decoding and invalid frame counts', async () => {
  let read = false;
  await assert.rejects(parseDicom({ size: 256 * 1024 ** 2 + 1, arrayBuffer() { read = true; } }), /256 MiB/);
  assert.equal(read, false);
  await assert.rejects(parseDicom(makeFile({ rows: 8192, columns: 8192 })), /pixelů/);
  await assert.rejects(parseDicom(makeFile({ frames: '1x' })), /Uspořádání/);
  await assert.rejects(parseDicom(makeFile({ syntax: '1.2.840.10008.1.2.1.99' })), /DICOM/);
});

function fakeCanvas() {
  const canvas = {};
  const context = {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData: image => { canvas.data = image.data; },
  };
  canvas.getContext = () => context;
  return canvas;
}

function sequence(group, tag, ...elements) {
  const item = Buffer.concat(elements);
  const header = Buffer.alloc(8);
  header.writeUInt16LE(0xfffe);
  header.writeUInt16LE(0xe000, 2);
  header.writeUInt32LE(item.length, 4);
  return element(group, tag, 'SQ', Buffer.concat([header, item]));
}

function makeReport() {
  const preamble = Buffer.alloc(132);
  preamble.write('DICM', 128);
  return new File([
    preamble,
    element(2, 0x10, 'UI', '1.2.840.10008.1.2.1'),
    element(8, 0x16, 'UI', '1.2.840.10008.5.1.4.1.1.88.67'),
    element(8, 0x60, 'CS', 'SR'),
    element(0x40, 0xa040, 'CS', 'CONTAINER'),
    sequence(0x40, 0xa043, element(8, 0x104, 'LO', 'Synthetic report')),
    sequence(0x40, 0xa730,
      element(0x40, 0xa040, 'CS', 'NUM'),
      sequence(0x40, 0xa043, element(8, 0x104, 'LO', 'Example')),
      sequence(0x40, 0xa300,
        sequence(0x40, 0x08ea, element(8, 0x100, 'SH', 'mGy')),
        element(0x40, 0xa30a, 'DS', '2.5'))),
  ], 'synthetic-report');
}

test('recognizes spectral input by image type and keeps conventional CT displayable', async () => {
  const ct = type => makeFile({ imageType: ['DERIVED', 'SECONDARY', type].join(String.fromCharCode(92)) });
  const image = await indexDicom(ct('SBI'));
  assert.equal(image.kind, 'sbi');
  assert.equal('pixelOffset' in image, false);
  assert.throws(() => renderDicom(fakeCanvas(), image), /SBI/);
  assert.equal((await indexDicom(ct('AXIAL'))).kind, 'axial');
  assert.equal((await indexDicom(ct('MPR'))).kind, 'mpr');
});

test('reads nested dropped folders until every batch is exhausted', async () => {
  const file = name => ({ isFile: true, file: resolve => resolve(name) });
  const directory = (...batches) => ({
    isDirectory: true,
    createReader: () => ({ readEntries: resolve => resolve(batches.shift() || []) }),
  });
  const folder = directory([file('a')], [directory([file('b')])]);
  assert.deepEqual(await droppedFiles({ items: [{ kind: 'file', webkitGetAsEntry: () => folder }] }), ['a', 'b']);
});

test('reads nested dose measurements but excludes report contents from the index', async () => {
  const file = makeReport();
  const index = await indexDicom(file);
  assert.equal(index.report, true);
  assert.equal('dataset' in index || 'file' in index, false);
  assert.deepEqual(await readReport(file), [
    { depth: 0, label: 'Synthetic report', value: '' },
    { depth: 1, label: 'Example', value: '2.5 mGy' },
  ]);
});

test('reads identifiers and renders signed 12-bit samples', async () => {
  const image = await parseDicom(makeFile());
  assert.equal(image.studyId, '1.2.3');
  assert.equal(image.seriesId, '1.2.3.4');
  assert.deepEqual(defaultWindow(image), { center: 0, width: 4096 });
  const canvas = fakeCanvas();
  renderDicom(canvas, image, { center: 0, width: 4096 });
  assert.deepEqual([canvas.data[0], canvas.data[4], canvas.data[8], canvas.data[12]], [128, 255, 0, 127]);
});

test('renders RGB frames in pixel and plane order without changing colors', async () => {
  const options = { rows: 1, columns: 2, frames: 2, bitsAllocated: 8, bitsStored: 8, signed: 0 };
  for (const planar of [0, 1]) {
    const colors = planar ? [255, 0, 0, 64, 0, 128] : [255, 0, 0, 0, 64, 128];
    const image = await parseDicom(makeFile({ ...options, planar, values: [0, 0, 0, 0, 0, 0, ...colors] }));
    const canvas = fakeCanvas();
    renderDicom(canvas, image, { frame: 1 });
    assert.deepEqual([...canvas.data], [255, 0, 0, 255, 0, 64, 128, 255]);
  }
  await assert.rejects(parseDicom(makeFile({ ...options, planar: 2 })), /podporováno/);
  await assert.rejects(parseDicom(makeFile({ ...options, planar: 0 })), /neúplná/);
});

test('indexes a study without retaining pixels and reads just the requested frame', async () => {
  const source = makeFile({ frames: 2, rows: 1, columns: 2, signed: 0 });
  const file = new File([await source.arrayBuffer()], 'synthetic');
  const metadata = structuredClone(await indexDicom(file));
  assert.equal('bytes' in metadata || 'file' in metadata, false);
  assert.equal(metadata.windowWidth, 2048);
  const frame = await readFrame(file, metadata, 1);
  assert.deepEqual([...frame.bytes], [0, 8, 255, 15]);
  assert.equal(frame.pixelOffset, 0);
  assert.equal(frame.frames, 1);
  await assert.rejects(readFrame(file, metadata, 2), /neexistuje/);
  await assert.rejects(readFrame(file.slice(0, -1), metadata, 1), /Neúplná/);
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

test('indexes a DICOMDIR without treating its references as image pixels', async () => {
  const preamble = Buffer.alloc(132);
  preamble.write('DICM', 128);
  const file = new File([preamble, element(2, 2, 'UI', '1.2.840.10008.1.3.10'),
    element(2, 16, 'UI', '1.2.840.10008.1.2.1'),
    sequence(4, 0x1220, element(4, 0x1511, 'UI', '1.2.3.4.5'))], 'DICOMDIR');
  assert.deepEqual(await indexDicom(file), { directory: true, references: ['1.2.3.4.5'] });
});

test('RLE DICOM decodes the selected frame using fragment offsets', async () => {
  const base = Buffer.from(await makeFile({ syntax: '1.2.840.10008.1.2.5', frames: 2, rows: 1, columns: 2 }).arrayBuffer());
  const prefix = base.subarray(0, -8);
  prefix.write('OB', prefix.length - 8);
  prefix.writeUInt32LE(0xffffffff, prefix.length - 4);
  const item = (length, tag = 0xe000) => {
    const h = Buffer.alloc(8);
    h.writeUInt16LE(0xfffe);
    h.writeUInt16LE(tag, 2);
    h.writeUInt32LE(length, 4);
    return h;
  };
  const fragment = value => {
    const data = Buffer.alloc(68);
    data.writeUInt32LE(2);
    data.writeUInt32LE(64, 4);
    data.writeUInt32LE(66, 8);
    data.set([255, 0, 255, value], 64);
    return data;
  };
  const file = new File([prefix, item(0), item(68), fragment(2), item(68), fragment(7), item(0, 0xe0dd)], 'synthetic');
  const metadata = await indexDicom(file);
  assert.deepEqual([...(await readFrame(file, metadata, 1)).bytes], [7, 0, 7, 0]);
});

test('Big Endian keeps signed values and grayscale levels', async () => {
  const image = await parseDicom(makeFile({ syntax: '1.2.840.10008.1.2.2' }));
  assert.deepEqual(defaultWindow(image), { center: 0, width: 4096 });
  const canvas = fakeCanvas();
  renderDicom(canvas, image);
  assert.deepEqual([...canvas.data.filter((_, i) => i % 4 === 0)], [128, 255, 0, 127]);
});

test('native YBR color and paired 4:2:2 frames use the correct offsets', async () => {
  const options = { rows: 1, columns: 2, planar: 0, bitsAllocated: 8, bitsStored: 8, signed: 0 };
  const canvas = fakeCanvas();
  renderDicom(canvas, await parseDicom(makeFile({ ...options, color: 'YBR_FULL', values: [76, 85, 255, 255, 128, 128] })));
  assert.deepEqual([...canvas.data], [254, 0, 0, 255, 255, 255, 255, 255]);
  const paired = { ...options, color: 'YBR_FULL_422', frames: 2, values: [0, 255, 128, 128, 10, 90, 128, 128] };
  const file = new File([await makeFile(paired).arrayBuffer()], 'synthetic.dcm');
  renderDicom(canvas, await readFrame(file, await indexDicom(file), 1));
  assert.deepEqual([...canvas.data], [10, 10, 10, 255, 90, 90, 90, 255]);
  await assert.rejects(parseDicom(makeFile({ ...paired, columns: 1 })), /Uspořádání/);
});

function syntheticSbi(z = 0) {
  const header = Buffer.alloc(156);
  header.writeUInt32LE(39,0);
  header.writeUInt32LE(61,4);
  header.writeUInt32LE(6,8);
  header.writeFloatLE(1,28);
  header.writeFloatLE(-1024,32);
  const bytes = [];
  for (let y=0;y<512;y++) {
    // Each row has a raised central plateau, surrounded by air.
    const level = y>=96 && y<416 ? 1500+z*80 : 0;
    bytes.push(0xa5,127,0,0x5a,level&255,level>>8,0xa5,254,0,0x5a,0,0,0xa5,126,0);
  }
  [4,11,12,13,26,27].forEach((id,i) => {
    header.writeUInt32LE(i ? 1 : bytes.length,12+24*i);
    header.writeUInt32LE(id,16+24*i);
  });
  const preamble = Buffer.alloc(132);
  preamble.write('DICM',128);
  const payload = Buffer.alloc(8192);
  header.copy(payload);
  Buffer.from(bytes).copy(payload,156);
  return Buffer.concat([preamble,
    element(2,16,'UI','1.2.840.10008.1.2.1'),
    element(8,8,'CS','DERIVED\\SECONDARY\\SBI'),
    element(8,22,'UI','1.2.840.10008.5.1.4.1.1.7'),
    element(8,24,'UI','1.2.3.4.'+(z+1)), element(8,96,'CS','CT'), element(8,112,'LO','Philips'),
    element(32,13,'UI','1.2.3'), element(32,14,'UI','1.2.3.4'), element(32,19,'IS',String(z+1)),
    element(32,50,'DS','0\\0\\'+2*z), element(32,55,'DS','1\\0\\0\\0\\1\\0'), element(32,82,'UI','1.2.3'),
    element(40,2,'US',us(1)), element(40,4,'CS','MONOCHROME2'),
    element(40,16,'US',us(8)), element(40,17,'US',us(512)), element(40,48,'DS','0.5\\0.5'),
    element(40,256,'US',us(16)), element(40,257,'US',us(16)), element(40,258,'US',us(15)),
    element(40,259,'US',us(0)), element(0x7fe0,16,'OW',payload),
  ]);
}

test('SBI channel 4 remains readable after packing, re-packing and restoration', async () => {
  const { packFile, repackFile, restoreOriginal } = await import('../src/compression.js');
  const raw = syntheticSbi();
  const file = new File([raw],'test.dcm');
  const m = await indexDicom(file);
  assert.equal(m.kind,'sbiCT');
  assert.equal(m.rows,512);
  assert.equal('bytes' in m,false);
  let record = await packFile(file,m,'medium');
  for (const mode of ['strong','full']) {
    const frame = await readFrame(record.file,record.image,0);
    const pixels = new DataView(frame.bytes.buffer);
    assert.equal(pixels.getInt16(0,true),-1024);
    assert.equal(pixels.getInt16(2*(256*512+200),true),476);
    assert.equal(pixels.getInt16(2*(256*512+420),true),-1024);
    record = await repackFile(record.file,record.image,mode);
  }
  assert.deepEqual(Buffer.from(await (await restoreOriginal(record.file,record.image)).arrayBuffer()),raw);
  raw.writeUInt32LE(62,raw.length-8192+4);
  assert.equal((await indexDicom(new File([raw],'test.dcm'))).kind,'sbi');
});

test('SBI rejects overflows and truncated escapes, and expands runs inside literals', async () => {
  const { decodeSbi } = await import('../src/sbi.js');
  const packed = Buffer.from([0x5a,0xa5,255,0,1, ...Array(1023).fill([0xa5,255,0]).flat()]);
  // 255 output zeros followed by a delta and 1023 complete runs.
  const frame = decodeSbi(packed);
  assert.equal(new DataView(frame.buffer).getInt16(510,true),-1023);
  for (const bad of [[0xa5],[0x5a,0],[255],[0x5a,0,16],[...packed,0],packed.subarray(0,-3)]) {
    assert.throws(() => decodeSbi(bad),/SBI/);
  }
});
