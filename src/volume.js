import {colorScale} from './color-scale.js';
import { pixelValue } from './dicom.js';
import { cameraFrame } from './camera3.js';

// Store a bounded display copy in left, posterior, inferior order.
export function layout(axes, limit) {
  const size = axes.map(a => Math.min(limit, a.length));
  const map = [];
  axes.forEach(({ source, length, step }, i) => {
    const stride = [1, size[0], size[0]*size[1]][i];
    map[source] = Array.from({ length: size[i] }, (_, k) => ({
      index: Math.floor((k + 0.5) * length / size[i]),
      offset: (step < 0 ? size[i]-1-k : k) * stride,
    }));
  });
  return { size, map, extent: axes.map(a => a.length * a.mm) };
}

// The final grid is limited by total samples, not the longest axis.
// Keep thin stacks at native resolution whenever the memory profile permits.
export function sampleLimit(axes, profile) {
  const budget = { low: 4, balanced: 28, high: 56 }[profile] * 1024 ** 2;
  let lo = 1, hi = Math.max(...axes.map(a => a.length));
  while (lo < hi) {
    const mid = Math.ceil((lo+hi)/2);
    if (axes.reduce((n,a) => n*Math.min(mid,a.length),1) <= budget) lo = mid;
    else hi = mid-1;
  }
  return lo;
}

export function insert(data, map, frame, offset, low, width) {
  const raw = data.BYTES_PER_ELEMENT === 2;
  const source = raw ? { ...frame, slope: 1, intercept: 0 } : frame;
  for (const y of map[1]) {
    const row = y.index * frame.columns;
    for (const x of map[0]) {
      const value = pixelValue(source, row+x.index);
      data[offset + y.offset + x.offset] = raw ? value : (value - low) * 255 / width;
    }
  }
}

const colors = { ivory: [255,213,159], ice: [111,212,255], gray: [235,239,243], copper: [255,126,82] };

// Orthographic front-to-back compositing. Intersect each ray with the six
// clipping planes in millimetres before converting to voxel coordinates.
export function interpolate(data, nx, ny, nz, x, y, z) {
  x = Math.max(0, Math.min(nx-1, x));
  y = Math.max(0, Math.min(ny-1, y));
  z = Math.max(0, Math.min(nz-1, z));
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const p = i+nx*(j+ny*k);
  const a = i+1<nx ? 1 : 0, b = j+1<ny ? nx : 0, c = k+1<nz ? nx*ny : 0;
  x -= i; y -= j; z -= k;
  const u = (data[p]*(1-x)+data[p+a]*x)*(1-y)+(data[p+b]*(1-x)+data[p+b+a]*x)*y;
  const v = (data[p+c]*(1-x)+data[p+c+a]*x)*(1-y)+(data[p+c+b]*(1-x)+data[p+c+b+a]*x)*y;
  return u*(1-z)+v*z;
}

