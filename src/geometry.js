// Patient coordinates are LPS. The first direction cosine follows increasing columns.
export function spatialTags(ds) {
  const values = tag => ds.string(tag)?.split('\\').map(v => v.trim() ? Number(v) : NaN);
  const text = tag => ds.string(tag)?.trim() || '';
  return {
    position: values('x00200032'), orientation: values('x00200037'), spacing: values('x00280030'),
    reference: text('x00200052'), interval: values('x00180088')?.[0],
    phase: [text('x00200100'), text('x00180086'), text('x00180081'), text('x00181060'),
      text('x00180024'), text('x00180020'), text('x00180021'), ds.double('x00189087'),
      text('x00080008'), text('x00200012')],
    source: !!text('x0020000e') && !!text('x0020000d') && text('x00102210') !== 'QUADRUPED',
  };
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const vector = (a, n) => a?.length === n && a.every(Number.isFinite);
const close = (a, b) => Math.abs(a - b) < 0.0001;
const fail = message => { throw new Error(message); };

export function geometry(items, budget = 128) {
  if (items.length < 3) fail('Vyberte alespoň tři samostatné řezy jedné série CT, MR nebo NIfTI.');
  const m = items[0].image, g = m.spatial;
  const ids = new Set();
  for (const {image} of items) {
    if (image.id && ids.has(image.id)) fail('Opakovaný identifikátor snímku. Zkontrolujte duplicity.');
    if (image.id) ids.add(image.id);
  }
  if (!['CT', 'MR', 'NIfTI'].includes(m.modality) || !m.photometric?.startsWith('MONOCHROME') ||
      m.kind === 'sbi' || /LOCALIZER|SCOUT/.test(g?.phase[8])) fail('MPR vyžaduje černobílou sérii CT, MR nebo NIfTI bez zaměřovacích snímků.');
  const signature = a => JSON.stringify([a.studyId, a.seriesId, a.modality, a.spatial.reference,
    a.spatial.phase, a.rows, a.columns, a.photometric, a.bitsAllocated, a.bitsStored, a.signed,
    a.bigEndian, a.slope, a.intercept, a.rescaleType]);
  for (const { image } of items) {
    const s = image.spatial;
    if (image.frames !== 1) fail('Vícesnímkové objekty zatím nelze rekonstruovat.');
    if (!s?.source || !s.reference || !vector(s.position, 3) || !vector(s.orientation, 6) ||
        !vector(s.spacing, 2) || s.spacing.some(v => v <= 0) || !s.spacing.every((v,i)=>Number.isFinite(v*[image.rows,image.columns][i])))
      fail('Chybí údaje o poloze, orientaci, rozteči nebo souřadném systému.');
    if (signature(image) !== signature(m) || !s.orientation.every((v, i) => close(v, g.orientation[i])) ||
        !s.spacing.every((v, i) => close(v, g.spacing[i]))) fail('Řezy mají rozdílnou geometrii, fázi nebo škálu intenzit.');
  }
  const u = g.orientation.slice(0, 3), v = g.orientation.slice(3);
  if (!close(dot(u,u), 1) || !close(dot(v,v), 1) || !close(dot(u,v), 0)) fail('Neplatné směry os.');
  const n = u.map((_, i) => u[(i+1)%3]*v[(i+2)%3] - u[(i+2)%3]*v[(i+1)%3]);
  const distance = item => dot(item.image.spatial.position, n);
  const sorted = items.slice().sort((a,b) => distance(a) - distance(b));
  const origin = sorted[0].image.spatial.position;
  const dz = (distance(sorted.at(-1)) - distance(sorted[0])) / (items.length - 1);
  const tolerance = Math.max(0.001, dz * 0.01);
  if (sorted.some((item,i) => i && distance(item) - distance(sorted[i-1]) < 0.001))
    fail('Více řezů má stejnou polohu. Zkontrolujte duplicity a fáze.');
  sorted.forEach(({ image: { spatial: s } }, i) => {
    if (!Number.isFinite(dz) || (s.interval != null && !(Math.abs(Math.abs(s.interval) - dz) <= tolerance)) ||
        Math.abs(dot(s.position, n) - dot(origin, n) - i * dz) > tolerance)
      fail('Nepravidelná rozteč nebo mezera v sérii. Zkontrolujte chybějící řezy.');
    const delta = s.position.map((x,j) => x - origin[j]);
    if (Math.hypot(dot(delta,u), dot(delta,v)) > 0.05) fail('Posunuté nebo nakloněné řezy zatím nelze spojit.');
  });
  const dimensions = [m.columns, m.rows, items.length];
  const bytes = m.rows * m.columns * items.length * m.bitsAllocated / 8;
  if (![8,16].includes(m.bitsAllocated) || !dimensions.every(n=>Number.isSafeInteger(n) && n>0) ||
      !Number.isFinite(dz*items.length) || bytes > budget * 1024 ** 2 || dimensions.some(d => d > 8192) ||
      bytes / Math.min(...dimensions) > 8 * 1024 ** 2)
    fail('Objem překračuje paměťový nebo rozměrový limit. Zvolte menší sérii nebo vyšší profil výkonu.');
  const directions = [u,v,n], pitch = [g.spacing[1], g.spacing[0], dz];
  const strides = [1, m.columns, m.columns*m.rows];
  // Screen coordinates increase leftward in the patient, posteriorly and inferiorly.
  let base = 0;
  const axes = [0,1,2].map(axis => {
    const i = directions.findIndex(d => Math.abs(d[axis]) > Math.SQRT1_2);
    if (i < 0) fail('Orientace je příliš šikmá pro jednoznačné přiřazení rovin.');
    const sign = Math.sign(directions[i][axis]) * (axis === 2 ? -1 : 1);
    if (sign < 0) base += (dimensions[i]-1)*strides[i];
    return { length: dimensions[i], mm: pitch[i], step: sign*strides[i], source: i };
  });
  if (new Set(axes.map(a => a.source)).size !== 3) fail('Nejednoznačná orientace os.');
  return { axes, sorted, base, bytes, origin, directions, oblique: axes.some((a,i) => Math.abs(directions[a.source][i]) < 0.99999) };
}

export function plane(volume, grid, cursor, [x,y,z]) {
  const [a,b,c] = [x,y,z].map(i => grid.axes[i]);
  const pixels = new volume.constructor(a.length*b.length);
  for (let j = 0, k = 0; j < b.length; j++) {
    let pos = grid.base + cursor[z]*c.step + j*b.step;
    for (let i = 0; i < a.length; i++, pos += a.step) pixels[k++] = volume[pos];
  }
  return new Uint8Array(pixels.buffer);
}

// Mask voxels already follow the viewer axes, unlike the source frame buffer.
export function tintPlane(rgba,labels,active,axes,cursor,[x,y,z]) {
  const strides=[1,axes[0].length,axes[0].length*axes[1].length];
  for (let j=0,k=0;j<axes[y].length;j++) {
    let pos=cursor[z]*strides[z]+j*strides[y];
    for (let i=0;i<axes[x].length;i++,pos+=strides[x],k+=4) {
      if (labels[pos]!==active) continue;
      rgba[k]=(rgba[k]+255)/2;
      rgba[k+1]=(rgba[k+1]+65)/2;
      rgba[k+2]=(rgba[k+2]+148)/2;
    }
  }
}
