import {surfaceColors} from './surface-colors.js';
import { cameraFrame } from './camera3.js';

// Marching Cubes. Trace the contours on each cube face once for all 256
// cases. On ambiguous faces keep diagonally touching foreground separate.
const corners = Array.from({ length: 8 }, (_, i) => [i&1, (i>>1)&1, i>>2]);
const edges = [];
for (let i=0; i<8; i++) for (const bit of [1,2,4]) if (!(i&bit)) edges.push([i,i+bit]);
const faces = [[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]];
const cases = Array.from({ length: 256 }, (_, mask) => {
  const links = edges.map(() => []);
  function connect(a,b) { links[a].push(b); links[b].push(a); }
  for (const face of faces) {
    const cuts = [];
    face.forEach((v,i) => {
      const w = face[(i+1)%4];
      if (!!(mask & (1<<v)) !== !!(mask & (1<<w)))
        cuts.push(edges.findIndex(e => e.includes(v) && e.includes(w)));
    });
    if (cuts.length === 4) {
      if (mask & (1<<face[0])) cuts.unshift(cuts.pop());
      connect(cuts[2],cuts[3]);
    }
    if (cuts.length) connect(cuts[0],cuts[1]);
  }
  const triangles = [], used = new Set();
  for (let first=0; first<12; first++) {
    if (!links[first].length || used.has(first)) continue;
    let prev = first, cur = links[first][0];
    used.add(first);
    while (cur !== first) {
      used.add(cur);
      const next = links[cur].find(e => e !== prev);
      if (next !== first) triangles.push(first,cur,next);
      prev = cur;
      cur = next;
    }
  }
  return triangles;
});

// Filter connected regions before smoothing. Never change the source volume.
export function segment({ data, size, gain = 1, bias = 0, extent = size }, { threshold, upper, crop, clean, seed, smooth }, binary = false) {
  const [nx,ny,nz] = size, slice = nx*ny;
  const field = new Uint8Array(data.length);
  const bounds = crop.map((p,i) => Math.round(size[i>>1]*p/100));
  for (let z=bounds[4]; z<bounds[5]; z++) for (let y=bounds[2]; y<bounds[3]; y++) {
    for (let x=bounds[0]; x<bounds[1]; x++) {
      const i = x+y*nx+z*slice;
      const value = data[i]*gain+bias;
      if (value>threshold && (upper===255 || value<=upper)) field[i] = 255;
    }
  }
  if (clean || seed != null) {
    const work = new Uint32Array(data.length);
    for (let i=0; i<data.length; i++) {
      if (field[i] !== 255 || (seed != null && i !== seed)) continue;
      let tail = 1;
      field[i] = 1;
      work[0] = i;
      for (let j=0; j<tail; j++) {
        const p = work[j], x = p%nx, y = Math.floor(p/nx)%ny;
        for (const q of [x ? p-1 : -1,x+1<nx ? p+1 : -1,y ? p-nx : -1,y+1<ny ? p+nx : -1,p-slice,p+slice]) {
          if (field[q] === 255) { field[q] = 1; work[tail++] = q; }
        }
      }
      if (seed == null && tail<64) for (let j=0; j<tail; j++) field[work[j]] = 0;
      if (seed != null) break;
    }
    for (let i=0; i<field.length; i++) field[i] = field[i] === 1 ? 255 : 0;
  }
  if (binary) return field;
  // Keep the continuous threshold crossing within each edge. Excluded
  // components and cropped voxels must stay outside the surface.
  if (data.BYTES_PER_ELEMENT > 1) {
    for (let z=bounds[4]; z<bounds[5]; z++) for (let y=bounds[2]; y<bounds[3]; y++) {
      for (let x=bounds[0]; x<bounds[1]; x++) {
        const i = x+y*nx+z*slice, value = data[i]*gain+bias;
        const margin = Math.min(value-threshold, upper===255 ? Infinity : upper-value);
        if (!field[i] && margin >= 0) continue;
        field[i] = Math.max(0, Math.min(255, Math.round(127.5+margin*3)));
      }
    }
  }
  // Soften the densely sampled directions more than the thick-slice axis.
  const pitch = extent.map((mm,i) => mm/size[i]);
  const finest = Math.min(...pitch);
  const filters = [[1,nx],[nx,ny],[slice,nz]].map(([step,n],i) =>
    [step,n,Math.max(0.06,0.25*finest/pitch[i])]);
  let src = field, dst = smooth ? new Uint8Array(data.length) : null;
  for (let pass=0; pass<smooth; pass++) {
    for (const [step,n,weight] of filters) {
      for (let i=0; i<src.length; i++) {
        const k = Math.floor(i/step)%n;
        const neighbors = (k ? src[i-step] : 0) + (k+1<n ? src[i+step] : 0);
        dst[i] = Math.round(src[i]+weight*(neighbors-2*src[i]));
      }
      [src,dst] = [dst,src];
    }
  }
  return src;
}

