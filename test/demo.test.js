import test from 'node:test';
import assert from 'node:assert/strict';
import { toy } from '../src/demo.js';
import { geometry } from '../src/geometry.js';
import { readFrame, pixelValue } from '../src/dicom.js';

test('toy has isotropic geometry and a calibration ball of radius 10 mm', async () => {
  const all = toy();
  const items = all.slice(0, 109);
  assert.equal(all.length, 327);
  const values = [];
  for (const offset of [0,109,218]) {
    const { file, image } = all[offset+54];
    assert.deepEqual(image.spatial, items[54].image.spatial);
    assert.equal(image.modality, offset ? 'MR' : 'CT');
    const frame = await readFrame(file, image, 0);
    values.push([pixelValue(frame, 160*192+96), pixelValue(frame, 70*192+143)]);
  }
  assert.deepEqual(values, [[5,-90],[90,850],[980,560]]);
  assert.equal(items.length, 109);
  assert.deepEqual(geometry(items, 64).axes.map(a => a.length), [192, 109, 192]);
  const { file, image } = items[54];
  const frame = await readFrame(file, image, 0);
  assert.equal(pixelValue(frame, 160 * 192 + 28), 980);
  assert.equal(pixelValue(frame, 160 * 192 + 39), -1000);
});
