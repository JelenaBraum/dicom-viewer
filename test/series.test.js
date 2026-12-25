import test from 'node:test';
import assert from 'node:assert/strict';
import { cineTiming, describe, frameDelay, hasGap, searchable } from '../src/series.js';
import { renderDicom } from '../src/dicom.js';

test('cine uses increments between frames and rejects incomplete or invalid vectors',()=>{
  const tags={x00181065:'0\\80\\125',x00181063:'40'};
  const ds={elements:{x00181065:{length:8}},string:key=>tags[key]};
  const timing=cineTiming(ds,3);
  assert.deepEqual(timing,[80,125]);
  assert.equal(frameDelay({timing},1),125);
  assert.equal(cineTiming(ds,2),40);
  ds.elements.x00280009={length:4};
  ds.uint16=(_,i)=>i ? 0x1065 : 0x18;
  tags.x00181065='0\\0\\40';
  assert.equal(cineTiming(ds,3),undefined);
  assert.equal(frameDelay({},0),125);
});

test('description and gap checks use spatial tags, not instance numbers',()=>{
  const stack=[4,0,1,2].map(z=>({image:{modality:'MR',frames:1,spatial:{
    phase:[],position:[z,0,0],reference:'same',orientation:[0,1,0,0,0,1]
  }}}));
  assert.equal(hasGap(stack),true);
  assert.deepEqual(describe(stack[0].image),['Boční řezy',false]);
  stack[0].image.spatial.position[0]=3;
  assert.equal(hasGap(stack),false);
  assert.equal(searchable('Boční ŘEZY'),'bocni rezy');
  stack[0].image.spatial.phase[8]='LOCALIZER';
  assert.equal(describe(stack[0].image)[1],true);
});

test('thumbnails cap pixel storage and preserve planar RGB channels',()=>{
  const count=240*120;
  const bytes=new Uint8Array(count*3);
  bytes.fill(210,0,count); bytes.fill(85,count,2*count);
  let result;
  const canvas={getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:r=>result=r.data})};
  renderDicom(canvas,{bytes,photometric:'RGB',rows:120,columns:240,frames:1,planar:1,pixelOffset:0,bitsAllocated:8},
    {thumbnail:true,center:128,width:256});
  assert.deepEqual([canvas.width,canvas.height],[96,48]);
  assert.deepEqual([...result.slice(-4)],[210,85,0,255]);
});
