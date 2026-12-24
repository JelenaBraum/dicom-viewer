import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, insert, renderer, interpolate, sampleLimit, averageSbi } from '../src/volume.js';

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

test('native grid follows the profile budget and preserves adjacent 12-bit samples', () => {
  const axes = [512,512,80].map(length => ({ length }));
  assert.equal(sampleLimit(axes,'balanced'),512);
  const limit = sampleLimit(axes,'low');
  assert.ok(limit*limit*80 <= 4*1024**2 && (limit+1)**2*80 > 4*1024**2);
  const data = new Uint16Array(2);
  const map = [[{ index:0, offset:0 },{ index:1, offset:1 }],[{ index:0, offset:0 }]];
  insert(data,map,{ columns:2, bitsAllocated:16, bitsStored:12, pixelOffset:0,
    bytes:Uint8Array.of(0,4,1,4), slope:1, intercept:-1024 },0,-1000,2500);
  assert.deepEqual([...data],[1024,1025]);
});

test('trilinear reconstruction respects sample centres, boundaries and signed data', () => {
  const data = Int16Array.of(-12,-10,-8,-6,4,6,8,10);
  assert.equal(interpolate(data,2,2,2,0.5,0.5,0.5),-1);
  assert.equal(interpolate(data,2,2,2,1,0,0.25),-6);
  assert.equal(interpolate(data,2,2,2,-1,3,1),8);
});

test('SBI reduction weights partial voxels, reverses slices and reads each plane once', async () => {
  const axes = [0,1,2].map(source => ({ source, length:3, mm:1, step:source===2 ? -9 : 1 }));
  const { map } = layout(axes,2);
  const data = new Int16Array(8), calls = [];
  await averageSbi(data,map,[3,3,3],async z => {
    calls.push(z);
    const bytes = new Uint8Array(18);
    for (let i=0;i<9;i++) new DataView(bytes.buffer).setInt16(i*2,27*z+3*i-39,true);
    return bytes;
  });
  assert.deepEqual(calls,[0,1,2]);
  assert.deepEqual([...data],[10,14,22,26,-26,-22,-14,-10]);
});
