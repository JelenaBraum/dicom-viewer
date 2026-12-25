import { pixelValue } from './dicom.js';

export const presets = {
  bone: [400, 1800], lung: [-600, 1500], brain: [40, 80], soft: [40, 400], vessel: [200, 700],
};

export function supportsCT(image) {
  return image.modality === 'CT' && image.photometric !== 'RGB' &&
    (image.rescaleType === 'HU' || (!image.rescaleType && ['axial', 'mpr'].includes(image.kind)));
}

// Sample at most 65536 positions, including both ends of a large image.
export function distribution(image) {
  const count = image.rows * image.columns;
  const n = Math.min(count, 65536);
  const values = new Float64Array(n);
  const rgb = image.photometric === 'RGB';
  for (let k = 0; k < n; k++) {
    const i = Math.floor(k * (count - 1) / Math.max(1, n - 1));
    if (!rgb) values[k] = pixelValue(image, i);
    else {
      const start = image.pixelOffset + (image.planar ? i : 3 * i);
      const step = image.planar ? count : 1;
      values[k] = 0.299 * image.bytes[start] + 0.587 * image.bytes[start + step] + 0.114 * image.bytes[start + 2 * step];
    }
  }
  values.sort();
  const min = values[0], max = values[n - 1];
  const bins = new Uint32Array(192);
  for (const value of values) bins[Math.floor(191 * (value - min) / (max - min || 1))]++;
  const trim = Math.floor(n * 0.01);
  let low = values[trim], high = values[n - 1 - trim];
  if (low === high) { low = min; high = max; }
  return { bins, min, max, center: (low + high + 1) / 2, width: Math.max(1, high - low + 1) };
}

export function setupTones(redraw) {
  const get = id => document.getElementById(id);
  const preset = get('preset');
  const histogram = get('histogram');
  const center = get('center'), width = get('width');
  const brightness = get('center-range'), contrast = get('width-range');
  let image, stats, inverted = false, pending = false;
  function refresh() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; redraw(); });
  }
  function sync() {
    const c = center.valueAsNumber, w = width.valueAsNumber;
    if (!stats || !Number.isFinite(c) || !(w >= 1)) return;
    const span = Math.max(1, stats.max - stats.min, image.windowWidth);
    brightness.min = Math.min(stats.min - span / 4, c);
    brightness.max = Math.max(stats.max + span / 4, c);
    contrast.max = Math.max(span * 2, w, 2);
    brightness.value = c;
    contrast.value = w;
    // Window center and width generally decrease as brightness and contrast increase.
    brightness.dir = (image.photometric === 'MONOCHROME1') !== inverted ? 'ltr' : 'rtl';
    contrast.dir = 'rtl';
  }
  function set(c, w) {
    center.value = c;
    width.value = Math.max(1, w);
    sync();
  }
  function apply() {
    if (!image) return;
    const mode = preset.value;
    if (mode === 'original') set(image.windowCenter, image.windowWidth);
    else if (mode === 'auto') set(stats.center, stats.width);
    else if (presets[mode] && supportsCT(image)) set(...presets[mode]);
    else sync();
  }
  function show(next) {
    if (image === next) return;
    image = next;
    stats = image.stats ?? distribution(image);
    const ct = supportsCT(image);
    get('ct-presets').disabled = !ct;
    get('ct-presets').hidden = !ct;
    if (!ct && presets[preset.value]) preset.value = 'original';
    apply();
    const ctx = histogram.getContext('2d');
    ctx.clearRect(0, 0, 192, 44);
    ctx.fillStyle = '#59daca';
    const peak = Math.log1p(Math.max(...stats.bins));
    stats.bins.forEach((v, i) => ctx.fillRect(i, 44, 1, -42 * Math.log1p(v) / peak));
    histogram.title = `Histogram · ${Math.round(stats.min)} až ${Math.round(stats.max)}`;
  }
  function reset() {
    preset.value = 'original';
    inverted = false;
    get('invert').setAttribute('aria-pressed', 'false');
    apply();
  }
  function clear() {
    image = stats = null;
    histogram.getContext('2d').clearRect(0, 0, 192, 44);
    histogram.title = '';
    reset();
  }
  get('reset-tone').onclick = () => { reset(); refresh(); };
  get('invert').onclick = () => {
    inverted = !inverted;
    get('invert').setAttribute('aria-pressed', String(inverted));
    sync();
    refresh();
  };
  preset.onchange = () => { apply(); refresh(); };
  for (const [field, slider] of [[center, brightness], [width, contrast]]) {
    slider.oninput = () => {
      preset.value = 'manual';
      field.value = Math.round(slider.valueAsNumber * 100) / 100;
      refresh();
    };
    field.oninput = () => {
      if (!field.value || !field.validity.valid) return;
      preset.value = 'manual';
      sync();
      refresh();
    };
    field.onchange = () => {
      if (!field.value || !field.validity.valid) field.value = slider.value;
      sync();
      refresh();
    };
  }
  function startDrag() {
    const c = Number(center.value), w = Number(width.value);
    const step = Math.max(1, w) / 240;
    return (dx, dy) => {
      preset.value = 'manual';
      set(Math.round((c + dy * step) * 100) / 100, Math.round((w + dx * step) * 100) / 100);
      refresh();
    };
  }
  return { clear, show, startDrag, settings: () => ({ center: center.valueAsNumber, width: width.valueAsNumber, invert: inverted }) };
}
