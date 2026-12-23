import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, insert, renderer } from '../src/volume.js';

test('bounded sampling preserves physical extent and reverses the sagittal stack', () => {
  const { size, extent, map } = layout([
    { length: 3, source: 2, mm: 2, step: -8 },
    { length: 4, source: 0, mm: 1, step: 1 },
    { length: 2, source: 1, mm: 3, step: 4 },
  ], 3);
  assert.deepEqual(size, [3,3,2]);
  assert.deepEqual(extent, [6,4,6]);
  const data = new Uint8ClampedArray(18);
  for (const { index, offset } of map[2]) {
    insert(data, map, { bytes: Uint8Array.from({ length: 8 }, (_,i) => 10*index+i),
      bitsAllocated: 8, bitsStored: 8, pixelOffset: 0, columns: 4, slope: 1, intercept: 0 }, offset, 0, 255);
  }
  assert.deepEqual([...data], [20,10,0,22,12,2,23,13,3,24,14,4,26,16,6,27,17,7]);
});

test('asymmetric phantom rotates, clips, changes opacity and disappears above threshold', () => {
  const data = new Uint8ClampedArray(1000);
  data.fill(200, 520, 524);
  const draw = changes => {
    const { row, rgba } = renderer({ data, size: [10,10,10], extent: [10,10,10] },
      { yaw: 0, pitch: 0, zoom: 1, threshold: 40, opacity: 60, color: 'ice',
        crop: [0,100,0,100,0,100], ...changes }, 64);
    for (let i=0; i<64; i++) row(i);
    return rgba;
  };
  const full = draw({});
  assert.ok(full.some(Boolean));
  assert.notDeepEqual(draw({ yaw: Math.PI/2 }), full);
  assert.notDeepEqual(draw({ opacity: 10 }), full);
  assert.ok(!draw({ threshold: 210 }).some(Boolean));
  assert.ok(!draw({ crop: [50,100,0,100,0,100] }).some(Boolean));
});
