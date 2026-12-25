import test from 'node:test';
import assert from 'node:assert/strict';
import { geometry, plane } from '../src/geometry.js';

function phantom() {
  return [2,0,1].map(z => ({ image: {
    modality: 'CT', frames: 1, photometric: 'MONOCHROME2', columns: 4, rows: 2, bitsAllocated: 8,
    spatial: { source: true, phase: [], reference: 'same', position: [10,20,3*z],
      orientation: [1,0,0,0,1,0], spacing: [2,0.5] },
  } }));
}

test('asymmetric phantom sorts by physical position, aligns all views and keeps pixel pitch', () => {
  const grid = geometry(phantom());
  assert.deepEqual(grid.axes.map(a => a.mm), [0.5,2,3]);
  const data = Uint8Array.from(grid.sorted.flatMap(({ image }) =>
    Array.from({ length: 8 }, (_,i) => 100*image.spatial.position[2]/3 + i)));
  const cut = order => [...plane(data, grid, [2,1,0], order)];
  assert.deepEqual(cut([0,1,2]), [200,201,202,203,204,205,206,207]);
  assert.deepEqual(cut([0,2,1]), [204,205,206,207,104,105,106,107,4,5,6,7]);
  assert.deepEqual(cut([1,2,0]), [202,206,102,106,2,6]);
});

test('sagittal source reverses the normal and preserves superior to inferior rows', () => {
  const items = phantom();
  for (const { image: { spatial: s } } of items) {
    s.orientation = [0,1,0,0,0,-1];
    s.position = [-s.position[2],0,0];
  }
  const grid = geometry(items);
  assert.deepEqual(grid.axes.map(a => a.step), [-8,1,4]);
  assert.deepEqual([...plane(Uint8Array.from({ length: 24 }, (_,i) => i), grid, [0,0,1], [0,1,2])],
    [20,12,4,21,13,5,22,14,6,23,15,7]);
});

test('rejects gaps, duplicates, tilt, mixed phases, mismatches and oversized volumes', () => {
  for (const patch of [{ position: [10,20,9] }, { position: [10,20,0] }, { position: [11,20,6] },
    { phase: ['2'] }, { reference: 'other' }, { spacing: undefined }, { orientation: [1,0,0,1,0,0] },
    { interval: 1.5 }, { spacing: [1,1] }]) {
    const items = phantom();
    Object.assign(items[0].image.spatial, patch);
    assert.throws(() => geometry(items));
  }
  assert.throws(() => geometry(phantom(), 0), /limit/);
  assert.throws(() => geometry(phantom().slice(1)), /tři/);
});

test('reversed and oblique patient axes keep left and right distinct', () => {
  for (const angle of [0, Math.PI/9]) {
    const items = phantom();
    const c = Math.cos(angle), s = Math.sin(angle);
    for (const {image:{spatial}} of items) {
      spatial.orientation = [-c,-s,0,-s,c,0];
    }
    const grid = geometry(items);
    assert.equal(grid.oblique, angle !== 0);
    assert.deepEqual(grid.axes.map(a=>a.step), [-1,4,8]);
    const data = Uint8Array.from({length:24},(_,i)=>i);
    assert.deepEqual([...plane(data, grid, [0,0,0], [0,1,2])], [3,2,1,0,7,6,5,4]);
  }
});
