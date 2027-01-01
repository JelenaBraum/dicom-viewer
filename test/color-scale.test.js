import {test} from 'node:test';
import assert from 'node:assert/strict';
import {colorScale} from '../src/color-scale.js';
import {renderer} from '../src/volume.js';
test('sequential intensity palette has opaque entries and increasing luminance',()=>{
 const colors=colorScale('intensity');let previous=0;
 const linear=v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4;
 for(let i=0;i<256;i++){assert.equal(colors[4*i+3],255);const y=.2126*linear(colors[4*i])+.7152*linear(colors[4*i+1])+.0722*linear(colors[4*i+2]);assert.ok(y>=previous-.0005);previous=y;}
 assert.ok(previous>.7);assert.equal(colorScale('none'),null);assert.equal(colorScale('invalid'),null);
 assert.notDeepEqual(colorScale('rainbow'),colors);
});
test('false colour changes RGB but preserves volume visibility and masks',()=>{
 const volume={size:[8,8,8],extent:[8,8,8],data:new Uint8Array(512).fill(180),mask:new Uint8Array(512).fill(255)};
 const base={yaw:.3,pitch:.2,zoom:1,panX:0,panY:0,aspect:1,threshold:70,opacity:12,crop:[0,100,0,100,0,100],color:'ivory'};
 const render=view=>{const r=renderer(volume,view,32);for(let y=0;y<r.height;y++)r.row(y);return r.rgba;};
 for(const overlay of [false,true]){const mono=render({...base,overlay});for(const colorMode of ['intensity','rainbow']){const colored=render({...base,overlay,colorMode});assert.notDeepEqual(colored,mono);for(let i=3;i<mono.length;i+=4)assert.equal(colored[i],mono[i]);}}
});
