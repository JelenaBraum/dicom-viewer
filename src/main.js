import './style.css';
import { droppedFiles } from './drop.js';
import { readReport, readFrame, renderDicom } from './dicom.js';
import { loadFiles, saveFile, deleteFiles, clearFiles } from './storage.js';

const $ = id => document.getElementById(id);
const items = [];
let current = null;
let index = 0;
let drawVersion = 0;
let displayed;
let frameCount = 0;
let busy = false;
let stopped = false;
let inverted = false;
const status = message => { $('status').textContent = message; };

// Secondary captures can share a series UID with grayscale slices.
function seriesKey(image) {
  return JSON.stringify([image.seriesId, image.modality, image.photometric, image.kind]);
}

const priority = group => ({ axial: 0, mpr: 1, sbi: 4 }[group[0].image.kind] ?? (group[0].image.report ? 3 : 2));
let firstGroup;
function renderList() {
  firstGroup = null;
  const studies = new Map();
  for (const item of items) {
    if (!studies.has(item.image.studyId)) studies.set(item.image.studyId, new Map());
    const series = studies.get(item.image.studyId);
    const key = seriesKey(item.image);
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(item);
  }
  $('studies').replaceChildren();
  for (const [studyId, series] of studies) {
    const section = document.createElement('section');
    section.className = 'study';
    const title = document.createElement('strong');
    title.textContent = series.values().next().value[0].image.studyLabel || 'Studie';
    section.append(title);
    const groups = [...series.values()].sort((a, b) => priority(a) - priority(b));
    if (!firstGroup || priority(groups[0]) < priority(firstGroup)) firstGroup = groups[0];
    const alternative = groups.find(group => priority(group) < 2);
    for (const group of groups) {
      group.sort((a, b) => (a.image.instanceNumber || 0) - (b.image.instanceNumber || 0));
      const button = document.createElement('button');
      const { modality, seriesLabel, photometric } = group[0].image;
      const kind = { axial: 'Příčné řezy', mpr: 'Rekonstrukce', sbi: 'SBI · podklady' }[group[0].image.kind];
      const label = [kind || modality, seriesLabel, photometric === 'RGB' && 'RGB'].filter(Boolean).join(' · ');
      button.textContent = `${label} (${group.reduce((sum, item) => sum + item.image.frames, 0)})`;
      button.onclick = () => select(group, alternative);
      section.append(button);
    }
    const remove = document.createElement('button');
    remove.textContent = 'Smazat studii';
    remove.disabled = busy;
    remove.onclick = async () => {
      if (!confirm('Smazat tuto studii z prohlížeče?')) return;
      const selected = items.filter(item => item.image.studyId === studyId);
      try { await deleteFiles(selected.filter(item => item.persisted).map(item => item.key)); }
      catch { status('Studii se nepodařilo smazat.'); return; }
      for (const item of selected) items.splice(items.indexOf(item), 1);
      if (current?.some(item => selected.includes(item))) { clearDisplay(); $('empty').hidden = false; $('image-area').hidden = true; }
      renderList();
    };
    section.append(remove);
    $('studies').append(section);
  }
}
function clearDisplay() {
  $('spectral').hidden = true;
  $('open-series').onclick = null;
  current = null;
  displayed = null;
  drawVersion++;
  $('canvas').width = 0;
  $('report').replaceChildren();
}