export const triangleLimit = 2500000;
const triangleCounts = cases.map(edges => edges.length/3);

// Sample native cells, including the closing faces of the crop. Each corner
// drops out once, so at most eight mask changes cover all 255 thresholds.
export function surfaceCosts({data,size,gain=1,bias=0,extent=size}, {crop,upper,smooth=0}) {
  const b=crop.map((p,i)=>Math.round(size[i>>1]*p/100));
  const [nx,ny,nz]=size.map((_,i)=>b[2*i+1]-b[2*i]+1);
  const cells=nx*ny*nz, n=Math.min(smooth>1 ? 12000 : 65536,cells);
  const changes=new Int32Array(256), events=new Uint16Array(8);
  // Approximate the threshold after the separable blur on a local patch.
  // Compute a crossing once per corner, not a new mask for every threshold.
  const blur=smooth && data.BYTES_PER_ELEMENT>1;
  const pitch=extent.map((mm,i)=>mm/size[i]), finest=Math.min(...pitch);
  const weights=pitch.map(mm=>Math.max(0.06,0.25*finest/mm));
  const taps=weights.map(w=>{
    let kernel=[1];
    for (let pass=0;pass<smooth;pass++) {
      const next=new Float64Array(kernel.length+2);
      kernel.forEach((v,j)=>{ next[j]+=w*v; next[j+1]+=(1-2*w)*v; next[j+2]+=w*v; });
      kernel=next;
    }
    return kernel;
  });
  const px=size[0], plane=px*size[1];
  function crossing(u,v,w) {
    let value=0;
    for (let k=0;k<taps[2].length;k++) {
      const z=w+k-smooth;
      if (z<b[4] || z>=b[5]) continue;
      for (let j=0;j<taps[1].length;j++) {
        const y=v+j-smooth;
        if (y<b[2] || y>=b[3]) continue;
        const base=plane*z+px*y;
        let row=0;
        for (let l=0;l<taps[0].length;l++) {
          const x=u+l-smooth;
          if (x<b[0] || x>=b[1]) continue;
          const raw=data[base+x]*gain+bias;
          if (upper===255 || raw<=upper) row+=taps[0][l]*Math.max(0,raw);
        }
        value+=taps[1][j]*taps[2][k]*row;
      }
    }
    return value;
  }
  let random=17;
  for (let i=0;i<n;i++) {
    random=(Math.imul(random,1664525)+1013904223)>>>0;
    const cell=n===cells ? i : Math.floor((i+random/4294967296)*cells/n);
    const x=b[0]-1+cell%nx, y=b[2]-1+Math.floor(cell/nx)%ny, z=b[4]-1+Math.floor(cell/(nx*ny));
    let mask=0, count=0;
    for (let k=0;k<8;k++) {
      const u=x+(k&1), v=y+((k>>1)&1), w=z+(k>>2);
      if (u<b[0] || u>=b[1] || v<b[2] || v>=b[3] || w<b[4] || w>=b[5]) continue;
      const value=blur ? crossing(u,v,w) : data[u+size[0]*(v+size[1]*w)]*gain+bias;
      if (value<=0 || (upper<255 && value>upper)) continue;
      mask|=1<<k;
      const event=Math.min(255,Math.ceil(value))*8+k;
      let j=count++;
      while (j && events[j-1]>event) { events[j]=events[j-1]; j--; }
      events[j]=event;
    }
    changes[0]+=triangleCounts[mask];
    for (let j=0;j<count;j++) {
      const before=triangleCounts[mask];
      mask^=1<<(events[j]&7);
      changes[events[j]>>3]+=triangleCounts[mask]-before;
    }
  }
  let sum=0;
  return Float64Array.from(changes.subarray(0,255),delta=>(sum+=delta)*cells/n);
}

