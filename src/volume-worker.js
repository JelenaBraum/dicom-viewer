import { mesh, project } from './surface.js';
import { renderer } from './volume.js';

let volume, model, key, pick, version = 0;
self.onmessage = ({ data: { next, view, side, id } }) => {
  if (next) {
    volume = next;
    model = pick = null;
  }
  const current = ++version;
  if (view.surface) {
    try {
      if (view.point && pick) {
        const seed = pick(...view.point);
        if (seed != null) view.seed = seed;
      }
      const signature = JSON.stringify([view.threshold,view.upper,view.smooth,view.crop,view.clean,view.seed]);
      if (!model || key !== signature) {
        model = pick = null;
        model = mesh(volume, view);
        key = signature;
      }
      const result = project(model, volume, view, side);
      pick = result.pick;
      const rgba = result.rgba;
      self.postMessage({ rgba, side, id, seed: view.seed, triangles: model.count/3 }, [rgba.buffer]);
    } catch {
      self.postMessage({ id, error: true });
    }
    return;
  }
  model = pick = null;
  const { row, rgba } = renderer(volume, view, side);
  let y = 0;
  function paint() {
    if (version !== current) return;
    const stop = performance.now() + 16;
    while (y < side && performance.now() < stop) row(y++);
    if (y < side) setTimeout(paint, 0);
    else self.postMessage({ rgba, side, id }, [rgba.buffer]);
  }
  paint();
};
