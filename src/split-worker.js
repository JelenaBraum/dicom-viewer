import { divide, pack, unpack } from './layers.js';

self.onmessage=({data:{pixels,size,a,b,label,destination,operation}})=>{
  try {
    if (operation==='pack') pixels=pack(pixels);
    else if (operation==='unpack') pixels=unpack(pixels,size);
    else divide(pixels,size,a,b,label,destination);
    self.postMessage(pixels,[pixels.buffer]);
  } catch { self.postMessage(null); }
};
