// Same display scale as the CT preset. This is a relative density
// reference, not a tissue classifier.
export const boneLevel=125;

// Sample at most 48³ centres. Each voxel and each neighbouring pair
// contributes to a whole interval of thresholds via cumulative counts.
export function estimate({ data, size, gain=1, bias=0 }, { crop, surface, upper, ct }) {
  const limits = crop.map((p,i)=>Math.round(size[i>>1]*p/100));
  const axes = size.map((_,i)=>{
    const start=limits[2*i], length=limits[2*i+1]-start;
    return Array.from({length:Math.min(48,length)},(_,k)=>
      start+Math.floor((k+0.5)*length/Math.min(48,length)));
  });
  const [nx,ny,nz]=axes.map(a=>a.length), total=nx*ny*nz;
  const samples=new Uint8Array(total), counts=new Int32Array(256), pairs=new Int32Array(256);
  let i=0;
  for (const z of axes[2]) for (const y of axes[1]) for (const x of axes[0]) {
    const value=data[x+size[0]*(y+size[1]*z)]*gain+bias;
    const end=surface && upper<255 && value>upper ? 0 : Math.min(255,Math.max(0,Math.ceil(value)));
    samples[i]=end;
    counts[end]++;
    if (x!==axes[0][0]) pairs[Math.min(end,samples[i-1])]++;
    if (y!==axes[1][0]) pairs[Math.min(end,samples[i-nx])]++;
    if (z!==axes[2][0]) pairs[Math.min(end,samples[i-nx*ny])]++;
    i++;
  }
  const result=new Uint8Array(255);
  const dimensions=axes.filter(a=>a.length>1).length || 1;
  const dense=counts.slice(boneLevel+1).reduce((a,b)=>a+b,0);
  let kept=0, linked=0;
  for (let t=254;t>=0;t--) {
    kept+=counts[t+1];
    linked+=pairs[t+1];
    const cohesion=linked/(kept*dimensions);
    // Sparse selections and frequent transitions are less likely to
    // survive cleanup. A nearly solid block hides internal structure.
    result[t]=!kept ? 0 : cohesion<0.56 || kept<total*0.002 ? 1 :
      cohesion<0.81 || kept<total*0.02 || kept>total*0.92 ? 2 : 3;
    if (ct && kept) {
      // Compare with this crop at the bone preset. A thin shell may be
      // useful even if its downsampled neighbours look disconnected.
      if (t<boneLevel && kept-dense>kept*0.15) result[t]=6;
      else if (!dense || kept<dense*0.16 || kept<total*0.0005) result[t]=1;
      else if (kept<dense*0.45 || cohesion<0.18) result[t]=2;
      else result[t]=3;
    }
  }
  return result;
}

const half=Math.PI/2;
export const faces=[
  ['Pravá',-half,0],['Levá',half,0],['Zepředu',0,0],['Zezadu',Math.PI,0],
  ['Hlava',0,-half],['Nohy',0,half],
];

// Same right, down and depth basis as both renderers, in patient LPI order.
export function visibleFaces(yaw,pitch) {
  const c=Math.cos(yaw), s=Math.sin(yaw), a=Math.cos(pitch), b=Math.sin(pitch);
  const axes=[[c,-s*b,-s*a],[s,c*b,c*a],[0,a,-b]];
  return faces.flatMap(([label],i)=>{
    const axis=i>>1, sign=i%2 ? 1 : -1;
    const [x,y,z]=axes[axis].map(v=>v*sign);
    if (z>=-0.001) return [];
    const u=axes[(axis+1)%3], v=axes[(axis+2)%3];
    const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([j,k])=>
      [x+j*u[0]+k*v[0],y+j*u[1]+k*v[1]]);
    return [{i,label,x,y,z,points}];
  });
}
