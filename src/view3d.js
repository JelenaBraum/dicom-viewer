import { geometry } from './geometry.js';
import { decodeFrame } from './decoder.js';
import { supportsCT } from './tones.js';
import { layout, insert } from './volume.js';

const get = id => document.getElementById(id);
const dialog = get('volume'), canvas = get('projection'), info = get('volume-info');
const sliders = ['threshold','opacity','zoom3','x0','x1','y0','y1','z0','z1'];
const defaults = [125,55,120,0,100,0,100,0,100];
let session;

function release() {
  session?.abort();
  session = null;
  canvas.width = 0;
  canvas.hidden = true;
  get('volume-controls').disabled = true;
}
dialog.onclose = release;
get('close-volume').onclick = () => dialog.close();

export async function openVolume(items, settings, profile) {
  release();
  dialog.showModal();
  const controller = session = new AbortController();
  const { signal } = controller;
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal });
  const image = items[0].image;
  const ct = supportsCT(image);
  const [limit, resolution] = { low: [144,320], balanced: [256,512], high: [384,720] }[profile];
  let grid;
  try {
    grid = geometry(items, 1024);
  } catch (error) {
    info.textContent = error.message;
    return;
  }
  function failed() {
    if (signal.aborted) return;
    release();
    info.textContent = '3D nelze sestavit. Zkuste úsporný profil nebo pokračujte ve 2D.';
  }
  try {
    const worker = new Worker(new URL('./volume-worker.js', import.meta.url), { type: 'module' });
    let timer, id = 0, yaw, pitch, ready = false, complete = false, dragging = false;
    signal.onabort = () => { clearTimeout(timer); worker.terminate(); };
    worker.onerror = failed;
    const values = () => sliders.map(key => get(key).valueAsNumber);
    const palette = get('palette');
    function restore(state) {
      yaw = state?.yaw ?? 0.35;
      pitch = state?.pitch ?? -0.15;
      palette.value = state?.color ?? (ct ? 'ivory' : 'ice');
      sliders.forEach((key,i) => { get(key).value = state?.values[i] ?? (i === 0 && !ct ? 55 : defaults[i]); });
      refresh();
    }
    function send(side, next) {
      const [threshold, opacity, zoom, ...crop] = values();
      const view = { yaw, pitch, threshold, opacity, zoom: zoom/100, crop, color: palette.value };
      worker.postMessage({ next, view, side, id: ++id }, next ? [next.data.buffer] : []);
    }
    // Finish one fast preview during continuous dragging. Only the newest
    // pending camera position matters. A new volume replaces any old work.
    let previewBusy = false, pending = false;
    function refresh(next) {
      clearTimeout(timer);
      for (const key of sliders) get(key).nextElementSibling.value = get(key).value;
      if (!ready) return;
      if (previewBusy && !next) {
        pending = true;
        return;
      }
      previewBusy = true;
      pending = false;
      send(144, next);
    }
    worker.onmessage = ({ data }) => {
      if (signal.aborted || data.id !== id) return;
      canvas.width = canvas.height = data.side;
      canvas.getContext('2d').putImageData(new ImageData(data.rgba, data.side), 0, 0);
      canvas.hidden = false;
      previewBusy = false;
      if (pending) return refresh();
      if (!complete) return;
      if (data.side === resolution) {
        info.textContent = '3D · ' + resolution + ' px · Tažením otáčíte, kolečkem přibližujete.';
      } else if (!dragging) {
        info.textContent = 'Zpřesňuji náhled…';
        timer = setTimeout(() => send(resolution), 160);
      }
    };
    restore();
    on(get('volume-controls'), 'input', event => {
      const i = sliders.indexOf(event.target.id);
      if (event.target === get('slot')) return;
      if (i >= 3) {
        const pair = get(sliders[i%2 ? i+1 : i-1]);
        const limit = pair.valueAsNumber + (i%2 ? -1 : 1);
        event.target.value = (i%2 ? Math.min : Math.max)(limit, event.target.valueAsNumber);
      }
      refresh();
    });
    on(canvas, 'keydown', e => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft') yaw -= 0.1;
      if (e.key === 'ArrowRight') yaw += 0.1;
      if (e.key === 'ArrowUp') pitch = Math.max(-Math.PI/2, pitch-0.1);
      if (e.key === 'ArrowDown') pitch = Math.min(Math.PI/2, pitch+0.1);
      refresh();
    });
    let last;
    on(canvas, 'pointerdown', e => {
      canvas.setPointerCapture(e.pointerId);
      last = e;
      dragging = true;
    });
    on(canvas, 'pointermove', e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      yaw += (e.clientX-last.clientX)*0.012;
      pitch = Math.max(-Math.PI/2, Math.min(Math.PI/2, pitch+(e.clientY-last.clientY)*0.012));
      last = e;
      refresh();
    });
    on(canvas, 'lostpointercapture', () => { dragging = false; refresh(); });
    on(canvas, 'wheel', e => {
      if (e.ctrlKey) return;
      e.preventDefault();
      get('zoom3').value = get('zoom3').valueAsNumber - Math.sign(e.deltaY)*10;
      refresh();
    });
    on(get('reset3'), 'click', () => restore());
    const slot = () => 'dicom-view-' + get('slot').value;
    const note = get('view-note');
    note.textContent = '';
    on(get('slot'), 'change', () => { note.textContent = ''; });
    on(get('delete3'), 'click', () => {
      try {
        localStorage.removeItem(slot());
        note.textContent = 'Pohled smazán.';
      } catch { note.textContent = 'Úložiště není dostupné.'; }
    });
    on(get('save3'), 'click', () => {
      try {
        localStorage.setItem(slot(), JSON.stringify({ yaw, pitch, color: palette.value, values: values() }));
        note.textContent = 'Pohled uložen v prohlížeči.';
      } catch { note.textContent = 'Uložení není dostupné.'; }
    });
    on(get('load3'), 'click', () => {
      try {
        const state = JSON.parse(localStorage.getItem(slot()));
        if (!Number.isFinite(state?.yaw) || !Number.isFinite(state.pitch) ||
            !['ice','ivory','gray','copper'].includes(state.color) ||
            !Array.isArray(state.values) || state.values.length !== sliders.length ||
            !state.values.every(Number.isFinite)) throw new Error();
        restore(state);
        note.textContent = 'Pohled načten.';
      } catch { note.textContent = 'Pohled není k dispozici.'; }
    });
    const low = ct ? -1000 : settings.center-settings.width/2;
    const width = ct ? 2500 : settings.width;
    for (const cap of [56,limit]) {
      const { size, map, extent } = layout(grid.axes, cap);
      const data = new Uint8ClampedArray(size[0]*size[1]*size[2]);
      let count = 0;
      for (const { index, offset } of map[2]) {
        info.textContent = (ready ? 'Zpřesňuji objem' : 'Načítám náhled') + ' · ' + (++count) + ' / ' + map[2].length;
        const frame = await decodeFrame({ item: grid.sorted[index], frame: 0 });
        if (signal.aborted) return;
        insert(data, map, frame, offset, low, width);
      }
      ready = true;
      complete = cap === limit;
      get('volume-controls').disabled = false;
      refresh({ data, size, extent });
    }
  } catch { failed(); }
}
