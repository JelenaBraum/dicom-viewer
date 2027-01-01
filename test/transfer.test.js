import {test} from 'node:test';
import assert from 'node:assert/strict';
import {opacityTable,transmissionWeight,validTransfer} from '../src/transfer.js';
import {surfaceColors} from '../src/surface-colors.js';
import {colorScale} from '../src/color-scale.js';
test('transparency interpolates control points and preserves the legacy default',()=>{
 const view={threshold:55,opacity:12},step=.7;
 const old=Float32Array.from({length:256},(_,v)=>1-Math.exp(-Math.max(0,v-55)*12*step/9000));
 assert.deepEqual(opacityTable(view,step),old);
 assert.deepEqual(opacityTable({...view,transfer:[0,0,0,0,0]},step),old);
 assert.ok(opacityTable({...view,transfer:[100,100,100,100,100]},step).every(v=>v===0));
 assert.equal(transmissionWeight([0,100,0,0,0],32),.5);
 assert.equal(transmissionWeight([0,100,0,0,0],64),0);
 assert.equal(transmissionWeight([0,0,0,0,100],255),0);
 for(const bad of [null,[],[0,0,0,0,NaN],[0,0,0,0,101]]){assert.equal(validTransfer(bad),false);assert.deepEqual(opacityTable({...view,transfer:bad},step),old);}
});
test('surface colours sample signed original data in physical coordinates and cache by model',()=>{
 const model={count:3,chunks:[new Float32Array([-1,0,0,0,0,1, 0,0,0,0,0,1, 1,0,0,0,0,1])]},before=model.chunks[0].slice();
 const volume={size:[3,1,1],extent:[3,1,1],data:new Int16Array([-100,0,100]),gain:1,bias:100};
 const colors=surfaceColors(model,volume,'intensity'),lut=colorScale('intensity');
 for(let i=0;i<3;i++)assert.deepEqual(colors.subarray(i*3,i*3+3),lut.subarray(i*400,i*400+3));
 assert.equal(surfaceColors(model,volume,'intensity'),colors);
 assert.notDeepEqual(surfaceColors(model,volume,'rainbow'),colors);
 assert.deepEqual(model.chunks[0],before);assert.equal(surfaceColors(model,volume,'none'),null);
});
