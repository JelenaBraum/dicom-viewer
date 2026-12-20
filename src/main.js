import './style.css';
import { parseDicom, renderDicom, defaultWindow } from './dicom.js';
import { loadFiles, saveFile, deleteFiles, clearFiles } from './storage.js';

const $ = id => document.getElementById(id);
const items = [];
let current = null;
let index = 0;
let inverted = false;
const status = message => { $('status').textContent = message; };

function renderList() {
  const studies = new Map();
  for (const item of items) {
    if (!studies.has(item.image.studyId)) studies.set(item.image.studyId, new Map());
    const series = studies.get(item.image.studyId);
    if (!series.has(item.image.seriesId)) series.set(item.image.seriesId, []);
    series.get(item.image.seriesId).push(item);
  }
  $('studies').replaceChildren();
  for (const [studyId, series] of studies) {
    const section = document.createElement('section');
    section.className = 'study';
    const title = document.createElement('strong');
    title.textContent = series.values().next().value[0].image.studyLabel || 'Studie';
    section.append(title);
    for (const group of series.values()) {
      group.sort((a, b) => (a.image.instanceNumber || 0) - (b.image.instanceNumber || 0));
      const button = document.createElement('button');
      button.textContent = `${group[0].image.seriesLabel || 'Série'} (${group.length})`;
      button.onclick = () => select(group);
      section.append(button);
    }
    const remove = document.createElement('button');
    remove.textContent = 'Smazat studii';
    remove.onclick = async () => {
      if (!confirm('Smazat tuto studii z prohlížeče?')) return;
      const selected = items.filter(item => item.image.studyId === studyId);
      try { await deleteFiles(selected.filter(item => item.persisted).map(item => item.key)); }
      catch { status('Studii se nepodařilo smazat.'); return; }
      for (const item of selected) items.splice(items.indexOf(item), 1);
      if (current?.some(item => selected.includes(item))) { current = null; $('empty').hidden = false; $('image-area').hidden = true; }
      renderList();
    };
    section.append(remove);
    $('studies').append(section);
  }
}
function select(group) {
  current = group;
  index = 0;
  const values = defaultWindow(group[0].image);
  $('center').value = values.center;
  $('width').value = values.width;
  $('empty').hidden = true;
  $('image-area').hidden = false;
  draw();
}
async function draw() {
  if (!current) return;
  const entries = current.flatMap(item => Array.from({ length: item.image.frames || 1 }, (_, frame) => ({ item, frame })));
  index = Math.max(0, Math.min(index, entries.length - 1));
  const entry = entries[index];
  $('position').textContent = `${index + 1} / ${entries.length}`;
  try {
    await renderDicom($('canvas'), entry.item.image, { frame: entry.frame, center: Number($('center').value), width: Number($('width').value), invert: inverted });
    const canvas = $('canvas');
    canvas.style.width = `${canvas.width * Number($('zoom').value) / 100}px`;
    canvas.style.height = 'auto';
  } catch (error) { status(`Snímek nelze zobrazit. ${error.message}`); }
}
async function add(files, persist) {
  let added = 0, failed = 0;
  for (const file of files) {
    try {
      const image = await parseDicom(file);
      const key = image.id;
      if (items.some(item => item.key === key)) continue;
      if (persist) await saveFile({ key, file });
      items.push({ key, file, image, persisted: persist });
      added++;
    } catch { failed++; }
  }
  renderList();
  status(`Načteno ${added} souborů.${failed ? ` Nepodařilo se načíst ${failed} souborů. Ověřte podporovaný formát a volné místo v prohlížeči.` : ''}`);
  if (!current && items.length) select(items.filter(item => item.image.seriesId === items[0].image.seriesId && item.image.studyId === items[0].image.studyId));
}
for (const input of document.querySelectorAll('#files,.files')) input.addEventListener('change', async event => { await add(event.target.files, true); event.target.value = ''; });
$('previous').onclick = () => { index--; draw(); };
$('next').onclick = () => { index++; draw(); };
for (const id of ['center', 'width', 'zoom']) $(id).oninput = draw;
$('fit').onclick = () => { $('zoom').value = 100; draw(); };
$('invert').onclick = () => { inverted = !inverted; draw(); };
$('clear').onclick = async () => {
  if (!confirm('Smazat všechny uložené studie?')) return;
  try { await clearFiles(); items.length = 0; current = null; renderList(); $('empty').hidden = false; $('image-area').hidden = true; status('Studie byly smazány.'); }
  catch { status('Studie se nepodařilo smazat.'); }
};
async function initialize() {
  try {
    const saved = await loadFiles();
    await add(saved.map(record => record.file), false);
    for (const item of items) item.persisted = true;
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
    await add(files, false);
    status('Zobrazeny snímky z balíčku. Tyto snímky nejsou uloženy v prohlížeči.');
  } catch (error) { status(`Balíček se nepodařilo načíst. ${error.message}`); }
}
initialize();
