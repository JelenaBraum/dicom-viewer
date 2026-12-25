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