function select(group, alternative) {
  clearDisplay();
  wheelDelta = 0;
  if (group[0].image.kind === 'sbi') {
    current = group;
    $('empty').hidden = true;
    $('image-area').hidden = true;
    $('spectral').hidden = false;
    $('alternative').textContent = alternative
      ? 'Ve stejné studii jsou k dispozici i hotové řezy. Mohou zobrazovat jinou oblast.'
      : 'Zkuste přidat složku s běžnými CT řezy nebo si vyžádejte jejich export ve formátu DICOM.';
    $('open-series').hidden = !alternative;
    if (alternative) $('open-series').onclick = () => select(alternative);
    return;
  }
  current = group.sort((a, b) => a.image.instanceNumber - b.image.instanceNumber);
  index = 0;
  $('empty').hidden = true;
  $('image-area').hidden = false;
  frameCount = group.reduce((total, item) => total + item.image.frames, 0);
  const image = group[0].image;
  $('image-area').classList.toggle('show-report', !!image.report);
  $('report').hidden = !image.report;
  $('canvas').hidden = !!image.report;
  if (!image.report) {
    $('center').value = image.windowCenter;
    $('width').value = image.windowWidth;
  }
  draw();
}
async function draw() {
  const version = ++drawVersion;
  if (!current || current[0].image.kind === 'sbi') return;
  index = Math.max(0, Math.min(index, frameCount - 1));
  let frame = index;
  const item = current.find(({ image }) => {
    if (frame < image.frames) return true;
    frame -= image.frames;
    return false;
  });

  try {
    $('report').replaceChildren();
    if (item.image.report) {
      displayed = null;
      $('canvas').width = 0;
      $('position').textContent = (index + 1) + ' / ' + frameCount;
      const lines = await readReport(item.file);
      if (version !== drawVersion || !current) return;
      for (const { depth, label, value } of lines) {
        const row = document.createElement('div');
        row.style.paddingInlineStart = Math.min(depth, 12) + 'em';
        const title = document.createElement('strong');
        title.textContent = label;
        row.append(title, value ? ' — ' + value : '');
        $('report').append(row);
      }
      $('report').parentElement.scrollTop = 0;
      return;
    }
    if (displayed?.item !== item || displayed.frame !== frame) {
      const image = await readFrame(item.file, item.image, frame);
      if (version !== drawVersion || !current) return;
      displayed = { item, frame, image };
    }
    renderDicom($('canvas'), displayed.image, { center: Number($('center').value), width: Number($('width').value), invert: inverted });
    $('position').textContent = (index + 1) + ' / ' + frameCount;
    const canvas = $('canvas');
    canvas.style.width = `${canvas.width * Number($('zoom').value) / 100}px`;
    canvas.style.height = 'auto';
  } catch (error) { if (version !== drawVersion || !current) return; $('canvas').width = 0; status('Snímek nelze zobrazit.'); }
}
const inputs = document.querySelectorAll('#files,.files');
$('stop').onclick = () => { stopped = true; };

async function add(files, mode) {
  if (busy || !files.length) return;
  busy = true;
  stopped = false;
  const keys = new Set(items.map(item => item.key));
  let worker, added = 0, failed = 0, duplicates = 0, storageError = false;
  const progress = $('progress');
  progress.max = files.length;
  progress.value = 0;
  status(`Zpracováno 0 z ${files.length} souborů.`);
  $('importing').hidden = false;
  $('clear').disabled = true;
  for (const input of inputs) input.disabled = true;
  renderList();
  try {
    for (const record of files) {
      if (stopped) break;
      const file = mode === 'restore' ? record.file : record;
      let image = mode === 'restore' && record.indexVersion === 2 ? record.image : null;
      const needsIndex = !image;
      if (needsIndex) {
        worker ??= new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' });
        image = await new Promise((resolve, reject) => {
          worker.onmessage = event => resolve(event.data);
          worker.onerror = reject;
          worker.postMessage(file);
        });
      }
      if (!image) failed++;
      else if (keys.has(image.id)) duplicates++;
      else {
        const key = image.id;
        if (mode !== 'package' && needsIndex) {
          try { await saveFile({ key, file, image, indexVersion: 2 }); }
          catch { storageError = true; if (mode === 'import') break; }
        }
        keys.add(key);
        items.push({ key, file, image, persisted: mode !== 'package' });
        added++;
      }
      progress.value++;
      if (progress.value === 1 || progress.value % 25 === 0) {
        status(`Zpracováno ${progress.value} z ${files.length} souborů.`);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    status([
      stopped ? 'Import zastaven.' : '',
      `Načteno ${added} z ${files.length} souborů.`,
      duplicates ? `Duplicitní soubory: ${duplicates}.` : '',
      failed ? `Nečitelné nebo nepodporované soubory: ${failed}.` : '',
      storageError ? 'Ukládání selhalo. Zkontrolujte volné místo.' : '',
      mode === 'package' ? 'Snímky z balíčku se neukládají.' : '',
    ].filter(Boolean).join(' '));
  } catch {
    status('Zpracování na pozadí selhalo. Zkuste import zopakovat.');
  } finally {
    worker?.terminate();
    busy = false;
    $('importing').hidden = true;
    $('clear').disabled = false;
    for (const input of inputs) input.disabled = false;
    renderList();
    if (!current && firstGroup) select(firstGroup);
    else if (current?.[0].image.kind === 'sbi') {
      const { studyId } = current[0].image;
      const match = items.find(({ image }) => image.studyId === studyId && ['axial', 'mpr'].includes(image.kind));
      if (match) select(items.filter(({ image }) => image.studyId === studyId && seriesKey(image) === seriesKey(match.image)));
    }
  }
}
for (const input of inputs) input.addEventListener('change', async () => {
  await add(input.files, 'import');
  input.value = '';
});

let scanning = false;
document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = busy || scanning ? 'none' : 'copy';
  document.body.classList.toggle('dropping', !busy && !scanning);
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('dropping');
});
document.addEventListener('drop', async event => {
  event.preventDefault();
  document.body.classList.remove('dropping');
  if (busy || scanning) return;
  scanning = true;
  for (const input of inputs) input.disabled = true;
  status('Procházím složku…');
  try {
    const files = await droppedFiles(event.dataTransfer);
    if (files.length) await add(files, 'import');
    else status('Nenalezeny žádné soubory. Zkuste tlačítko Vybrat složku.');
  } catch {
    status('Složku nelze přečíst. Zkuste tlačítko Vybrat složku.');
  } finally {
    scanning = false;
    for (const input of inputs) input.disabled = busy;
  }
});

