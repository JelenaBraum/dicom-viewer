import test from 'node:test';
import assert from 'node:assert/strict';
import { binaryStl, binaryGlb } from '../src/model-export.js';

const model={count:3,chunks:[Float32Array.from([
  0,0,0,0,0,1,
  20,0,0,0,0,1,
  0,30,0,0,0,1,
])]};

test('STL exports physical dimensions in millimetres', async () => {
  const blob=binaryStl(model);
  const view=new DataView(await blob.arrayBuffer());
  assert.equal(blob.size,134);
  assert.equal(view.getUint32(80,true),1);
  assert.equal(view.getFloat32(84+12+12,true),20);
  assert.equal(view.getFloat32(84+12+24+4,true),30);
});

test('GLB exports the same surface in metres', async () => {
  const view=new DataView(await binaryGlb(model).arrayBuffer());
  assert.equal(view.getUint32(0,true),0x46546c67);
  assert.equal(view.getUint32(4,true),2);
  assert.equal(view.getUint32(8,true),view.byteLength);
  const jsonLength=view.getUint32(12,true);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(view.buffer,20,jsonLength)));
  assert.equal(json.accessors[0].count,3);
  assert.deepEqual(json.accessors[0].max,[0.02,0.03,0]);
  assert.ok(Math.abs(view.getFloat32(20+jsonLength+8+12,true)-0.02)<1e-7);
});
