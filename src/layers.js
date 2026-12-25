// One label per voxel. Keep 255 as the original foreground label.
export const labels = [0,255,2,3];

export function pack(data) {
  const bytes=new Uint8Array(Math.ceil(data.length/4));
  // A single write per four voxels. Missing tail samples encode as zero.
  for (let j=0,i=0;j<bytes.length;j++,i+=4) {
    const a=data[i], b=data[i+1], c=data[i+2], d=data[i+3];
    bytes[j]=(a===255?1:a) | (b===255?1:b)<<2 | (c===255?1:c)<<4 | (d===255?1:d)<<6;
  }
  return bytes;
}
export function unpack(bytes,length) {
  if (bytes.length!==Math.ceil(length/4)) throw new Error('Invalid layer size');
  const data=new Uint8Array(length);
  for (let i=0;i<length;i++) data[i]=labels[(bytes[i>>2] >> (2*(i&3))) & 3];
  return data;
}

// Simultaneous growth from two markers along connected foreground paths.
// Ties stay with the first marker. Disconnected islands keep their labels.
export function divide(data,[w,h],a,b,label,destination) {
  if (a===b || data[a]!==label || data[b]!==label || data.includes(destination)) throw new Error('Invalid markers');
  const plane=w*h, queue=new Uint32Array(data.length);
  let tail=2;
  queue[0]=a;
  queue[1]=b;
  data[a]=1;
  data[b]=destination;
  function visit(i,v) {
    if (data[i]===label) { data[i]=v; queue[tail++]=i; }
  }
  for (let j=0;j<tail;j++) {
    const p=queue[j], x=p%w, y=Math.floor(p/w)%h, v=data[p];
    if (x) visit(p-1,v);
    if (x+1<w) visit(p+1,v);
    if (y) visit(p-w,v);
    if (y+1<h) visit(p+w,v);
    if (p>=plane) visit(p-plane,v);
    if (p+plane<data.length) visit(p+plane,v);
  }
  for (let i=0;i<data.length;i++) if (data[i]===1) data[i]=label;
  return data;
}

// Foreground and background are relative intensities in the current slice.
// Grow only connected foreground, leaving other layers untouched.
export function foreground(pixels,w,values,a,b,label) {
  const fg=values[a], bg=values[b];
  if (!Number.isFinite(fg) || !Number.isFinite(bg) || fg===bg || (pixels[a] && pixels[a]!==label)) return false;
  const queue=new Uint32Array(pixels.length);
  let tail=0;
  for (let i=0;i<pixels.length;i++) if (pixels[i]===label) pixels[i]=0;
  function visit(i) {
    if (pixels[i]===0 && Math.abs(values[i]-fg)<Math.abs(values[i]-bg)) {
      pixels[i]=label;
      queue[tail++]=i;
    }
  }
  visit(a);
  for (let j=0;j<tail;j++) {
    const i=queue[j];
    if (i%w) visit(i-1);
    if (i%w!==w-1) visit(i+1);
    visit(i-w); visit(i+w);
  }
  return true;
}

export function signature(grid) {
  return JSON.stringify(grid.sorted.map(({key,image:m})=>[key,m.studyId,m.seriesId,m.rows,m.columns,
    m.modality,m.spatial.reference,m.spatial.phase,m.spatial.orientation,m.spatial.position,m.spatial.spacing]));
}
