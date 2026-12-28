import { estimate } from './guide3.js';
import { segment, mesh, project, surfaceCosts, triangleLimit } from './surface.js';
import { renderer } from './volume.js';
import { binaryStl, binaryGlb } from './model-export.js';

let guideKey, guide, costs, volume, model, key, pick, version = 0;
self.onmessage = ({ data: { next, view, side, id, capture, exportModel } }) => {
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
      self.postMessage({ rgba, side, id, seed: view.seed, triangles: model.count/3 }, [rgba.buffer]);
    } catch (error) {
      self.postMessage({ id, error: error.code === 'COMPLEX' ? 'complex' : 'surface' });
    }
    return;
  }
  model = pick = null;
  let row, rgba;
  try { ({ row, rgba } = renderer(volume, view, side)); }
  catch { self.postMessage({ id, error: 'volume' }); return; }
  let y = 0;
  function paint() {
    if (version !== current) return;
    const stop = performance.now() + 16;
    try {
      while (y < side && performance.now() < stop) row(y++);
    } catch { self.postMessage({ id, error: 'volume' }); return; }
    if (y < side) setTimeout(paint, 0);
    else {
      for (let i=3;i<rgba.length;i+=4) {
        if (rgba[i]) return self.postMessage({ rgba, side, id }, [rgba.buffer]);
      }
      self.postMessage({ id, side, error: 'empty' });
    }
  }
  paint();
};
