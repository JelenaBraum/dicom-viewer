import test from 'node:test';
import assert from 'node:assert/strict';
import { packFile, unpackBlock, frameSize } from '../src/compression.js';
import { readFrame } from '../src/dicom.js';

const header = new Uint8Array([0, 1, 2]);
function synthetic(image) {
  const size = frameSize(image);
  const bytes = Uint8Array.from({ length: size * image.frames }, (_, i) =>
    image.bitsAllocated === 16 ? (((i >> 1) % 2048) * 157) >> ((i % 2) * 8) : i * 19 + (i >> 8));
  return new File([header, bytes, header], 'synthetic');
}

for (const options of [
  { bitsAllocated: 16, photometric: 'MONOCHROME2', signed: true },
  { bitsAllocated: 8, photometric: 'MONOCHROME1' },
  { bitsAllocated: 8, photometric: 'RGB', planar: 0 },
  { bitsAllocated: 8, photometric: 'RGB', planar: 1 },
]) {
  const image = { ...options, rows: 128, columns: 256, frames: 3, pixelOffset: header.length };
  test(`lossless frame access for ${image.photometric} ${image.bitsAllocated} bit, planar ${image.planar ?? '-'}`, async () => {
    const file = synthetic(image);
    assert.equal((await packFile(file, image, 'full')).file, file);
    let limit = file.size;
    for (const mode of ['medium', 'strong']) {
      const packed = await packFile(file, image, mode);
      assert.ok(packed.file.size <= limit);
      limit = packed.file.size;
      assert.equal(packed.image.packing.mode, mode);
      if (mode === 'strong') assert.ok(packed.image.packing.blocks.some(b => b.codec === 'delta'));
      for (const frame of [2, 0, 1]) {
        const original = await readFrame(file, image, frame);
        const restored = await readFrame(packed.file, packed.image, frame);
        assert.deepEqual(restored.bytes, original.bytes);
      }
      assert.deepEqual(new Uint8Array(await packed.file.slice(-3).arrayBuffer()), header);
      await assert.rejects(readFrame(packed.file.slice(0, 4), packed.image, 2));
    }
  });
}

test('retains the raw block when compression would increase its size', async () => {
  const image = { bitsAllocated: 8, photometric: 'MONOCHROME2', rows: 1, columns: 128, frames: 2, pixelOffset: 0 };
  const raw = Uint8Array.from({ length: 128 }, (_, i) => i);
  const file = new Blob([raw, new Uint8Array(128)]);
  const packed = await packFile(file, image, 'medium');
  assert.deepEqual(packed.image.packing.blocks.map(b => b.codec), ['raw', 'gzip']);
  assert.deepEqual((await readFrame(packed.file, packed.image, 0)).bytes, raw);
  const small = new Blob([raw]);
  assert.equal((await packFile(small, { ...image, frames: 1 }, 'medium')).file, small);
});

test('preserves entire non-image documents and rejects a wrong output length', async () => {
  for (const metadata of [{ report: true }, { kind: 'sbi' }]) {
    const file = new Blob(['synthetic'.repeat(500)]);
    const packed = await packFile(file, { ...metadata, frames: 1 }, 'strong');
    assert.deepEqual(await unpackBlock(packed.file, packed.image, 0, file.size), new Uint8Array(await file.arrayBuffer()));
    await assert.rejects(unpackBlock(packed.file, packed.image, 0, 12));
  }
});
