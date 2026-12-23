import { renderer } from './volume.js';

let volume, version = 0;
self.onmessage = ({ data: { next, view, side, id } }) => {
  if (next) volume = next;
  const current = ++version;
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
