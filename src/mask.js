import { pack, unpack } from './layers.js';

// The volume is in patient-axis order. Map each source pixel through the
// signed axis permutation, never through an instance number or screen size.
export function createMask(grid, data) {
  const size = grid.axes.map(a => a.length);
  const [nx, ny, nz] = size;
  if (data.length !== nx*ny*nz) throw new Error('Invalid mask dimensions');
  let base = 0;
  const step = [];
  grid.axes.forEach(({source, length, step: sign}, i) => {
    const stride = [1,nx,nx*ny][i];
    step[source] = Math.sign(sign)*stride;
    if (sign < 0) base += (length-1)*stride;
  });
  const { columns:w, rows:h } = grid.sorted[0].image;
  const slices = new Map(grid.sorted.map((item,z) => [item,base+z*step[2]]));
  const undo = [], redo = [];
  const limit = Math.max(1, Math.min(40, Math.floor(16*1024**2/(w*h))));
  function slice(item, replace) {
    const out = new Uint8Array(w*h);
    for (let y=0,k=0; y<h; y++) {
      let i = slices.get(item)+y*step[1];
      for (let x=0; x<w; x++, k++, i+=step[0]) {
        out[k] = data[i];
        if (replace) data[i] = replace[k];
      }
    }
    return out;
  }
  function swap(from, to) {
    const last = from.pop();
    if (!last) return;
    if (last.volume) {
      to.push({item:last.item,volume:pack(data)});
      data=unpack(last.volume,data.length);
    } else to.push({item:last.item, pixels:slice(last.item,last.pixels)});
    return last.item;
  }
  return {
    w,h,slices,undo,redo,grid,size,
    get data() { return data; },
    index(item,x,y) { return slices.get(item)+x*step[0]+y*step[1]; },
    applySlice(item,pixels) {
      undo.push({item,pixels:slice(item,pixels)});
      if (undo.length>limit) undo.shift();
      redo.length=0;
    },
    applySplit(item,result) {
      const previous=undo.findIndex(entry=>entry.volume);
      if (previous>=0) undo.splice(0,previous+1);
      undo.push({item,volume:pack(data)});
      redo.length=0;
      data=result;
    },
    matches: other => other.sorted.length === slices.size && other.sorted.every(item => slices.has(item)),
    sample(dims) {
      if (size.every((n,i) => n===dims[i])) return data.slice();
      const [xs,ys,zs] = dims.map((n,i) => Array.from({length:n}, (_,j) => {
        const reversed = grid.axes[i].step < 0;
        const k = Math.floor(((reversed ? n-1-j : j)+0.5)*size[i]/n);
        return reversed ? size[i]-1-k : k;
      }));
      const result = new Uint8Array(xs.length*ys.length*zs.length);
      let k=0;
      for (const z of zs) for (const y of ys) for (const x of xs) result[k++] = data[x+nx*(y+ny*z)];
      return result;
    },
    slice, back:()=>swap(undo,redo), forward:()=>swap(redo,undo),
    stroke(item, radius, value, active=255) {
      if (!slices.has(item)) return;
      const before = slice(item);
      let last, changed = false;
      return ([x,y]) => {
        const [u,v] = last ?? [x,y];
        const steps = Math.max(1,Math.ceil(Math.hypot(x-u,y-v)));
        for (let t=1;t<=steps;t++) {
          const cx=Math.round(u+(x-u)*t/steps), cy=Math.round(v+(y-v)*t/steps);
          for (let j=Math.max(0,cy-radius); j<=Math.min(h-1,cy+radius); j++) {
            for (let i=Math.max(0,cx-radius); i<=Math.min(w-1,cx+radius); i++) {
              if ((i-cx)**2+(j-cy)**2>radius**2) continue;
              const p=slices.get(item)+j*step[1]+i*step[0];
              if (data[p]===value || (data[p] && data[p]!==active)) continue;
              if (!changed) {
                undo.push({item,pixels:before});
                if (undo.length>limit) undo.shift();
                redo.length=0;
                changed=true;
              }
              data[p]=value;
            }
          }
        }
        last=[x,y];
      };
    },
  };
}

export function pixelAt(dx,dy,angle,sx,sy,width,height,w,h) {
  const a=angle*Math.PI/180, c=Math.round(Math.cos(a)), s=Math.round(Math.sin(a));
  return [Math.floor((0.5+(dx*sx*c+dy*sy*s)/width)*w),
    Math.floor((0.5+(dy*sy*c-dx*sx*s)/height)*h)];
}
