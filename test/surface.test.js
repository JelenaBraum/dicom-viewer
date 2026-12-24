import test from 'node:test';
import assert from 'node:assert/strict';
import { mesh, project, segment } from '../src/surface.js';

const volume = { size:[16,16,16], extent:[16,16,32], data:new Uint8Array(4096) };
const view = { crop:[0,100,0,100,0,100], clean:true, threshold:120, upper:255,
  yaw:0, pitch:0, zoom:1, color:'ivory', smooth:0 };
for (let z=5;z<10;z++) for (let y=5;y<10;y++) for (let x=1;x<6;x++) {
  volume.data[x+16*y+256*z] = 150;
  volume.data[x+9+16*y+256*z] = 210;
}
volume.data[0] = 250;

test('six-neighbor segmentation removes specks and isolates the picked region', () => {
  const count = opts => segment(volume,{...view,...opts}).filter(Boolean).length;
  assert.equal(count({}),250);
  assert.equal(count({ clean:false }),251);
  assert.equal(count({ upper:160 }),125);
  assert.equal(count({ crop:[50,100,0,100,0,100] }),125);
  const model = mesh(volume,view);
  const { rgba, pick } = project(model,volume,view,128);
  assert.ok(rgba.some(Boolean));
  assert.equal(pick(0,0),null);
  const seed = pick(0.38,0.5);
  assert.ok(seed != null);
  assert.equal(volume.data[seed],150);
  assert.equal(count({ seed }),125);
  assert.equal(mesh(volume,{ ...view, seed }).count*2,model.count);
  assert.equal(volume.data[0],250);
});

test('surface interpolation responds to smoothing and empty selections', () => {
  const plain = mesh(volume,view), soft = mesh(volume,{ ...view, smooth:1 });
  assert.ok(soft.count>0 && soft.count%3===0);
  assert.notDeepEqual(plain.chunks[0],soft.chunks[0]);
  assert.equal(mesh(volume,{ ...view, threshold:253 }).count,0);
  assert.ok(soft.chunks[0].every(Number.isFinite));
});

test('raw CT threshold uses the intercept and retains sub-window differences', () => {
  const raw = { size:[3,1,1], extent:[3,1,1], data:Uint16Array.of(1024,1249,1250),
    gain:255/2500, bias:-24*255/2500 };
  const field = segment(raw,{ ...view, threshold:125, clean:false });
  assert.ok(field[0]<128);
  assert.ok(field[1]<128 && field[2]>=128);
});
