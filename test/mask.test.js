import test from 'node:test';
import assert from 'node:assert/strict';
import { createMask, pixelAt } from '../src/mask.js';
import { segment } from '../src/surface.js';
import { layout, renderer } from '../src/volume.js';

test('screen coordinates invert rotation and mirrors at different scales',()=>{
  for (const scale of [0.25,1,3]) for (const sx of [-1,1]) for (const sy of [-1,1]) {
    for (const [i,[x,y]] of [[-2.5,1.5],[-1.5,-2.5],[2.5,-1.5],[1.5,2.5]].entries()) {
      assert.deepEqual(pixelAt(x*sx*scale,y*sy*scale,i*90,sx,sy,8*scale,6*scale,8,6),[1,4]);
    }
  }
});

test('native mask follows permuted and reversed axes, including reduced sample centres',()=>{
  const sorted=Array.from({length:3},()=>({image:{columns:8,rows:6}}));
  const axes=[{source:2,length:3,step:-48},{source:0,length:8,step:-1},{source:1,length:6,step:8}];
  const grid={sorted,axes};
  const data=Uint8Array.from({length:144},(_,i)=>i);
  const mask=createMask(grid,data);
  assert.equal(mask.slice(sorted[1])[4*8+1],1+3*(6+4*8));
  for (const limit of [2,3,4,8]) {
    const {size,map}=layout(axes,limit);
    const sampled=mask.sample(size);
    for (const z of map[2]) for (const y of map[1]) for (const x of map[0]) {
      assert.equal(sampled[x.offset+y.offset+z.offset],mask.slice(sorted[z.index])[x.index+8*y.index]);
    }
  }
  assert.ok(!mask.matches({sorted:sorted.map(it=>({...it}))}));
  data.fill(0);
  const draw=mask.stroke(sorted[0],0,255);
  draw([0,2]); draw([7,2]);
  assert.equal(mask.slice(sorted[0]).filter(Boolean).length,8);
  mask.stroke(sorted[1],1,255)([0,0]);
  assert.equal(mask.slice(sorted[1]).filter(Boolean).length,3);
  assert.equal(mask.back(),sorted[1]);
  assert.equal(mask.back(),sorted[0]);
  assert.ok(!data.some(Boolean));
  assert.equal(mask.forward(),sorted[0]);
  mask.stroke(sorted[0],0,0)([2,2]);
  assert.equal(mask.redo.length,0);
  assert.equal(mask.slice(sorted[0])[18],0);
});

test('mask preserves cropped connected selection, projects even below threshold',()=>{
  const volume={data:Uint16Array.of(0,200,200,0,200,0,0,0),size:[4,2,1],extent:[4,2,1]};
  const view={threshold:100,upper:255,crop:[0,100,0,100,0,100],seed:1,smooth:2,yaw:0,pitch:0,zoom:1,opacity:50,color:'gray'};
  volume.mask=segment(volume,view,true);
  assert.deepEqual([...volume.mask],[0,255,255,0,0,0,0,0]);
  for (const overlay of [true,false]) {
    const {row,rgba}=renderer(volume,{...view,threshold:254,overlay},64);
    for (let j=0;j<64;j++) row(j);
    assert.equal(rgba.some(Boolean),overlay);
  }
  assert.equal(volume.data[4],200);
});
