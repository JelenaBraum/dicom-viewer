export function nifti({two=false,le=true,t=2,d=3,type=4,transform='s',scale=1}={}) {
  const offset=two?544:352, bytes=type===16?4:2;
  const buf=Buffer.alloc(offset+6*d*t*bytes);
  const v=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
  const short=(at,n)=>v.setInt16(at,n,le);
  const real=(a,b,n)=>two?v.setFloat64(b,n,le):v.setFloat32(a,n,le);
  v.setInt32(0,two?540:348,le);
  buf.write(two?'n+2\0\r\n\x1a\n':'n+1\0',two?4:344);
  [4,3,2,d,t,1,1,1].forEach((n,i)=>two?v.setBigInt64(16+8*i,BigInt(n),le):short(40+2*i,n));
  short(two?12:70,type);
  short(two?14:72,bytes*8);
  if (two) v.setBigInt64(168,544n,le);
  else v.setFloat32(108,352,le);
  real(112,176,scale);
  if (two) v.setInt32(500,2,le);
  else buf[123]=2;
  if (transform.includes('s')) {
    if (two) v.setInt32(348,1,le);
    else short(254,1);
    [0.5,0,0,1,0,2,0,2,0,0,3,3].forEach((n,i)=>real(280+4*i,400+8*i,n));
  }
  if (transform.includes('q')) {
    if (two) v.setInt32(344,1,le);
    else short(252,1);
    [-1,0.5,2,3].forEach((n,i)=>real(76+4*i,104+8*i,n));
  }
  for (let i=0;i<6*d*t;i++) {
    if (type===16) v.setFloat32(offset+4*i,(i-1)/100,le);
    else short(offset+2*i,i-1);
  }
  return buf;
}
