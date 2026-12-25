import { ImportError } from './issues.js';
import { packFile } from './compression.js';

const limit=256*1024**2;
const fail=(code='NIFTI')=>{ throw new ImportError(code,'NIfTI'); };
const types={2:'Uint8',256:'Int8',4:'Int16',512:'Uint16',8:'Int32',768:'Uint32',16:'Float32',64:'Float64'};
const triplet=fn=>[0,1,2].map(fn);

// NIfTI coordinates are RAS. Convert to the same LPS basis as DICOM before
// sorting. A missing, conflicting or sheared transform is safe for 2D only.
function transform(s,q,real,unit) {
  const scale=({1:1000,2:1,3:0.001})[unit&7];
  if (!scale || (!s && !q)) return;
  let matrix;
  if (q) {
    let [b,c,d]=triplet(i=>real(256,352,i));
    const norm=Math.hypot(b,c,d);
    if (!Number.isFinite(norm) || norm>1.00001) return;
    let a=Math.sqrt(Math.max(0,1-norm*norm));
    if (a<0.00032) { a=0; b/=norm; c/=norm; d/=norm; }
    const pitch=triplet(i=>real(76,104,i+1));
    if (pitch.some(v=>!(v>0))) return;
    if (real(76,104)<0) pitch[2]*=-1;
    const r=[
      [1-2*(c*c+d*d),2*(b*c-a*d),2*(b*d+a*c)],
      [2*(b*c+a*d),1-2*(b*b+d*d),2*(c*d-a*b)],
      [2*(b*d-a*c),2*(c*d+a*b),1-2*(b*b+c*c)],
    ];
    matrix=r.map((row,i)=>[...row.map((v,j)=>v*pitch[j]),real(268,376,i)]);
  }
  if (s) {
    const rows=triplet(i=>[0,1,2,3].map(j=>real(280,400,i*4+j)));
    if (matrix && rows.some((row,i)=>row.some((v,j)=>!Number.isFinite(matrix[i][j]) ||
        Math.abs(v-matrix[i][j])*scale>(j===3?0.1:0.001)))) return;
    matrix=rows;
  }
  const axes=[0,1,2,3].map(j=>triplet(i=>matrix[i][j]*scale*(i===2?1:-1)));
  const lengths=axes.slice(0,3).map(axis=>Math.hypot(...axis));
  if (!axes.flat().every(Number.isFinite) || lengths.some(v=>v<0.001 || v>10000)) return;
  const [x,y,z]=triplet(i=>axes[i].map(v=>v/lengths[i]));
  const dot=(u,v)=>u.reduce((sum,n,i)=>sum+n*v[i],0);
  if (Math.max(Math.abs(dot(x,y)),Math.abs(dot(x,z)),Math.abs(dot(y,z)))>=0.00001) return;
  return {orientation:[...x,...y],spacing:[lengths[1],lengths[0]],interval:lengths[2],
    position:k=>axes[3].map((v,i)=>v+k*axes[2][i])};
}

export function header(buffer) {
  const v=new DataView(buffer);
  if (v.byteLength<352) fail('DAMAGED');
  const le=[348,540].includes(v.getInt32(0,true));
  const size=v.getInt32(0,le), two=size===540;
  if ((!two && size!==348) || v.byteLength<size+4) fail();
  const magic=two?[110,43,50,0,13,10,26,10]:[110,43,49,0];
  if (!magic.every((b,i)=>v.getUint8((two?4:344)+i)===b)) fail();
  const integer=(a,b)=>two?v.getInt32(b,le):v.getInt16(a,le);
  const real=(a,b,i=0)=>two?v.getFloat64(b+8*i,le):v.getFloat32(a+4*i,le);
  const dim=i=>two?Number(v.getBigInt64(16+8*i,le)):v.getInt16(40+2*i,le);
  const rank=dim(0);
  if (rank<2 || rank>4) fail();
  const [w,h,d,t]=[1,2,3,4].map(i=>i<=rank?dim(i):1);
  if (![w,h,d,t].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=8192) ||
      t>512 || w*h>16777216 || d*t>8192) fail('LIMIT');
  const type=types[v.getInt16(two?12:70,le)], bits=v.getInt16(two?14:72,le);
  if (!type || Number(type.match(/\d+/)[0])!==bits) fail();
  const offset=two?Number(v.getBigInt64(168,le)):v.getFloat32(108,le);
  const bytes=w*h*bits/8;
  if (!Number.isSafeInteger(offset) || offset<size+4 || offset%16 || offset+bytes*d*t>buffer.byteLength) fail('DAMAGED');
  const factor=real(112,176);
  const slope=factor || 1, intercept=factor?real(116,184):0;
  if (![slope,intercept].every(Number.isFinite)) fail();
  const spatial=transform(integer(254,348),integer(252,344),real,two?v.getInt32(500,le):v.getUint8(123));
  return {w,h,d,t,offset,bytes,bits,type,le,slope,intercept,spatial,version:two?2:1};
}

