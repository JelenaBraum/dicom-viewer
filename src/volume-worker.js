import { estimate } from './guide3.js';
import { segment, mesh, project, surfaceCosts, triangleLimit } from './surface.js';
import { renderer } from './volume.js';
import { binaryStl, binaryGlb } from './model-export.js';

let guideKey, guide, costs, volume, model, key, pick, overviewKey, version = 0;
function overview(view, requested) {
  if (!requested) return;
  const full={...view,zoom:1,panX:0,panY:0,aspect:1,point:null};
  const signature=JSON.stringify(full);
  if (signature===overviewKey) return;
  let rgba;
  if (view.surface) ({rgba}=project(model,volume,full,128));
  else {
    const result=renderer(volume,full,128);
    for (let y=0;y<result.height;y++) result.row(y);
    rgba=result.rgba;
  }
  overviewKey=signature;
  return rgba;
}
self.onmessage = ({ data: { next, view, side, id, capture, exportModel, overview: wantOverview } }) => {
  if (exportModel) {
    try {
      const blob=(exportModel==='stl'?binaryStl:binaryGlb)(model);
      self.postMessage({id,exportModel,blob});
    } catch { self.postMessage({id,exportError:true}); }
    return;
  }
  if (capture) {
    try {
      const mask=segment(volume,view,true);
      if (!mask.includes(255)) throw new Error();
      self.postMessage({id,mask},[mask.buffer]);
    } catch { self.postMessage({id,maskError:true}); }
    return;
  }
  if (next) {
    volume = next;
    guideKey = null;
    overviewKey = null;
    model = pick = null;
  }
  const current = ++version;
  const settings = JSON.stringify([view.crop,view.surface,view.surface && view.upper,view.surface && view.smooth]);
  if (!view.fromMask && guideKey !== settings) {
    guide=estimate(volume,view);
    if (view.surface) {
      costs=surfaceCosts(volume,view);
      for (let t=0;t<guide.length;t++) {
        if (!costs[t]) guide[t]=0;
        else if (!guide[t]) guide[t]=1;
      }
    }
    guideKey = settings;
  }
  if (!view.fromMask) self.postMessage({ id, guide, triangleLimit, costs: view.surface ? costs : null });
  if (view.surface) {
    try {
      if (view.point && pick) {
        const seed = pick(...view.point);
        if (seed != null) view.seed = seed;
      }
      const signature = JSON.stringify([view.fromMask,view.threshold,view.upper,view.smooth,view.crop,view.clean,view.seed]);
      if (!model || key !== signature) {
        model = pick = null;
        const source=view.fromMask ? {data:volume.mask,size:volume.size,extent:volume.extent} : volume;
        model = mesh(source, view);
        key = signature;
      }
      const result = project(model, volume, view, side);
      pick = result.pick;
      const rgba = result.rgba;
      const map=overview(view,wantOverview);
      self.postMessage({ rgba, width:result.width, height:result.height, overview:map,
        side, id, seed: view.seed, triangles: model.count/3 }, [rgba.buffer,...(map?[map.buffer]:[])]);
    } catch (error) {
      self.postMessage({ id, error: error.code === 'COMPLEX' ? 'complex' : 'surface' });
    }
    return;
  }
  model = pick = null;
  let row, rgba, width, height;
  try { ({ row, rgba, width, height } = renderer(volume, view, side)); }
  catch { self.postMessage({ id, error: 'volume' }); return; }
  let y = 0;
  function paint() {
    if (version !== current) return;
    const stop = performance.now() + 16;
    try {
      while (y < height && performance.now() < stop) row(y++);
    } catch { self.postMessage({ id, error: 'volume' }); return; }
    if (y < height) setTimeout(paint, 0);
    else {
      const map=overview(view,wantOverview);
      for (let i=3;i<rgba.length;i+=4) {
        if (rgba[i]) return self.postMessage({ rgba, width, height, overview:map, side, id },
          [rgba.buffer,...(map?[map.buffer]:[])]);
      }
      // An off-screen camera is valid: keep its blank view and overview navigable.
      self.postMessage({ rgba, width, height, overview:map, id, side, empty:true },
        [rgba.buffer,...(map?[map.buffer]:[])]);
    }
  }
  paint();
};
