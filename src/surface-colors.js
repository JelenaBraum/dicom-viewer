import {colorScale} from './color-scale.js';
import {interpolate} from './volume.js';
const cache=new WeakMap();
// Sample the original display volume at mesh vertices, including smoothed masks.
// One cached palette per model; camera and lighting never resample the data.
export function surfaceColors(model,volume,mode){
  const lut=colorScale(mode);if(!lut)return null;
  let entry=cache.get(model);
  if(!entry||entry.volume!==volume){
    const values=new Uint8Array(model.count),{data,size,extent,gain=1,bias=0}=volume;
    for(let i=0;i<model.count;i++){
      const chunk=model.chunks[Math.floor(i/12288)],p=(i%12288)*6;
      const xyz=[0,1,2].map(k=>(chunk[p+k]/extent[k]+.5)*size[k]-.5);
      values[i]=Math.round(Math.max(0,Math.min(255,interpolate(data,...size,...xyz)*gain+bias)));
    }
    entry={volume,values};cache.set(model,entry);
  }
  if(entry.mode!==mode){
    const colors=new Uint8Array(model.count*3);
    for(let i=0;i<model.count;i++)for(let c=0;c<3;c++)colors[3*i+c]=lut[4*entry.values[i]+c];
    entry.colors=colors;entry.mode=mode;
  }
  return entry.colors;
}