export function mesh(volume, options) {
  const { size, extent } = volume;
  const [nx,ny,nz] = size, slice = nx*ny;
  const field = segment(volume, options);
  const pitch = extent.map((v,i) => v/size[i]);
  const offsets = corners.map(([x,y,z]) => x+y*nx+z*slice);
  const chunks = [];
  let chunk, count = 0;
  const step = [1,nx,slice];
  const vertices = new Float32Array(12*6);
  const origin = [0,0,0];
  const at = (x,y,z) => x<0 || y<0 || z<0 || x>=nx || y>=ny || z>=nz ? 0 : field[x+y*nx+z*slice];
  for (let z=-1; z<nz; z++) for (let y=-1; y<ny; y++) for (let x=-1; x<nx; x++) {
    const base = x+y*nx+z*slice;
    const inside = x>=0 && y>=0 && z>=0 && x+1<nx && y+1<ny && z+1<nz;
    let mask = 0;
    for (let k=0; k<8; k++) {
      const v = inside ? field[base+offsets[k]] : at(x+(k&1),y+((k>>1)&1),z+(k>>2));
      if (v>=128) mask |= 1<<k;
    }
    if (!mask || mask===255) continue;
    origin[0]=x; origin[1]=y; origin[2]=z;
    let seen = 0;
    for (const e of cases[mask]) {
      if (!(seen & (1<<e))) {
        seen |= 1<<e;
        const [i,j] = edges[e], a = corners[i], b = corners[j];
        const va = at(x+a[0],y+a[1],z+a[2]), vb = at(x+b[0],y+b[1],z+b[2]);
        const t = (127.5-va)/(vb-va);
        let norm = 0;
        for (let d=0; d<3; d++) {
          vertices[e*6+d] = (origin[d]+a[d]+t*(b[d]-a[d])+0.5-size[d]/2)*pitch[d];
          const gradient = (k,c) => {
            const p = base+offsets[k], coord = origin[d]+c[d];
            if (!inside) {
              const u=x+c[0], v=y+c[1], w=z+c[2];
              return at(u-(d===0),v-(d===1),w-(d===2))-at(u+(d===0),v+(d===1),w+(d===2));
            }
            return (coord ? field[p-step[d]] : 0)-(coord+1<size[d] ? field[p+step[d]] : 0);
          };
          const g = ((1-t)*gradient(i,a)+t*gradient(j,b))/pitch[d];
          vertices[e*6+3+d] = g;
          norm += g*g;
        }
        norm = Math.sqrt(norm) || 1;
        for (let d=3; d<6; d++) vertices[e*6+d] /= norm;
      }
      if (count >= triangleLimit*3) throw Object.assign(new Error('Model je příliš složitý.'), { code: 'COMPLEX' });
      if (count%12288===0) { chunk = new Float32Array(12288*6); chunks.push(chunk); }
      for (let d=0; d<6; d++) chunk[(count%12288)*6+d] = vertices[e*6+d];
      count++;
    }
  }
  return { chunks, count };
}

