import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, deflateRawSync } from 'node:zlib';
import { FrameCache, frameIndex } from '../src/cache.js';
import { zipEntries, extractEntry } from '../src/zip.js';
import { decodeRLE } from '../src/rle.js';
import { repackFile } from '../src/compression.js';

function zip(data, name = 'nested/image', method = 8) {
  const packed = method === 8 ? deflateRawSync(data) : data;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(crc32(data), 14);
  local.writeUInt32LE(packed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50);
  local.copy(central, 6, 4, 30);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(local.length + name.length + packed.length, 16);
  return Buffer.concat([local, Buffer.from(name), packed, central, Buffer.from(name), end]);
}

test('ZIP reads stored and deflated entries and checks CRC and actual size', async () => {
  const data = Buffer.from('synthetic'.repeat(250));
  for (const method of [0, 8]) {
    const file = new Blob([zip(data, 'folder/image', method)]);
    const [entry] = await zipEntries(file);
    const result = await extractEntry(file, entry);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), data);
    await assert.rejects(extractEntry(file, { ...entry, bytes: 10 }));
    await assert.rejects(extractEntry(file, { ...entry, crc: 0 }));
  }
  await assert.rejects(zipEntries(new Blob([zip(data, '../bad')])));
  await assert.rejects(zipEntries(new Blob([zip(data, 'bad', 99)])));
  const oversized = zip(data);
  oversized.writeUInt32LE(268435457, oversized.length - 22 - 46 - 12 + 24);
  await assert.rejects(zipEntries(new Blob([oversized])));
});

test('frame index resolves variable frame counts and cache enforces LRU and generation boundaries', async () => {
  const series = frameIndex([1, 4, 2].map(frames => ({ image: { frames, rows: 1, columns: 4, bitsAllocated: 8 } })));
  assert.equal(series.total, 7);
  assert.equal(series.at(4).frame, 3);
  assert.equal(series.at(5).frame, 0);
  assert.equal(series.at(7), null);
  let loads = 0;
  const cache = new FrameCache(async () => { loads++; return { bytes: new Uint8Array(4) }; });
  cache.limit = 8;
  await Promise.all([cache.get(0), cache.get(0)]);
  assert.equal(loads, 1);
  await cache.get(1);
  await cache.get(0);
  await cache.get(2);
  assert.deepEqual([...cache.entries.keys()], [0, 2]);
  assert.equal(cache.bytes, 8);
  const pending = cache.get(3);
  cache.clear();
  await pending;
  assert.equal(cache.bytes, 0);
  cache.setProfile('low');
  cache.schedule(series, 2, 4);
  assert.equal(cache.queue.length, 0);
  cache.setProfile('balanced');
  cache.schedule(series, 2, 4);
  await cache.prefetch();
  assert.deepEqual([...cache.entries.keys()], [3, 1, 4, 0]);
  cache.clear();
});

test('recompression restores metadata, multiple frames and trailing bytes exactly', async () => {
  let image = { pixelOffset: 3, frames: 2, rows: 256, columns: 256, bitsAllocated: 16 };
  let file = new Blob(['abc', new Uint16Array(131072).fill(2000), 'tail']);
  const before = await file.arrayBuffer();
  for (const mode of ['medium', 'strong', 'full']) {
    ({ file, image } = await repackFile(file, image, mode));
    assert.equal(image.packing?.mode || 'full', mode);
    if (mode !== 'full') await assert.rejects(repackFile(file.slice(0, -5), image, 'full'));
  }
  assert.deepEqual(await file.arrayBuffer(), before);
});

test('RLE handles 16-bit byte planes, planar RGB and truncated runs', () => {
  const data = Buffer.alloc(72);
  data.writeUInt32LE(2);
  data.writeUInt32LE(64, 4);
  data.writeUInt32LE(68, 8);
  data.set([2, 1, 2, 3, 254, 7, 128, 128], 64);
  const image = { rows: 1, columns: 3, bitsAllocated: 16 };
  assert.deepEqual([...decodeRLE(data.subarray(0,70), image)], [7, 1, 7, 2, 7, 3]);
  assert.throws(() => decodeRLE(data.subarray(0,69), image));
  data.writeUInt32LE(3);
  data.writeUInt32LE(70, 12);
  data.set([254, 9], 70);
  assert.deepEqual([...decodeRLE(data, { ...image, bitsAllocated: 8, photometric: 'RGB' })], [1,2,3,7,7,7,9,9,9]);
});
