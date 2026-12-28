import { pixelAt } from './mask.js';

export function setupViewport(canvas, zoom, fitButton, startToneDrag) {
  const box = canvas.parentElement;
  const get = id => document.getElementById(id);
  const lens = get('lens');
  const pointers = new Map();
  let x = 0, y = 0, angle = 0, sx = 1, sy = 1, drag, pinch, magnify = false;
  let width = 0, height = 0, hover;
  const clamp = value => Math.max(-0.5, Math.min(0.5, value));

  function drawLens() {
    if (!magnify || !hover || !canvas.width || canvas.hidden) {
      lens.hidden = true;
      return;
    }
    const bounds = box.getBoundingClientRect();
    const mx = hover.clientX - bounds.left, my = hover.clientY - bounds.top;
    const dx = mx - bounds.width / 2 - x * width, dy = my - bounds.height / 2 - y * height;
    lens.hidden = Math.abs(dx) > width / 2 || Math.abs(dy) > height / 2;
    if (lens.hidden) return;
    lens.style.left = mx - 84 + 'px';
    lens.style.top = my - 84 + 'px';
    const ctx = lens.getContext('2d');
    ctx.fillStyle = '#080c11';
    ctx.fillRect(0, 0, 168, 168);
    ctx.save();
    ctx.translate(84 - dx * 2, 84 - dy * 2);
    ctx.scale(sx * 2, sy * 2);
    ctx.rotate(angle * Math.PI / 180);
    const w = angle % 180 ? height : width, h = angle % 180 ? width : height;
    ctx.drawImage(canvas, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  function position() {
    canvas.style.transform = `translate(-50%, -50%) translate(${x * width}px, ${y * height}px) scale(${sx}, ${sy}) rotate(${angle}deg)`;
    get('mask-layer').style.cssText = canvas.style.cssText;
    drawLens();
  }
  function layout() {
    if (!canvas.width || !canvas.height || !box.clientWidth || !box.clientHeight) return;
    const rotated = angle % 180 !== 0;
    const w = rotated ? canvas.height : canvas.width, h = rotated ? canvas.width : canvas.height;
    const scale = Math.min(box.clientWidth / w, box.clientHeight / h) * Number(zoom.value) / 100;
    width = w * scale;
    height = h * scale;
    canvas.style.width = canvas.width * scale + 'px';
    canvas.style.height = canvas.height * scale + 'px';
    position();
  }
  function orientation() {
    const labels = [angle && angle + '°', sx < 0 && 'Zrcadleno ↔', sy < 0 && 'Zrcadleno ↕'].filter(Boolean);
    get('orientation').hidden = !labels.length;
    get('orientation').textContent = labels.join(' · ');
    get('mirror').setAttribute('aria-pressed', String(sx < 0));
    get('flip').setAttribute('aria-pressed', String(sy < 0));
    layout();
  }
  function reset() {
    pointers.clear();
    drag = pinch = hover = null;
    box.classList.remove('dragging');
    x = y = angle = 0;
    sx = sy = 1;
    zoom.value = 100;
    orientation();
  }
  get('rotate').onclick = () => {
    angle = (angle + sx * sy * 90 + 360) % 360;
    [x, y] = [-y, x];
    orientation();
  };
  get('mirror').onclick = () => { sx *= -1; x *= -1; orientation(); };
  get('flip').onclick = () => { sy *= -1; y *= -1; orientation(); };
  get('lens-toggle').onclick = () => {
    magnify = !magnify;
    get('lens-toggle').setAttribute('aria-pressed', String(magnify));
    drawLens();
  };
  function clear() {
    magnify = false;
    get('lens-toggle').setAttribute('aria-pressed', 'false');
    lens.hidden = true;
    lens.getContext('2d').clearRect(0, 0, 168, 168);
    reset();
  }

  function relative(point) {
    const rect = box.getBoundingClientRect();
    return [point.clientX - rect.left - rect.width / 2, point.clientY - rect.top - rect.height / 2];
  }
  function zoomAt(value, anchor, point = anchor) {
    const u = anchor[0] / width - x, v = anchor[1] / height - y;
    zoom.value = value;
    layout();
    x = clamp(point[0] / width - u);
    y = clamp(point[1] / height - v);
    position();
  }
  box.addEventListener('wheel', event => {
    if (!event.ctrlKey || !event.deltaY || canvas.hidden || !canvas.width) return;
    event.preventDefault();
    zoomAt(Number(zoom.value) + (event.deltaY < 0 ? 10 : -10), relative(event));
  }, { passive: false });
  box.addEventListener('contextmenu', event => { if (!canvas.hidden) event.preventDefault(); });
  function pair() {
    const [a, b] = Array.from(pointers.values(), relative);
    return { point: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], distance: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])) };
  }
  function begin(event) {
    drag = { left: event.clientX, top: event.clientY, x, y, adjust: event.button === 2 ? startToneDrag() : null };
  }
  box.addEventListener('pointerdown', event => {
    if (![0, 2].includes(event.button) || canvas.hidden || !canvas.width || !width || pointers.size >= 2) return;
    box.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
    if (pointers.size === 2) pinch = { ...pair(), zoom: Number(zoom.value) };
    else begin(event);
    box.classList.add('dragging');
  });
  box.addEventListener('pointermove', event => {
    hover = event;
    if (!pointers.has(event.pointerId)) return drawLens();
    pointers.set(event.pointerId, event);
    if (pinch) {
      const current = pair();
      zoomAt(pinch.zoom * current.distance / pinch.distance, pinch.point, current.point);
      pinch.point = current.point;
      return;
    }
    const dx = event.clientX - drag.left, dy = event.clientY - drag.top;
    if (drag.adjust) return drag.adjust(dx, dy);
    x = clamp(drag.x + dx / width);
    y = clamp(drag.y + dy / height);
    position();
  });
  box.onpointerleave = () => { hover = null; lens.hidden = true; };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    box.addEventListener(type, event => {
      if (!pointers.delete(event.pointerId)) return;
      pinch = null;
      if (pointers.size) begin(pointers.values().next().value);
      else box.classList.remove('dragging');
    });
  }
  zoom.oninput = layout;
  fitButton.onclick = reset;
  new ResizeObserver(layout).observe(box);
  function pan(dx, dy) {
    if (!width || !height || canvas.hidden) return;
    x = clamp(x + dx * 24 / width);
    y = clamp(y + dy * 24 / height);
    position();
  }
  function pixel(e) {
    const rect=canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const rotated=angle%180!==0;
    const pos=pixelAt(e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2,
      angle,sx,sy,rotated?rect.height:rect.width,rotated?rect.width:rect.height,canvas.width,canvas.height);
    if (pos[0]>=0 && pos[0]<canvas.width && pos[1]>=0 && pos[1]<canvas.height) return pos;
  }
  function snapshot() {
    if (!canvas.width || !canvas.height || canvas.hidden) throw new Error('Není zobrazen snímek.');
    const rotated=angle%180!==0;
    const output=document.createElement('canvas');
    output.width=rotated?canvas.height:canvas.width;
    output.height=rotated?canvas.width:canvas.height;
    const context=output.getContext('2d');
    context.translate(output.width/2,output.height/2);
    context.scale(sx,sy);
    context.rotate(angle*Math.PI/180);
    context.drawImage(canvas,-canvas.width/2,-canvas.height/2);
    const mask=get('mask-layer');
    if (!mask.hidden && mask.width===canvas.width && mask.height===canvas.height)
      context.drawImage(mask,-mask.width/2,-mask.height/2);
    return output;
  }
  return { clear, layout, pan, pixel, snapshot };
}