export function project(model, volume, view, side) {
  const { extent, size, gain = 1, bias = 0 } = volume;
  const { yaw, pitch, color } = view;
  const [r,g,b] = { ivory:[255,220,178], ice:[132,221,255], gray:[238,241,245], copper:[255,145,98] }[color];
  const c=Math.cos(yaw), s=Math.sin(yaw), a=Math.cos(pitch), h=Math.sin(pitch);
  const {width,height,scale,targetX,targetY}=cameraFrame(extent,view,side);
  const depth = new Float32Array(width*height).fill(Infinity);
  const rgba = new Uint8ClampedArray(width*height*4);
  const v = new Float32Array(12),rgb=new Float32Array(9),colors=surfaceColors(model,volume,view.colorMode);
  for (let k=0; k<model.count; k+=3) {
    const data = model.chunks[Math.floor(k/12288)];
    for (let j=0; j<3; j++) {
      const p = (k%12288+j)*6, q = j*4;
      const x=data[p], y=data[p+1], z=data[p+2], m=-s*x+c*y;
      v[q] = width/2+scale*(c*x+s*y-targetX);
      v[q+1] = height/2+scale*(h*m+a*z-targetY);
      v[q+2] = a*m-h*z;
      const u=data[p+3], w=data[p+4], l=data[p+5], n=-s*u+c*w;
      const horizontal=c*u+s*w, vertical=h*n+a*l, facing=h*l-a*n;
      const key = Math.max(0,-0.38*horizontal-0.48*vertical+0.79*facing);
      const fill = Math.max(0,0.8*horizontal-0.2*vertical+0.45*facing);
      const highlight = Math.max(0,-0.2*horizontal-0.25*vertical+0.945*facing);
      v[q+3] = 0.16+0.70*key+0.19*fill+0.13*highlight**20;
      if(colors)for(let channel=0;channel<3;channel++)rgb[j*3+channel]=colors[(k+j)*3+channel]*v[q+3];
    }
    const ax=v[4]-v[0], ay=v[5]-v[1], bx=v[8]-v[0], by=v[9]-v[1];
    const det = ax*by-ay*bx;
    if (Math.abs(det)<1e-8) continue;
    const x0=Math.max(0,Math.floor(Math.min(v[0],v[4],v[8]))), x1=Math.min(width,Math.ceil(Math.max(v[0],v[4],v[8])));
    const y0=Math.max(0,Math.floor(Math.min(v[1],v[5],v[9]))), y1=Math.min(height,Math.ceil(Math.max(v[1],v[5],v[9])));
    for (let y=y0; y<y1; y++) for (let x=x0; x<x1; x++) {
      const dx=x+0.5-v[0], dy=y+0.5-v[1];
      const u=(dx*by-dy*bx)/det, w=(dy*ax-dx*ay)/det, t=1-u-w;
      if (u<0 || w<0 || t<0) continue;
      const d=t*v[2]+u*v[6]+w*v[10], i=y*width+x;
      if (d>=depth[i]) continue;
      depth[i]=d;
      const light=t*v[3]+u*v[7]+w*v[11];
      if(colors)for(let channel=0;channel<3;channel++)rgba[i*4+channel]=t*rgb[channel]+u*rgb[3+channel]+w*rgb[6+channel];
      else {rgba[i*4]=r*light; rgba[i*4+1]=g*light; rgba[i*4+2]=b*light;} rgba[i*4+3]=255;
    }
  }
  function pick(px,py) {
    const i=Math.floor(px*width), j=Math.floor(py*height);
    if (i<0 || j<0 || i>=width || j>=height) return null;
    const d=depth[j*width+i];
    if (!Number.isFinite(d)) return null;
    const u=(i+0.5-width/2)/scale+targetX, w=(j+0.5-height/2)/scale+targetY;
    const point=[c*u-s*(h*w+a*d),s*u+c*(h*w+a*d),a*w-h*d];
    const [x,y,z]=point.map((p,k) => Math.floor((p/extent[k]+0.5)*size[k]));
    let best=null, dist=Infinity;
    for (let k=z-2;k<=z+2;k++) for (let l=y-2;l<=y+2;l++) for (let m=x-2;m<=x+2;m++) {
      if ([m,l,k].some((q,f) => q<view.crop[2*f]*size[f]/100 || q>=view.crop[2*f+1]*size[f]/100)) continue;
      const p=m+size[0]*(l+size[1]*k);
      const value = volume.data[p]*gain+bias;
      if (value<=view.threshold || (view.upper!==255 && value>view.upper)) continue;
      const delta=[m,l,k].reduce((sum,q,f) => sum+((q+0.5-size[f]/2)*extent[f]/size[f]-point[f])**2,0);
      if (delta<dist) { best=p; dist=delta; }
    }
    return best;
  }
  return { rgba, pick, width, height };
}
