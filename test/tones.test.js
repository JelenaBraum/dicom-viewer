import test from 'node:test';
import assert from 'node:assert/strict';
import { distribution, supportsCT } from '../src/tones.js';
import { renderDicom } from '../src/dicom.js';

const base = {
  rows: 1, frames: 1, pixelOffset: 0, photometric: 'MONOCHROME2',
  slope: 1, intercept: 0, bitsAllocated: 8, bitsStored: 8,
};

test('CT presets exclude MR, secondary RGB captures and non-HU units', () => {
  const ct = { ...base, modality: 'CT', kind: 'axial' };
  assert.equal(supportsCT(ct), true);
  assert.equal(supportsCT({ ...ct, modality: 'MR' }), false);
  assert.equal(supportsCT({ ...ct, rescaleType: 'OD' }), false);
  assert.equal(supportsCT({ ...ct, photometric: 'RGB' }), false);
  assert.equal(supportsCT({ ...ct, kind: undefined }), false);
});

test('auto window uses rescaled samples and drops isolated extreme values', () => {
  const bytes = Uint8Array.from({ length: 100 }, (_, i) => i === 99 ? 255 : i);
  const stats = distribution({ ...base, bytes, columns: 100, slope: 2, intercept: -30 });
  assert.equal(stats.min, -30);
  assert.equal(stats.max, 480);
  assert.equal(stats.width, 195);
  assert.equal(stats.center, 69.5);
  assert.equal(stats.bins.reduce((total, count) => total + count), 100);
});

test('a uniform image has a finite window, including a single pixel', () => {
  const stats = distribution({ ...base, columns: 1, bytes: Uint8Array.of(42) });
  assert.equal(stats.center, 42.5);
  assert.equal(stats.width, 1);
  assert.equal(stats.bins[0], 1);
});

test('RGB histogram respects planar layout', () => {
  const rgb = { ...base, columns: 2, photometric: 'RGB' };
  assert.deepEqual(distribution({ ...rgb, bytes: Uint8Array.of(5, 6, 7, 8, 9, 10) }),
    distribution({ ...rgb, planar: 1, bytes: Uint8Array.of(5, 8, 6, 9, 7, 10) }));
});

test('grayscale lookup masks unused bits and combines negative slope with inversion', () => {
  const image = { ...base, columns: 3, bytes: Uint8Array.of(240, 1, 15), bitsStored: 4,
    photometric: 'MONOCHROME1', slope: -1, intercept: 15 };
  let pixels;
  const canvas = { getContext: () => ({
    createImageData: () => ({ data: new Uint8ClampedArray(12) }),
    putImageData: output => { pixels = output.data; },
  }) };
  renderDicom(canvas, image, { center: 8, width: 16, invert: true });
  assert.deepEqual([pixels[0], pixels[4], pixels[8]], [255, 238, 0]);
});
