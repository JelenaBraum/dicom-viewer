import test from 'node:test';
import assert from 'node:assert/strict';
import { divide, foreground, pack, unpack, signature } from '../src/layers.js';
import { createMask } from '../src/mask.js';

test('packed labels round trip, including partial bytes',()=>{
  for (let i=1;i<=21;i++) {
    const data=Uint8Array.from({length:i},(_,p)=>[255,0,2,3][p%4]);
    assert.deepEqual(unpack(pack(data),i),data);
  }
  for(let byte=0;byte<256;byte++) {
    const data=Uint8Array.from([0,2,4,6],shift=>[0,255,2,3][(byte>>shift)&3]);
    assert.equal(pack(data)[0],byte);
  }
  assert.throws(()=>unpack(new Uint8Array(2),4));
});

test('split across slices keeps islands and separate layers, undo restores all slices',()=>{
  const sorted=[0,1].map(()=>({image:{columns:5,rows:2}}));
  const grid={sorted,axes:[5,2,2].map((length,source)=>({length,source,step:1}))};
  const data=Uint8Array.from([255,255,255,255,0,0,0,3,0,255,255,255,255,255,0,0,0,0,0,255]);
  const mask=createMask(grid,data);
  const split=divide(data.slice(),mask.size,0,3,255,2);
  assert.deepEqual([...split.slice(10)],[255,255,2,2,0,0,0,0,0,255]);
  assert.throws(()=>divide(data.slice(),mask.size,0,3,255,3));
  mask.applySplit(sorted[0],split);
  mask.stroke(sorted[0],0,0,255)([3,0]);
  assert.equal(mask.data[3],2);
  mask.back();
  assert.deepEqual(mask.data,data);
  mask.forward();
  assert.deepEqual(mask.data,split);
});

test('MR selection accepts dark foreground, isolates islands and respects locked labels',()=>{
  const data=Uint8Array.of(0,0,2,0,255,0);
  assert.ok(foreground(data,3,[4,3,4,50,45,2],0,3,255));
  assert.deepEqual([...data],[255,255,2,0,0,0]);
  assert.equal(foreground(data,3,[1,1],0,1,255),false);
});

test('draft signature distinguishes reordered, shifted and different-phase inputs',()=>{
  const item=k=>({key:k,image:{spatial:{phase:[1],position:[0,0,k]}}});
  const sorted=[item(1),item(2)];
  const sig=signature({sorted});
  assert.notEqual(sig,signature({sorted:[...sorted].reverse()}));
  sorted[1].image.spatial.position[1]=0.1;
  assert.notEqual(sig,signature({sorted}));
  sorted[1]=item(2);
  sorted[1].image.spatial.phase=[2];
  assert.notEqual(sig,signature({sorted}));
});
