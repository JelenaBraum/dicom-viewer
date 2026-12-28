// ZIP with stored entries. PNG data are already compressed, and no data leave the browser.
const table=Uint32Array.from({length:256},(_,value)=>{
  for(let i=0;i<8;i++) value=value&1 ? 0xedb88320^(value>>>1) : value>>>1;
  return value;
});

export const MAX_ARCHIVE_BYTES=512*1024*1024;

async function checksum(blob) {
  let crc=0xffffffff;
  const reader=blob.stream().getReader();
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      for(const byte of value) crc=table[(crc^byte)&255]^(crc>>>8);
    }
  } finally { reader.releaseLock(); }
  return ~crc>>>0;
}

export class ZipExport {
  constructor() { this.parts=[]; this.entries=[]; this.size=0; }
  async add(name,blob) {
    if(!/^[a-zA-Z0-9._/-]+$/.test(name) || name.includes('..') || name.startsWith('/') ||
        !blob?.size || this.entries.length>=65535) throw new Error('Neplatná položka archivu.');
    const bytes=new TextEncoder().encode(name);
    if(bytes.length>65535 || blob.size>0xffffffff || this.size+30+bytes.length+blob.size>MAX_ARCHIVE_BYTES)
      throw new Error('Archiv PNG je příliš velký. Stáhněte studie nebo série jednotlivě.');
    const crc=await checksum(blob), offset=this.size;
    const header=new Uint8Array(30+bytes.length),view=new DataView(header.buffer);
    view.setUint32(0,0x04034b50,true);
    view.setUint16(4,20,true);
    view.setUint16(6,0x0800,true);
    view.setUint32(14,crc,true);
    view.setUint32(18,blob.size,true);
    view.setUint32(22,blob.size,true);
    view.setUint16(26,bytes.length,true);
    header.set(bytes,30);
    this.parts.push(header,blob);
    this.entries.push({bytes,crc,size:blob.size,offset});
    this.size+=header.length+blob.size;
  }
  finish() {
    const start=this.size, directory=[];
    for(const entry of this.entries) {
      const {bytes,crc,size,offset}=entry;
      const row=new Uint8Array(46+bytes.length),view=new DataView(row.buffer);
      view.setUint32(0,0x02014b50,true);
      view.setUint16(4,20,true);
      view.setUint16(6,20,true);
      view.setUint16(8,0x0800,true);
      view.setUint32(16,crc,true);
      view.setUint32(20,size,true);
      view.setUint32(24,size,true);
      view.setUint16(28,bytes.length,true);
      view.setUint32(42,offset,true);
      row.set(bytes,46);
      directory.push(row);
      this.size+=row.length;
    }
    if(this.size+22>MAX_ARCHIVE_BYTES) throw new Error('Archiv PNG je příliš velký.');
    const tail=new ArrayBuffer(22),view=new DataView(tail);
    view.setUint32(0,0x06054b50,true);
    view.setUint16(8,this.entries.length,true);
    view.setUint16(10,this.entries.length,true);
    view.setUint32(12,this.size-start,true);
    view.setUint32(16,start,true);
    return new Blob([...this.parts,...directory,tail],{type:'application/zip'});
  }
}
