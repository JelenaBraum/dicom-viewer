import { mesh, surfaceCosts, triangleLimit } from '../src/surface.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {estimate,faces,visibleFaces} from '../src/guide3.js';

test('cube shows the selected patient side and turns with the camera',()=>{
  faces.forEach(([label,yaw,pitch])=>{
    assert.deepEqual(visibleFaces(yaw,pitch).map(f=>f.label),[label]);
  });
  assert.deepEqual(visibleFaces(0.35,-0.15).map(f=>f.label),['Levá','Zepředu','Hlava']);
});

test('threshold guide separates connected, scattered and absent samples',()=>{
  const view={crop:[0,100,0,100,0,100],surface:true,upper:255};
  const data=Uint16Array.from({length:1000},(_,i)=>i%10<5 ? 151 : 0);
  const volume={data,size:[10,10,10],gain:2,bias:-200};
  const levels=estimate(volume,view);
  assert.equal(levels[101],3);
  assert.equal(levels[102],0);
  assert.equal(estimate(volume,{...view,upper:101})[80],0);
  assert.equal(estimate(volume,{...view,upper:101,surface:false})[80],3);
  assert.equal(estimate(volume,{...view,crop:[50,100,0,100,0,100]})[80],0);
  data.forEach((_,i)=>data[i]=(i+Math.floor(i/10)+Math.floor(i/100))%2*300);
  assert.equal(estimate(volume,view)[254],1);
});

test('surface guide matches actual unfiltered triangles including crop and upper cutoff',()=>{
  const size=[13,9,7], data=Int16Array.from({length:819},(_,i)=>(i*31)%450-90);
  const volume={data,size,extent:size,gain:0.91,bias:11};
  for (const upper of [155,255]) {
    const view={crop:[5,89,0,100,10,75],upper,smooth:0,clean:false};
    const estimates=surfaceCosts(volume,view);
    for (const threshold of [0,34,102,115,154,155,201,254]) {
      assert.equal(estimates[threshold],mesh(volume,{...view,threshold}).count/3);
    }
  }
});

test('native adjacent cells reveal a complex surface even when coarse samples alias',()=>{
  const size=[128,128,128], data=Uint8Array.from({length:128**3},(_,i)=>i%2 ? 110 : 130);
  const levels=surfaceCosts({size,data},{crop:[0,100,0,100,0,100],upper:255});
  assert.ok(levels[102]<triangleLimit);
  assert.ok(levels[115]>triangleLimit);
  assert.equal(levels[130],0);
});

test('CT distinguishes a dense core from a connected lower-density shell',()=>{
  const data=Uint8Array.from({length:1000},(_,i)=>i%10<2 ? 160 : 110);
  const levels=estimate({data,size:[10,10,10]},{ct:true,crop:[0,100,0,100,0,100]});
  assert.equal(levels[103],6);
  assert.equal(levels[125],3);
  assert.equal(levels[160],0);
});

test('surface risk tracks smoothing and respects slice spacing',()=>{
  const size=[32,32,32];
  const data=Uint16Array.from({length:32**3},(_,i)=>i%2 ? 110 : 130);
  const view={crop:[0,100,0,100,0,100],upper:255};
  const raw=surfaceCosts({size,data},view);
  const smooth=surfaceCosts({size,data},{...view,smooth:1});
  const thick=surfaceCosts({size,data,extent:[192,32,32]},{...view,smooth:1});
  assert.ok(smooth[115]<raw[115]/2);
  assert.ok(thick[115]>smooth[115]);
  assert.equal(smooth[131],0);
});
