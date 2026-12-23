import { pixelValue } from './dicom.js';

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

export function insert(data, map, frame, offset, low, width) {
  for (const y of map[1]) {
    const row = y.index * frame.columns;
    for (const x of map[0]) {
      data[offset + y.offset + x.offset] = (pixelValue(frame, row+x.index) - low) * 255 / width;
    }
  }
}

const colors = { ivory: [255,213,159], ice: [111,212,255], gray: [235,239,243], copper: [255,126,82] };

// Orthographic front-to-back compositing. Intersect each ray with the six
// clipping planes in millimetres before converting to voxel coordinates.
export function renderer({ data, size, extent }, view, side) {
  const { yaw, pitch, zoom, threshold, opacity, color, crop } = view;
  const [nx,ny,nz] = size;
  const scale = size.map((v,i) => v / extent[i]);
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  const right = [c,s,0], down = [-s*b,c*b,a], direction = [-s*a,c*a,-b];
  const unit = Math.hypot(...extent) / (side * zoom);
  const step = Math.max(Math.hypot(...extent)/2048, unit * 0.65, 0.75 / Math.max(...scale));
  const min = extent.map((v,i) => v * (crop[2*i]/100 - 0.5));
  const max = extent.map((v,i) => v * (crop[2*i+1]/100 - 0.5));
  const [dx,dy,dz] = direction.map((v,i) => v*step*scale[i]);
  const [r,g,blue] = colors[color];
  const rgba = new Uint8ClampedArray(side*side*4);
  const alpha = Float32Array.from({ length: 256 }, (_,v) =>
    1 - Math.exp(-Math.max(0,v-threshold) * opacity * step / 9000));
  const origin = [0,0,0];
  function row(j) {
    for (let i=0; i<side; i++) {
      let start = -Infinity, end = Infinity;
      for (let k=0; k<3; k++) {
        const p = origin[k] = ((i+0.5-side/2)*right[k] + (j+0.5-side/2)*down[k])*unit;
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
      let light = 0, remain = 1;
      for (let h=0; h<count && remain>0.008 && start+h*step<end; h++, x+=dx,y+=dy,z+=dz) {
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        if (ix<0 || iy<0 || iz<0 || ix>=nx || iy>=ny || iz>=nz) continue;
        const p = ix+nx*(iy+ny*iz), value = data[p];
        if (value <= threshold) continue;
        const gx = ((ix ? data[p-1] : value)-(ix+1<nx ? data[p+1] : value))*scale[0];
        const gy = ((iy ? data[p-nx] : value)-(iy+1<ny ? data[p+nx] : value))*scale[1];
        const gz = ((iz ? data[p-nx*ny] : value)-(iz+1<nz ? data[p+nx*ny] : value))*scale[2];
        const diffuse = Math.max(0,-(gx*direction[0]+gy*direction[1]+gz*direction[2]) /
          Math.sqrt(1+gx*gx+gy*gy+gz*gz));
        const weight = remain*alpha[value];
        light += weight * (0.32+0.85*diffuse) * (0.55+value/450);
        remain -= weight;
      }
      const p = 4*(j*side+i);
      if (remain < 1) light /= 1-remain;
      rgba[p] = r*light;
      rgba[p+1] = g*light;
      rgba[p+2] = blue*light;
      rgba[p+3] = 255*(1-remain);
    }
  }
  return { rgba, row };
}
