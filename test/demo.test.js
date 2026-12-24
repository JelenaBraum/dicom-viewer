import test from 'node:test';
import assert from 'node:assert/strict';
import { toy } from '../src/demo.js';
import { geometry } from '../src/geometry.js';
import { readFrame, pixelValue } from '../src/dicom.js';

test('toy has isotropic geometry and a calibration ball of radius 10 mm', async () => {
  const items = toy();
  assert.equal(items.length, 109);
  assert.deepEqual(geometry(items, 64).axes.map(a => a.length), [192, 109, 192]);
  const { file, image } = items[54];
  const frame = await readFrame(file, image, 0);
  assert.equal(pixelValue(frame, 160 * 192 + 28), 1150);
  assert.equal(pixelValue(frame, 160 * 192 + 39), -1000);
});
