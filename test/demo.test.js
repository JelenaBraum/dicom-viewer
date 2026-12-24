import test from 'node:test';
import assert from 'node:assert/strict';
import { toy } from '../src/demo.js';
import { geometry } from '../src/geometry.js';
import { readFrame, pixelValue } from '../src/dicom.js';

test('synthetic dog preserves physical geometry and landmark depths across contrasts', async () => {
  const all = toy();
  assert.equal(all.length, 327);
  const items = all.slice(0,109);
  const { axes } = geometry(items,64);
  assert.deepEqual(axes.map(a => a.length), [300,109,328]);
  assert.deepEqual(axes.map(a => a.mm), [1.5,2.4,1.5]);
  for (const [slice,x,y,expected] of [
    [55,94,149,[-90,850,560]], [42,94,149,[5,90,980]],
    [78,203,55,[135,15,12]], [91,184,111,[15,280,185]], [97,223,128,[1250,10,8]],
    [55,266,245,[980,35,25]], [55,273,245,[-1000,0,0]],
  ]) {
    for (let channel=0;channel<3;channel++) {
      const {file,image} = all[109*channel+slice-1];
      assert.deepEqual(image.spatial, items[slice-1].image.spatial);
      assert.equal(image.modality, channel ? 'MR' : 'CT');
      const frame = await readFrame(file,image,0);
      assert.equal(pixelValue(frame,y*300+x),expected[channel], 'slice '+slice);
    }
  }
});