async function inflate(file) {
  if (typeof DecompressionStream!=='function') fail();
  const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts=[];
  let size=0;
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) break;
      size+=value.length;
      if (size>limit) { await reader.cancel(); fail('LIMIT'); }
      parts.push(value);
    }
  } catch (e) { if (e instanceof ImportError) throw e; fail('DAMAGED'); }
  return new Blob(parts);
}

// Wide scalar samples stay lossless in storage. The existing display pipeline
// operates on an explicit 16-bit relative window shared by the entire file.
export function displaySamples(bytes,image) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const result=new Uint16Array(image.rows*image.columns);
  const {nativeBytes,scalar,minimum,span,nativeLittle}=image;
  for (let i=0;i<result.length;i++) {
    const value=view['get'+scalar](i*nativeBytes,nativeLittle);
    result[i]=Math.round((value-minimum)/span*65535);
  }
  return new Uint8Array(result.buffer);
}

export async function readNifti(file,mode,progress=()=>{}) {
  const named=/\.nii(?:\.gz)?$/i.test(file.name);
  if (file.size<2) return null;
  const start=new DataView(await file.slice(0,4).arrayBuffer());
  const gzip=start.getUint16(0)===0x1f8b;
  if (file.size>=132 && (named || gzip || (start.byteLength===4 && [true,false].some(le=>[348,540].includes(start.getInt32(0,le))))) &&
      await file.slice(128,132).text()==='DICM') return null;
  if (!named && !gzip && !(start.byteLength===4 && [true,false].some(le=>[348,540].includes(start.getInt32(0,le))))) return null;
  if (file.size>limit) fail('LIMIT');
  progress(0,0);
  const blob=gzip?await inflate(file):file;
  const buffer=await blob.arrayBuffer();
  const {w,h,d,t,offset,bytes,bits,type,le,slope,intercept,spatial,version}=header(buffer);
  const view=new DataView(buffer);
  let min=Infinity,max=-Infinity;
  for (let i=offset;i<offset+bytes*d*t;i+=bits/8) {
    const n=view['get'+type](i,le);
    if (!Number.isFinite(n)) fail();
    if (n<min) min=n;
    if (n>max) max=n;
  }
  const low=min*slope+intercept, high=max*slope+intercept;
  if (![low,high,high-low,max-min].every(Number.isFinite)) fail();
  const wide=bits>16 || (max!==min && Math.abs(high-low)<1);
  const hash=await crypto.subtle.digest('SHA-256',buffer);
  const studyId='nii-'+Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  const metadata={
    studyId,studyLabel:'NIfTI-'+version+' · '+[w,h,d].join(' × ')+' · '+studyId.slice(4,10),modality:'NIfTI',kind:'nifti',
    columns:w,rows:h,frames:1,photometric:'MONOCHROME2',pixelOffset:0,
    bitsAllocated:wide?16:bits,bitsStored:wide?16:bits,signed:!wide&&type.startsWith('Int'),bigEndian:!wide&&!le,
    slope:wide?Math.sign(slope):slope,intercept:wide?(slope<0?65535:0):intercept,
    windowWidth:wide?65536:Math.abs(high-low)+1,windowCenter:wide?32768:low+(high-low+1)/2,
    ...(wide?{nativeBytes:bits/8,nativeLittle:le,scalar:type,minimum:min,span:max-min||1}:{}),
  };
  const slices=[];
  for (let i=0;i<d*t;i++) {
    const z=i%d, phase=Math.floor(i/d)+1, seriesId=studyId+'-'+phase;
    const image={...metadata,id:seriesId+'-'+z,seriesId,instanceNumber:z+1,
      seriesLabel:[t>1?'Objem '+phase+' / '+t:'',wide?'Relativní intenzity':'',spatial?'':'Pouze 2D · nejistá orientace'].filter(Boolean).join(' · '),
      spatial:spatial?{source:true,reference:seriesId,phase:t>1?[String(phase)]:[],spacing:spatial.spacing,
        position:spatial.position(z),orientation:spatial.orientation,interval:spatial.interval}:null};
    const slice=new Blob([new Uint8Array(buffer,offset+i*bytes,bytes)]);
    slices.push(await packFile(slice,image,mode));
    if (i%16===0 || i===d*t-1) progress(i+1,d*t);
  }
  return {slices,original:bytes*d*t};
}