export function renderer({ data, mask, size, extent, gain = 1, bias = 0 }, view, side) {
  const { yaw, pitch, threshold, opacity, color, crop } = view;
  const [nx,ny,nz] = size;
  const scale = size.map((v,i) => v / extent[i]);
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  const right = [c,s,0], down = [-s*b,c*b,a], direction = [-s*a,c*a,-b];
  const {width,height,unit,targetX,targetY}=cameraFrame(extent,view,side);
  const step = Math.max(Math.hypot(...extent)/2048, unit * 0.65, 0.75 / Math.max(...scale));
  const min = extent.map((v,i) => v * (crop[2*i]/100 - 0.5));
  const max = extent.map((v,i) => v * (crop[2*i+1]/100 - 0.5));
  const [dx,dy,dz] = direction.map((v,i) => v*step*scale[i]);
  const [r,g,blue] = colors[color],lut=colorScale(view.colorMode);
  const rgba = new Uint8ClampedArray(width*height*4);
  const fine = side > 144;
  const sample = (x,y,z) => interpolate(data,nx,ny,nz,x-0.5,y-0.5,z-0.5);
  const alpha = Float32Array.from({ length: 256 }, (_,v) =>
    1 - Math.exp(-Math.max(0,v-threshold) * opacity * step / 9000));
  const origin = [0,0,0];
  function row(j) {
    for (let i=0; i<width; i++) {
      let start = -Infinity, end = Infinity;
      for (let k=0; k<3; k++) {
        const p = origin[k] = ((i+0.5-width/2)*unit+targetX)*right[k] +
          ((j+0.5-height/2)*unit+targetY)*down[k];
        const d = direction[k];
        if (Math.abs(d) < 1e-8) {
          if (p < min[k] || p >= max[k]) end = -Infinity;
        } else {
          const t = (min[k]-p)/d, u = (max[k]-p)/d;
          start = Math.max(start, Math.min(t,u));
          end = Math.min(end, Math.max(t,u));
        }
      }
      if (!(end > start)) continue;
      const count = Math.min(2048, Math.ceil((end-start)/step));
      start += Math.min(step, end-start)/2;
      let x = nx/2+(origin[0]+start*direction[0])*scale[0];
      let y = ny/2+(origin[1]+start*direction[1])*scale[1];
      let z = nz/2+(origin[2]+start*direction[2])*scale[2];
      let light = 0, remain = 1, hit = false, redSum=0,greenSum=0,blueSum=0;
      const overlay = view.overlay && mask;
      for (let h=0; h<count && (remain>0.008 || (overlay && !hit)) && start+h*step<end; h++, x+=dx,y+=dy,z+=dz) {
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        if (ix<0 || iy<0 || iz<0 || ix>=nx || iy>=ny || iz>=nz) continue;
        const p = ix+nx*(iy+ny*iz);
        if (overlay && mask[p]) hit=true;
        if (remain<=0.008) continue;
        const value = Math.min(255, (fine ? sample(x,y,z) : data[p])*gain+bias);
        if (value <= threshold) continue;
        const gx = (sample(x-1,y,z)-sample(x+1,y,z))*scale[0]*gain;
        const gy = (sample(x,y-1,z)-sample(x,y+1,z))*scale[1]*gain;
        const gz = (sample(x,y,z-1)-sample(x,y,z+1))*scale[2]*gain;
        const diffuse = Math.max(0,-(gx*direction[0]+gy*direction[1]+gz*direction[2]) /
          Math.sqrt(1+gx*gx+gy*gy+gz*gz));
        const weight = remain*alpha[Math.round(value)];
        const shaded=weight * (0.32+0.85*diffuse) * (0.55+value/450);
        light+=shaded;
        if(lut){const at=4*Math.round(value);redSum+=shaded*lut[at];greenSum+=shaded*lut[at+1];blueSum+=shaded*lut[at+2];}
        remain -= weight;
      }
      const p = 4*(j*width+i);
      if (remain < 1) light /= 1-remain;
      rgba[p] = lut?(remain<1?redSum/(1-remain):0):r*light;
      rgba[p+1] = lut?(remain<1?greenSum/(1-remain):0):g*light;
      rgba[p+2] = lut?(remain<1?blueSum/(1-remain):0):blue*light;
      rgba[p+3] = 255*(1-remain);
      // Project through occluding anatomy too, so additions below the threshold remain visible.
      if (hit) {
        const alpha=0.5+0.5*(1-remain);
        rgba[p]=(127.5+0.5*(1-remain)*rgba[p])/alpha;
        rgba[p+1]=(32.5+0.5*(1-remain)*rgba[p+1])/alpha;
        rgba[p+2]=(74+0.5*(1-remain)*rgba[p+2])/alpha;
        rgba[p+3]=255*alpha;
      }
    }
  }
  return { rgba, row, width, height };
}

// Separable area resampling of signed, little-endian SBI channel 4.
// Keep only one source slice and one accumulator, including at bin boundaries.
export async function averageSbi(data, map, dimensions, read) {
  const [xs,ys,zs] = map.map((axis,d) => axis.map(({ offset },i) => {
    const n = dimensions[d], m = axis.length;
    const start = i*n, end = start+n;
    const parts = [];
    for (let j=Math.floor(start/m); j*m<end; j++) {
      parts.push({ index:j, weight:(Math.min(end,(j+1)*m)-Math.max(start,j*m))/n });
    }
    return { offset, parts };
  }));
  const plane = new Float64Array(xs.length*ys.length);
  const sum = new Float64Array(plane.length);
  const row = new Float64Array(xs.length);
  let previous = -1;
  for (const z of zs) {
    sum.fill(0);
    for (const { index, weight } of z.parts) {
      if (index !== previous) {
        const bytes = await read(index);
        if (!bytes) return false;
        const pixels = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
        plane.fill(0);
        let y = 0;
        for (const bin of ys) {
          for (const source of bin.parts) {
            const start = source.index*dimensions[0];
            for (let x=0; x<xs.length; x++) {
              let value = 0;
              for (const part of xs[x].parts) value += part.weight*pixels.getInt16(2*(start+part.index),true);
              row[x] = value;
            }
            for (let x=0; x<xs.length; x++) plane[y+x] += source.weight*row[x];
          }
          y += xs.length;
        }
        previous = index;
      }
      for (let i=0; i<sum.length; i++) sum[i] += weight*plane[i];
    }
    let i = 0;
    for (const y of ys) for (const x of xs) data[z.offset+y.offset+x.offset] = Math.round(sum[i++]);
  }
  return true;
}
