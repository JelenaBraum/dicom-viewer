import { divide } from './layers.js';

self.onmessage=({data:{pixels,size,a,b,label,destination}})=>{
  try {
    divide(pixels,size,a,b,label,destination);
    self.postMessage(pixels,[pixels.buffer]);
  } catch { self.postMessage(null); }
};
