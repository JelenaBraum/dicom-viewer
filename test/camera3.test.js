import test from 'node:test';
import assert from 'node:assert/strict';
import {frameSize,overviewRect,cameraFrame} from '../src/camera3.js';
import {renderer} from '../src/volume.js';
import {mesh,project} from '../src/surface.js';

const volume={size:[80,16,16],extent:[80,16,16],data:new Uint8Array(80*16*16)};
for (let z=3;z<13;z++) for (let y=3;y<13;y++) for (let x=4;x<76;x++)
  volume.data[x+80*(y+16*z)]=200;
const view={yaw:0,pitch:0,zoom:2,threshold:100,upper:255,opacity:80,color:'ivory',
  crop:[0,100,0,100,0,100],clean:true,smooth:0};
const model=mesh(volume,view);
function render(view,side) {
  const result=renderer(volume,view,side);
  for (let y=0;y<result.height;y++) result.row(y);
  return result;
}

test('rectangular camera uses the whole viewport within a bounded pixel budget',()=>{
  assert.deepEqual(frameSize(80,4),{width:160,height:40});
  assert.deepEqual(frameSize(80,0.25),{width:40,height:160});
  assert.deepEqual(frameSize(80,16),{width:320,height:20});
  for (const aspect of [0.125,0.5,1,2,8,16,Infinity]) {
    const frame=frameSize(512,aspect);
    assert.ok(frame.width*frame.height<513**2);
  }
  assert.deepEqual(overviewRect({zoom:2,aspect:1,panX:0.1,panY:-0.1}),
    {x:0.35,y:0.15000000000000002,width:0.5,height:0.5});
});

for (const [name,draw] of [['volume',render],['surface',(view,side)=>project(model,volume,view,side)]]) {
  test(`${name}: rectangular viewport retains the centre and reveals the formerly clipped sides`,()=>{
    const square=draw(view,40),wide=draw({...view,aspect:4},80);
    let outside=0;
    for (let y=0;y<40;y++) {
      assert.deepEqual(wide.rgba.slice((y*160+60)*4,(y*160+100)*4),square.rgba.slice(y*40*4,(y+1)*40*4));
      for (let x=0;x<160;x++) if ((x<60 || x>=100) && wide.rgba[(y*160+x)*4+3]) outside++;
    }
    assert.ok(outside>0,'geometry should extend into the available side space');
  });
  test(`${name}: camera pan shifts the image without changing anatomy or scale`,()=>{
    const initial=draw({...view,aspect:4},80);
    const shifted=draw({...view,aspect:4,panX:10/(40*view.zoom)},80);
    for (let y=0;y<40;y++)
      assert.deepEqual(shifted.rgba.slice(y*160*4,(y*160+150)*4),initial.rgba.slice((y*160+10)*4,(y+1)*160*4));
  });
}

test('surface picking follows the shifted camera and rejects clicks outside the image',()=>{
  const initial=project(model,volume,{...view,aspect:4},80);
  const shifted=project(model,volume,{...view,aspect:4,panX:0.125},80);
  assert.notEqual(initial.pick(0.5,0.5),null);
  assert.equal(shifted.pick(70/160,0.5),initial.pick(80/160,0.5));
  assert.equal(shifted.pick(1,0.5),null);
  const camera=cameraFrame(volume.extent,{...view,aspect:4,panX:0.125},80);
  assert.ok(Math.abs(camera.targetX*camera.scale-10)<1e-10);
});