let wheelDelta = 0, lastWheel = 0, pendingDraw = 0;
document.querySelector('.canvas-wrap').addEventListener('wheel', event => {
  if (!current || frameCount < 2 || current[0].image.report || event.ctrlKey ||
      event.shiftKey || event.altKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
  event.preventDefault();
  if (event.timeStamp - lastWheel > 180 || wheelDelta * event.deltaY < 0) wheelDelta = 0;
  lastWheel = event.timeStamp;
  wheelDelta += event.deltaMode ? Math.sign(event.deltaY) * 80 : event.deltaY;
  const steps = Math.trunc(wheelDelta / 80);
  if (!steps) return;
  wheelDelta = 0;
  const next = Math.max(0, Math.min(frameCount - 1, index + steps));
  if (next === index) return;
  index = next;
  if (!pendingDraw) pendingDraw = requestAnimationFrame(() => {
    pendingDraw = 0;
    draw();
  });
}, { passive: false });

$('previous').onclick = () => { index--; draw(); };
$('next').onclick = () => { index++; draw(); };
for (const id of ['center', 'width', 'zoom']) $(id).oninput = draw;
$('fit').onclick = () => { $('zoom').value = 100; draw(); };
$('invert').onclick = () => { inverted = !inverted; draw(); };
$('clear').onclick = async () => {
  if (!confirm('Smazat všechny uložené studie?')) return;
  try { await clearFiles(); items.length = 0; clearDisplay(); renderList(); $('empty').hidden = false; $('image-area').hidden = true; status('Studie byly smazány.'); }
  catch { status('Studie se nepodařilo smazat.'); }
};
async function initialize() {
  try {
    const saved = await loadFiles();
    if (saved.length) await add(saved, 'restore');
    else status('Vyberte soubory nebo složku.');
  } catch { status('Místní úložiště není dostupné. Zkontrolujte nastavení prohlížeče.'); }
  if (import.meta.env.MODE === 'pages') return;
  if (new URLSearchParams(location.search).get('dataset') !== '1' &&
      !document.querySelector('meta[name="dicom-viewer-dataset"]')) return;
  try {
    const root = new URL('./dataset/', location.href);
    const response = await fetch(new URL('manifest.json', root), { redirect: 'error', cache: 'no-store' });
    if (!response.ok) throw new Error('Chybí seznam snímků.');
    const manifest = await response.json();
    const files = [];
    for (const record of manifest.files) {
      const url = new URL(record.path, location.href);
      if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) throw new Error('Neplatná cesta ke snímku.');
      const result = await fetch(url, { redirect: 'error', cache: 'no-store' });
      if (!result.ok) throw new Error('Soubor nelze načíst.');
      files.push(new File([await result.blob()], record.name || 'image.dcm'));
    }
    await add(files, 'package');
  } catch (error) { status(`Balíček se nepodařilo načíst. ${error.message}`); }
}
initialize();
