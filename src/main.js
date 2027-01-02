import './style.css';
import { maskEditor } from './editor.js';
import { seriesButton, filterList, highlight, resetList } from './sidebar.js';
import { frameDelay } from './series.js';
import { extractEntry } from './zip.js';
import { version } from '../package.json';
import { releaseLabel } from './release.js';
import { importIssues } from './issues.js';
import { openVolume } from './view3d.js';
import { maskGrid } from './drafts.js';
import { sampleLimit } from './volume.js';
import { openPlanes } from './mpr.js';
import { setupTones } from './tones.js';
import { setupViewport } from './viewport.js';
import { droppedFiles } from './drop.js';
import { FrameCache, frameIndex } from './cache.js';
import { decodeFrame } from './decoder.js';
import { readReport, renderDicom } from './dicom.js';
import { loadRecord, loadFile, loadFiles, saveVolume, saveFile, replaceFile, deleteFiles, clearFiles, writeAnnotation } from './storage.js';
import { canCompress } from './compression.js';
import { canvasPng, downloadBlob, saveCanvasPng } from './download.js';
import { ZipExport } from './zip-export.js';
import { exportName } from './export-name.js';

const $ = id => document.getElementById(id);
const modeName = new URLSearchParams(location.search).get('mode');
// Old bookmarks must never reveal stored studies.
const temporary = modeName === 'temp' || modeName === 'demo';
const help = $('help');
const updates = $('updates');
$('app-version').textContent=releaseLabel(version, !!$('preview-label'));
$('news').onclick=()=>{ pause(); updates.showModal(); };
$('close-news').onclick=()=>updates.close();
$('open-help').onclick = $('start-help').onclick = () => {
  pause();
  help.showModal();
  help.scrollTop = 0;
};
$('close-help').onclick = () => help.close();
const tones = setupTones(draw);
const viewport = setupViewport($('canvas'), $('zoom'), $('fit'), tones.startDrag);
const editor = maskEditor(viewport, item => {
  const target=current.indexOf(item);
  if (target>=0) { index=target; draw(); }
});
const items = [];
let current = null;
let index = 0;
let drawVersion = 0;
let displayed;
let frameCount = 0;
let seriesIndex;
const cache = new FrameCache(entry => decodeFrame(entry, true), state => {
  $('cache-info').textContent = `Mezipaměť řezů: ${(state.bytes / 1048576).toFixed(1)} / ${state.limit / 1048576} MiB. ${state.radius ? 'Přednačtení až ' + state.radius + ' v obou směrech.' : 'Bez přednačítání.'}`;
});
const profile = $('profile');
try {
  const saved = !temporary && localStorage.getItem('dicom-viewer.profile');
  if (['low', 'balanced', 'high'].includes(saved)) profile.value = saved;
} catch { /* Preferences are optional. */ }
cache.setProfile(profile.value);
profile.onchange = () => {
  cache.setProfile(profile.value);
  try { if (!temporary) localStorage.setItem('dicom-viewer.profile', profile.value); } catch { /* Session only. */ }
  updateMaskTools();
  if (displayed) cache.schedule(seriesIndex, index, displayed.image.bytes.length);
};
function formatBytes(bytes) {
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let unit = 0;
  while (bytes >= 1024 && unit < 3) { bytes /= 1024; unit++; }
  return bytes.toLocaleString('cs-CZ', { maximumFractionDigits: 2 }) + ' ' + units[unit];
}
function usage(records) {
  const original = records.reduce((sum, item) => sum + (item.image.packing?.originalSize ?? item.size), 0);
  const stored = records.reduce((sum, item) => sum + item.size, 0);
  return formatBytes(stored) + (stored < original ? ' · ušetřeno ' + formatBytes(original - stored) : '');
}
let busy = false;
let stopped = false, cancelVolume;
const status = message => { $('status').textContent = message; };
function showIssues(issues) {
  const panel = $('issues');
  const codes = issues?.codes();
  panel.hidden = !codes;
  panel.open = false;
  $('copy-state').textContent = '';
  $('codes').value = codes ? 'DICOM Viewer ' + version + '\n' + codes : '';
  $('reasons').replaceChildren(...(issues?.lines() ?? []).map(line => {
    const item = document.createElement('li');
    item.textContent = line;
    return item;
  }));
}
$('copy-codes').onclick = async () => {
  const text = $('codes').value;
  try {
    await navigator.clipboard.writeText(text);
    $('copy-state').textContent = 'Zkopírováno.';
  } catch {
    $('codes').select();
    $('copy-state').textContent = 'Zkopírujte označený text ručně.';
  }
};
const compression = $('compression');
function describeCompression() {
  $('compression-hint').textContent = !canCompress ? 'Tento prohlížeč podporuje pouze plnou velikost.' : {
    full: 'Bez komprese. Méně práce pro procesor, více místa na disku.',
    medium: 'Bezeztrátová komprese pro běžné použití. Rozlišení zůstane stejné.',
    strong: 'Bezeztrátová. Vyzkouší dvě metody uložení snímku. Import trvá déle.',
  }[compression.value];
}
if (!canCompress) compression.value = 'full';
compression.disabled = !canCompress;
compression.onchange = describeCompression;
describeCompression();

// Secondary captures can share a series UID with grayscale slices.
function seriesKey(image) {
  return JSON.stringify([image.seriesId, image.modality, image.photometric, image.kind, ['CT', 'MR'].includes(image.modality) ? image.spatial?.phase : null]);
}

const priority = group => ({ axial: 0, mpr: 1, sbiCT: 2, sbi: 4 }[group[0].image.kind] ?? (group[0].image.report ? 3 : 2));
let firstGroup;
function descriptionCatalog(source) {
  const series=new Map();
  for (const item of source) {
    const key=JSON.stringify([item.image.studyId,seriesKey(item.image)]);
    const row=series.get(key);
    if (!row) series.set(key,{studyId:item.image.studyId,seriesId:item.image.seriesId,
      studyLabel:item.image.studyLabel,seriesLabel:item.image.seriesLabel,
      acquisitionDates:[],title:'',note:'',anchor:item.key});
    const entry=series.get(key);
    if (item.image.acquisitionDate && !entry.acquisitionDates.includes(item.image.acquisitionDate))
      entry.acquisitionDates.push(item.image.acquisitionDate);
    if (item.key<entry.anchor) entry.anchor=item.key;
  }
  for (const item of source) {
    const entry=series.get(JSON.stringify([item.image.studyId,seriesKey(item.image)]));
    if (item.key===entry.anchor) {
      entry.title=item.annotation?.title || '';
      entry.note=item.annotation?.note || '';
    }
  }
  return [...series.values()].map(({anchor,...entry})=>({ ...entry,
    acquisitionDates:entry.acquisitionDates.sort() }));
}
$('export-descriptions').onclick=()=>{
  const records=descriptionCatalog(items);
  downloadBlob(new Blob([JSON.stringify({format:'dicom-viewer-series-notes',version:1,series:records},null,2)],
    {type:'application/json'}),'popisy-serii.json');
  status('Popisy staženy do počítače. Soubor může obsahovat osobní údaje z názvů a identifikátorů.');
};
function renderList() {
  firstGroup = null;
  $('export-descriptions').hidden=!items.length;
  $('export-png').hidden=!items.some(item=>!item.image.report && item.image.kind!=='sbi');
  $('export-png').disabled=busy;
  $('storage-info').textContent = 'Uloženo v prohlížeči: ' + usage(items.filter(item => item.persisted));
  const studies = new Map();
  for (const item of items) {
    if (!studies.has(item.image.studyId)) studies.set(item.image.studyId, new Map());
    const series = studies.get(item.image.studyId);
    const key = seriesKey(item.image);
    if (!series.has(key)) series.set(key, []);
    series.get(key).push(item);
  }
  resetList();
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
    const phases=new Map();
    for (const [item] of groups) {
      const { seriesId, spatial }=item.image;
      if (!phases.has(seriesId)) phases.set(seriesId,new Set());
      if (spatial?.phase?.[0]) phases.get(seriesId).add(spatial.phase[0]);
    }
    for (const group of groups) {
      group.sort((a,b)=>(a.image.instanceNumber || 0)-(b.image.instanceNumber || 0));
      const anchor=group.reduce((best,item)=>item.key<best.key?item:best);
      const annotation=anchor.annotation;
      const button=seriesButton(group,phases.get(group[0].image.seriesId).size,annotation);
      button.onclick = () => select(group, alternative);
      section.append(button);
      const edit=document.createElement('details');
      edit.className='series-edit';
      const summary=document.createElement('summary');
      summary.textContent='Název a poznámka';
      const title=document.createElement('input');
      title.type='text';
      title.maxLength=120;
      title.placeholder='Vlastní název série';
      title.setAttribute('aria-label','Vlastní název série');
      title.value=annotation?.title || '';
      const note=document.createElement('textarea');
      note.maxLength=2000;
      note.rows=3;
      note.placeholder='Vlastní poznámka k sérii';
      note.setAttribute('aria-label','Vlastní poznámka k sérii');
      note.value=annotation?.note || '';
      const save=document.createElement('button');
      save.textContent='Uložit popis';
      save.disabled=busy;
      const feedback=document.createElement('small');
      feedback.setAttribute('role','status');
      save.onclick=async()=>{
        const nextTitle=title.value.trim(), nextNote=note.value.trim();
        const next=nextTitle || nextNote ? {id:crypto.randomUUID(),title:nextTitle,note:nextNote} : undefined;
        save.disabled=true;
        try {
          if (anchor.persisted) await writeAnnotation(anchor,next);
          else anchor.annotation=next;
          renderList();
          status(anchor.persisted ? 'Popis série uložen v tomto prohlížeči.' : 'Popis série platí jen v této relaci.');
        } catch {
          feedback.textContent='Popis nelze uložit. Obnovte stránku a zkuste to znovu.';
          save.disabled=false;
        }
      };
      edit.append(summary,title,note,save,feedback);
      section.append(edit);
      if (group.some(item=>!item.image.report && item.image.kind!=='sbi')) {
        const exportSeries=document.createElement('button');
        exportSeries.textContent='Stáhnout sérii (ZIP PNG)';
        exportSeries.disabled=busy;
        exportSeries.onclick=()=>exportImages(group,exportName(group,'snimky','zip'));
        section.append(exportSeries);
      }
    }
    const saved = groups.flat().filter(item => item.persisted);
    if (saved.length) {
      const info = document.createElement('small');
      info.textContent = usage(saved);
      section.append(info);
      if (canCompress && saved.some(item => !item.image.fragments)) {
        const panel = document.createElement('div');
        panel.className = 'repack';
        const choice = document.createElement('select');
        choice.setAttribute('aria-label', 'Nová komprese studie');
        const levels = new Set(saved.filter(item => !item.image.fragments).map(item => item.image.packing?.mode || 'full'));
        if (levels.size > 1) {
          const mixed = new Option('Různé režimy', '');
          mixed.disabled = true;
          choice.add(mixed);
        }
        for (const [value, label] of [['full', 'Plná velikost'], ['medium', 'Střední'], ['strong', 'Silná']]) {
          choice.add(new Option(label, value));
        }
        choice.value = levels.size === 1 ? [...levels][0] : '';
        const change = document.createElement('button');
        change.textContent = 'Změnit kompresi';
        change.disabled = busy || !choice.value;
        choice.onchange = () => { change.disabled = busy || !choice.value; };
        change.onclick = () => recompress(saved, choice.value);
        panel.append(choice, change);
        section.append(panel);
      }
    }
    if (temporary) {
      if (groups.flat().some(item=>!item.image.report && item.image.kind!=='sbi')) {
        const exportStudy=document.createElement('button');
        exportStudy.textContent='Stáhnout studii (ZIP PNG)';
        exportStudy.disabled=busy;
        exportStudy.onclick=()=>exportImages(groups.flat(),'studie-png.zip');
        section.append(exportStudy);
      }
      $('studies').append(section);
      continue;
    }
    if (groups.flat().some(item=>!item.image.report && item.image.kind!=='sbi')) {
      const exportStudy=document.createElement('button');
      exportStudy.textContent='Stáhnout studii (ZIP PNG)';
      exportStudy.disabled=busy;
      exportStudy.onclick=()=>exportImages(groups.flat(),'studie-png.zip');
      section.append(exportStudy);
    }
    if (groups.flat().some(item=>item.remote)) { $('studies').append(section); continue; }
    const remove = document.createElement('button');
    remove.textContent = 'Smazat studii';
    remove.disabled = busy;
    remove.onclick = async () => {
      if (!confirm('Smazat celou studii včetně sérií skrytých filtrem?')) return;
      const selected = items.filter(item => item.image.studyId === studyId);
      try { await deleteFiles(selected.filter(item => item.persisted)); }
      catch { status('Studii nelze smazat. Zkontrolujte změny v jiných kartách a obnovte stránku.'); return; }
      editor.remove(selected);
      for (const item of selected) items.splice(items.indexOf(item), 1);
      if (current?.some(item => selected.includes(item))) { clearDisplay(); $('empty').hidden = false; $('image-area').hidden = true; }
      renderList();
    };
    section.append(remove);
    $('studies').append(section);
  }
  filterList();
  highlight(current?.[0]);
}

const bookmarks=new WeakMap();
let playing=false, timer, deadline=0;
function pause() {
  clearTimeout(timer);
  playing=false;
  $('play').textContent='Přehrát';
}
function scheduleFrame() {
  clearTimeout(timer);
  if (!playing || !displayed) return;
  const {item,frame}=displayed;
  if (frame+1>=item.image.frames) return pause();
  const now=performance.now();
  deadline=Math.max(now,deadline+frameDelay(item.image,frame)/Number($('speed').value));
  timer=setTimeout(()=>{ index++; draw(); },deadline-now);
}
$('play').onclick=()=>{
  if (playing) return pause();
  if (!displayed || reading || pendingDraw || displayed.image.report || displayed.item.image.frames<2) return;
  playing=true;
  $('play').textContent='Pauza';
  deadline=performance.now();
  if (displayed.frame+1===displayed.item.image.frames) {
    index-=displayed.frame;
    draw();
  } else scheduleFrame();
};
$('speed').onchange=()=>{
  if (playing && !reading) { deadline=performance.now(); scheduleFrame(); }
};
document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause(); });

function clearDisplay() {
  cancelAnimationFrame(pendingDraw);
  pendingDraw = 0;
  editor.show(null);
  updateMaskTools(null);
  showLibrary(true);
  pause();
  $('cine').hidden=true;
  if (displayed && current) {
    const mark={item:displayed.item,frame:displayed.frame};
    for (const item of current) bookmarks.set(item,mark);
  }
  $('volume').close();
  $('planes').close();
  cache.clear();
  seriesIndex = null;
  $('spectral').hidden = true;
  $('open-series').onclick = null;
  current = null;
  displayed = null;
  $('download-2d-png').disabled = true;
  drawVersion++;
  $('position').textContent = '—';
  $('canvas').width = 0;
  $('report').replaceChildren();
  tones.clear();
  viewport.clear();
  if (document.fullscreenElement === $('image-area')) document.exitFullscreen().catch(() => {});
  $('image-area').classList.remove('expanded');
  screenLabel();
}

function select(group, alternative, anchor) {
  clearDisplay();
  highlight(group[0]);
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
  anchor ??= bookmarks.get(current[0]);
  if (anchor && !current.includes(anchor.item)) anchor=null;
  index = anchor ? anchor.frame + current.slice(0, current.indexOf(anchor.item))
    .reduce((n, it) => n + it.image.frames, 0) : 0;
  $('empty').hidden = true;
  $('image-area').hidden = false;
  seriesIndex = frameIndex(current);
  frameCount = seriesIndex.total;
  const image = group[0].image;
  $('image-area').classList.toggle('show-report', !!image.report);
  for (const badge of document.querySelectorAll('.sbi-warning')) badge.hidden = image.kind !== 'sbiCT';
  $('show3').hidden = $('mpr').hidden = image.kind==='nifti'
    ? !image.spatial || group.length<3 : !['CT', 'MR'].includes(image.modality) || !!image.report;
  $('report').hidden = !image.report;
  $('canvas').hidden = !!image.report;
  $('download-2d-png').hidden = !!image.report;
  if (matchMedia('(max-width:700px), (max-height:520px)').matches && $('issues').hidden) {
    $('view').scrollIntoView({block:'start'});
  }

  draw();
}
// Keep only the newest pending request when scrolling faster than decoding.
let reading = false;
async function draw() {
  drawVersion++;
  if (reading) return;
  reading = true;
  try {
    let version;
    do {
      version = drawVersion;
      await drawCurrent(version);
    } while (version !== drawVersion && !pendingDraw);
  } finally {
    reading = false;
  }
}

async function drawCurrent(version) {
  if (!current || current[0].image.kind === 'sbi') return;
  index = Math.max(0, Math.min(index, frameCount - 1));
  const { item, frame } = seriesIndex.at(index);

  try {
    $('report').replaceChildren();
    if (item.image.report) {
      displayed = null;
      updateMaskTools();
      $('canvas').width = 0;
      $('position').textContent = (index + 1) + ' / ' + frameCount;
      const record = item.remote && import.meta.env.MODE !== 'pages' ?
        {file:await (await import('./remote-dataset.js')).remoteFile(item),image:item.image} :
        item.file ? item : await loadRecord(item);
      const lines = await readReport(record.entry ? await extractEntry(record.file, record.entry) : record.file, record.image ?? item.image);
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
      const image = await cache.get(index, { item, frame });
      if (version !== drawVersion || !current) return;
      displayed = { item, frame, image };
      cache.schedule(seriesIndex, index, image.bytes.length);
    }
    $('cine').hidden=item.image.frames<2;
    $('timing').textContent=item.image.timing ? 'Časování DICOM' : 'Orientačně · 1× = 8 sn./s';
    tones.show(displayed.image);
    renderDicom($('canvas'), displayed.image, tones.settings());
    $('download-2d-png').disabled = false;
    $('position').textContent = (index + 1) + ' / ' + frameCount;
    viewport.layout();
    editor.show(item,current,displayed.image);
    if (!$('extras').hidden && maskSeries!==current) updateMaskTools();
    scheduleFrame();
  } catch {
    if (version !== drawVersion || !current) return;
    $('canvas').width = 0;
    $('lens').hidden = true;
    $('position').textContent = '—';
    pause();
    displayed=null;
    $('download-2d-png').disabled=true;
    $('cine').hidden=true;
    editor.show(null);
    updateMaskTools(null);
    status('Snímek nelze zobrazit.');
  }
}
const inputs = document.querySelectorAll('#files,.files');
let restoring = true;
$('stop').onclick = () => { stopped = true; cancelVolume?.(); };

function workerRequest(worker, data) {
  return new Promise((resolve, reject) => {
    let timer;
    worker.onmessage = event => {
      if (event.data?.niftiProgress) {
        const {done,total}=event.data;
        status(total ? 'NIfTI · zpracováno '+done+' z '+total+' řezů.' : 'Načítám NIfTI…');
        cancelVolume=()=>{ worker.terminate(); resolve({cancelled:true}); };
        if (stopped) cancelVolume();
        return;
      }
      cancelVolume=null;
      if (event.data === 'JPEG_START') {
        timer = setTimeout(() => {
          worker.terminate();
          reject(new Error('Časový limit JPEG.'));
        }, 30000);
        return;
      }
      clearTimeout(timer);
      resolve(event.data);
    };
    worker.onerror = event => { cancelVolume=null; clearTimeout(timer); reject(event); };
    worker.postMessage(data);
  });
}

function setBusy(active) {
  if (active) pause();
  busy = active;
  $('library-toggle').disabled = active;
  if (!temporary) $('once').disabled = $('temporary').disabled = active;
  if (active) showLibrary(true);
  $('show3').disabled = $('mpr').disabled = active;
  compression.disabled = active || !canCompress;
  $('importing').hidden = !active;
  if (active) $('importing').scrollIntoView({block:'nearest'});
  $('clear').disabled = active;
  for (const input of inputs) input.disabled = active;
  renderList();
}

async function exportImages(selected, filename) {
  if (busy || restoring || !selected.length) return;
  const studies=new Map();
  for (const item of selected) {
    if (item.image.report || item.image.kind==='sbi') continue;
    const study=item.image.studyId;
    if (!studies.has(study)) studies.set(study,new Map());
    const series=studies.get(study), key=seriesKey(item.image);
    if (!series.has(key)) series.set(key,[]);
    series.get(key).push(item);
  }
  const groups=[...studies.values()].flatMap((series,studyIndex)=>
    [...series.values()].map((group,seriesIndex)=>({group:group.sort((a,b)=>
      (a.image.instanceNumber||0)-(b.image.instanceNumber||0)),
      folder:`studie-${String(studyIndex+1).padStart(3,'0')}/serie-${String(seriesIndex+1).padStart(3,'0')}/`})));
  const total=groups.reduce((sum,{group})=>sum+group.reduce((count,item)=>count+item.image.frames,0),0);
  if (!total) return status('V tomto výběru nejsou obrazové snímky pro PNG.');
  stopped=false;
  setBusy(true);
  const progress=$('progress');
  progress.value=0;
  progress.max=total;
  let exported=0;
  try {
    const archive=new ZipExport(), canvas=document.createElement('canvas');
    for (const {group,folder} of groups) {
      let number=0;
      for (const item of group) for (let frame=0;frame<item.image.frames;frame++) {
        if (stopped) throw new Error('Stahování bylo zastaveno.');
        status(`Připravuji PNG: ${exported+1} z ${total}.`);
        const image=await decodeFrame({item,frame});
        renderDicom(canvas,image,{center:image.windowCenter,width:image.windowWidth});
        await archive.add(`${folder}snimek-${String(++number).padStart(5,'0')}.png`,
          await canvasPng(canvas));
        progress.value=++exported;
      }
    }
    await archive.add('popisy.json',new Blob([JSON.stringify({
      format:'dicom-viewer-series-notes',version:1,series:descriptionCatalog(selected),
    },null,2)],{type:'application/json'}));
    if (stopped) throw new Error('Stahování bylo zastaveno.');
    const file=archive.finish();
    downloadBlob(file,filename);
    status(`Staženo snímků: ${exported}. ZIP PNG má ${formatBytes(file.size)}. Technické série bez obrazu nejsou součástí PNG.`);
  } catch (error) {
    status(error.message==='Stahování bylo zastaveno.' || error.message.startsWith('Archiv PNG je příliš velký.')
      ? error.message : `PNG archiv se nepodařilo vytvořit po ${exported} z ${total} snímků. Zkuste menší sérii.`);
  } finally { setBusy(false); }
}
$('export-png').onclick=()=>exportImages(items,'vsechny-snimky-png.zip');

async function recompress(records, mode) {
  if (busy || scanning || restoring) return;
  const targets = records.filter(({ image }) => !image.fragments && (image.packing?.mode || 'full') !== mode);
  if (!targets.length) return status('Studie již používá zvolené uložení.');
  if (!confirm('Změnit uložení místní kopie studie? Originály na disku se nezmění. Po zastavení zůstanou dokončené soubory převedené.')) return;
  stopped = false;
  setBusy(true);
  const progress = $('progress');
  progress.value = 0;
  progress.max = targets.length;
  let worker;
  try {
    worker = new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' });
    for (const item of targets) {
      if (stopped) break;
      status(`Měním kompresi: ${progress.value + 1} z ${targets.length}.`);
      const { file, image } = await loadRecord(item);
      const result = await workerRequest(worker, { file, repack: image ?? item.image, mode });
      if (!result?.file) throw new Error('Změna komprese selhala.');
      await replaceFile({ key: item.key, generation:item.generation, file: result.file, image: result.image, indexVersion: item.image.kind==='nifti'?4:2 });
      item.image = result.image;
      item.size = result.file.size;
      progress.value++;
    }
    status(`${stopped ? 'Zastaveno.' : 'Hotovo.'} Zpracováno ${progress.value} z ${targets.length}. Velikost studie: ${usage(records)}.`);
  } catch {
    status(`Převod se zastavil po ${progress.value} souborech. Ověřte volné místo. Nedokončené soubory se nezměnily.`);
  } finally {
    worker?.terminate();
    setBusy(false);
  }
}

async function add(files, mode, choice = compression.value) {
  if (busy || !files.length) return;
  setBusy(true);
  const level = mode === 'import' && !temporary ? choice : 'full';
  let originalSize = 0, storedSize = 0, fallbacks = 0;
  stopped = false;
  const keys = new Map(items.map(item => [item.key, item]));
  const issues = importIssues();
  showIssues();
  let worker, added = 0, frames = 0, storageError = false;
  const progress = $('progress');
  progress.max = files.length;
  progress.value = 0;
  status(`Zpracováno 0 z ${files.length} souborů.`);
  const references = new Set();
  let directories = 0;
  try {
    const queue = Array.from(files);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      if (stopped) break;
      const record = queue[cursor];
      let file = mode === 'restore' || record.zipEntry ? null : record;
      let image = mode === 'restore' && (record.indexVersion === 2 ||
        (record.indexVersion===4 && record.image?.kind==='nifti') ||
        (record.indexVersion === 3 && record.image?.jpeg)) ? record.image : null;
      if (image?.kind === 'sbi' && !image.checkedSbi) {
        worker ??= new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' });
        try {
          const saved = await loadRecord(record);
          const updated = await workerRequest(worker, { file: saved.file, legacySbi: saved.image });
          if (updated) {
            // Detach the stored Blob before replacing its own IndexedDB entry.
            const copy = new Blob([await saved.file.arrayBuffer()]);
            await replaceFile({ key: record.key, generation:record.generation, file: copy, image: updated, indexVersion: 2 });
            image = updated;
          }
        } catch { storageError = true; }
      }
      if (image && !image.spatial && image.pixelOffset && ['CT', 'MR'].includes(image.modality)) {
        worker ??= new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' });
        image.spatial = await workerRequest(worker, { file: await loadFile(record), header: image.pixelOffset });
      }
      if (mode === 'restore' && image && !image.dateChecked && image.pixelOffset > 0) {
        worker ??= new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' });
        image.acquisitionDate = await workerRequest(worker, {
          file: await loadFile(record), dateHeader: image.pixelOffset,
        }) || undefined;
        image.dateChecked = true;
      }
      const needsIndex = !image;
      let packed;
      if (needsIndex) {
        if (mode === 'restore') {
          const previous = await loadFile(record);
          // Legacy records need a new index. Avoid writing a reference to the
          // same IndexedDB-backed file while replacing its record in WebKit.
          file = new File([await previous.arrayBuffer()], previous.name, { lastModified: previous.lastModified });
        }
        worker ??= new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' });
        if (mode === 'import' && file && /\.zip$/i.test(file.name)) {
          const result = await workerRequest(worker, { file, zip: true });
          if (result?.entries?.length) {
            queue.splice(cursor, 1, ...result.entries.map(zipEntry => ({ zipEntry, archive: file })));
            progress.max = queue.length;
            cursor--;
            continue;
          }
          issues.add('ZIP');
          progress.value++;
          continue;
        }
        const result = await workerRequest(worker, { file, mode: level, entry: record.zipEntry });
        if (result?.cancelled) { cancelVolume=null; break; }
        if (result?.slices) {
          if (stopped) break;
          const persisted=!temporary && mode!=='package';
          const generation=crypto.getRandomValues(new Uint32Array(4)).join('-');
          const volume=result.slices.map(({file,image})=>({key:image.id,file,image,generation,indexVersion:4}));
          const duplicates=volume.filter(slice=>keys.has(slice.key)).length;
          if (duplicates) issues.add(duplicates===volume.length?'DUPLICATE':'CONFLICT');
          else {
            if (persisted) {
              try { await saveVolume(volume); }
              catch (error) {
                if (error?.name==='ConstraintError') { issues.add('UNVERIFIED'); progress.value++; continue; }
                storageError=true;
                break;
              }
            }
            for (const slice of volume) {
              const item={...slice,persisted,size:slice.file.size,file:persisted?null:slice.file};
              items.push(item);
              keys.set(item.key,item);
              storedSize+=item.size;
            }
            originalSize+=result.original;
            frames+=volume.length;
            added++;
          }
          progress.value++;
          continue;
        }
        if (!result?.image) issues.add(result?.code, result?.encoding);
        image = result?.image;
        packed = result?.packed;
        if (result?.fallback) fallbacks++;
      }
      if (image?.directory) {
        directories++;
        for (const id of image.references) references.add(id);
      } else if (image && keys.has(image.id)) {
        const existing = keys.get(image.id);
        try {
          const compare = existing.file ? existing : await loadRecord(existing);
          issues.add(needsIndex ? await workerRequest(worker, { compare }) : 'UNVERIFIED');
        } catch { issues.add('UNVERIFIED'); }
      } else if (image) {
        const key = mode === 'restore' ? record.key : image.id;
        const generation = mode === 'restore' ? record.generation : crypto.getRandomValues(new Uint32Array(4)).join('-');
        if (!temporary && mode !== 'package' && needsIndex) {
          try {
            const save = mode === 'restore' ? replaceFile : saveFile;
            // Older viewers interpret all version 2 fragments as RLE. Force
            // them to recheck the original JPEG syntax and skip it safely.
            await save({ key, generation, file: packed ?? file, image, indexVersion: image.jpeg ? 3 : 2 });
          } catch (error) {
            if (error?.name === 'ConstraintError') {
              issues.add('UNVERIFIED');
              progress.value++;
              continue;
            }
            storageError = true;
            if (mode === 'import') break;
          }
        }
        if (mode === 'import') {
          originalSize += record.zipEntry?.bytes ?? file.size;
          storedSize += (packed ?? file).size;
        }
        const size = mode === 'restore' ? record.size : (packed ?? file).size;
        const persisted = !temporary && mode !== 'package';
        const item = { key, generation, draftId:mode==='restore'?record.draftId:undefined,
          annotation:mode==='restore'?record.annotation:undefined, size, image, persisted, file: persisted ? null : record.archive ?? file,
          entry: temporary ? record.zipEntry : undefined };
        items.push(item);
        keys.set(key, item);
        added++;
        if (!image.report && image.kind !== 'sbi') frames += image.frames;
      }
      progress.value++;
      if (progress.value === 1 || progress.value % 25 === 0) {
        status(`Zpracováno ${progress.value} z ${queue.length} souborů.`);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    const missing = [...references].filter(id => !keys.has(id)).length;
    if (directories && (missing || !references.size)) issues.add('CATALOG');
    if (storageError) issues.add('STORAGE');
    showIssues(issues);
    const reasons = issues.lines();
    status([
      stopped ? 'Import zastaven.' : '',
      `Načteno ${added} z ${queue.length} souborů. Snímků: ${frames}.`,
      reasons.length === 1 ? reasons[0] : reasons.length ? 'Přeskočené soubory najdete v podrobnostech importu.' : '',
      directories ? `DICOMDIR: ${references.size} odkazů, chybí ${missing}. ${missing || !added ? 'Vyberte celou složku se snímky.' : ''}` : '',
      originalSize && level !== 'full' ? savings(originalSize, storedSize) : '',
      fallbacks ? `Komprese se nezdařila u ${fallbacks} souborů. Použita plná velikost.` : '',
      storageError && reasons.length > 1 ? 'Ukládání selhalo. Zkontrolujte volné místo.' : '',
      mode === 'package' ? 'Snímky z balíčku se neukládají.' : '',
    ].filter(Boolean).join(' '));
  } catch {
    issues.add('UNKNOWN');
    showIssues(issues);
    status('Zpracování na pozadí selhalo. Zkuste import zopakovat.');
  } finally {
    worker?.terminate();
    setBusy(false);
    if (!current && firstGroup) select(firstGroup);
    else if (added && seriesIndex) {
      // Keep the same frame when additional slices sort before the current one.
      const anchor = seriesIndex.at(Math.max(0, Math.min(index, frameCount - 1)));
      const source = anchor.item.image;
      const key = seriesKey(source);
      const group = items.filter(({ image }) => image.studyId === source.studyId && seriesKey(image) === key);
      if (group.length > current.length) select(group, null, anchor);
    }
    else if (current?.[0].image.kind === 'sbi') {
      const { studyId } = current[0].image;
      const match = items.find(({ image }) => image.studyId === studyId && ['axial', 'mpr'].includes(image.kind));
      if (match) select(items.filter(({ image }) => image.studyId === studyId && seriesKey(image) === seriesKey(match.image)));
    }
  }
}
function savings(before, after) {
  const unit = before >= 1000000 ? 1000000 : 1000;
  const format = size => (size / unit).toLocaleString('cs-CZ', { maximumFractionDigits: 2 });
  return `Data bez indexu: ${format(before)} → ${format(after)} ${unit === 1000000 ? 'MB' : 'kB'}. Úspora ${Math.round(100 * (1 - after / before))} %.`;
}
for (const input of inputs) input.addEventListener('change', async () => {
  await add(input.files, 'import');
  input.value = '';
});

let scanning = false;
document.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = updates.open || help.open || busy || scanning || restoring ? 'none' : 'copy';
  document.body.classList.toggle('dropping', !updates.open && !help.open && !busy && !scanning && !restoring);
});
document.addEventListener('dragleave', event => {
  if (!event.relatedTarget) document.body.classList.remove('dropping');
});
document.addEventListener('drop', async event => {
  event.preventDefault();
  document.body.classList.remove('dropping');
  if (updates.open || help.open || busy || scanning || restoring) return;
  scanning = true;
  const choice = compression.value;
  compression.disabled = true;
  for (const input of inputs) input.disabled = true;
  status('Procházím složku…');
  try {
    const files = await droppedFiles(event.dataTransfer);
    if (files.length) await add(files, 'import', choice);
    else status('Nenalezeny žádné soubory. Zkuste tlačítko Vybrat složku.');
  } catch {
    status('Složku nelze přečíst. Zkuste tlačítko Vybrat složku.');
  } finally {
    scanning = false;
    compression.disabled = busy || !canCompress;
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
  navigate(steps);
}, { passive: false });

// Apply bounds on each input (including direction changes), but start at most
// one new decode per paint. Invalidate in-flight reads before changing index.
function navigate(steps) {
  if (!seriesIndex) return;
  if (playing) pause();
  const next = Math.max(0, Math.min(frameCount - 1, index + steps));
  if (next === index) return;
  drawVersion++;
  index = next;
  if (!pendingDraw) pendingDraw = requestAnimationFrame(() => {
    pendingDraw = 0;
    draw();
  });
}

$('surface-mask').onclick = $('show3').onclick = $('mpr').onclick = event => {
  if (!current || !displayed || busy) return;
  pause();
  const source = displayed.item.image;
  const group = items.filter(({ image }) => image.studyId === source.studyId && seriesKey(image) === seriesKey(source));
  if (event.currentTarget.id !== 'mpr') return openVolume(group, tones.settings(), profile.value, editor, event.currentTarget.id === 'surface-mask');
  openPlanes(group, displayed.item, tones.settings(), profile.value, editor);
};
$('previous').onclick = () => navigate(-1);
$('next').onclick = () => navigate(1);
$('download-2d-png').onclick = async () => {
  if (!displayed || reading || busy) return;
  pause();
  try {
    await saveCanvasPng(viewport.snapshot(),exportName(current,`snimek-${String(index+1).padStart(5,'0')}`,'png'));
    status('Zobrazený snímek stažen jako PNG.');
  } catch { status('Snímek nelze uložit jako PNG.'); }
};
$('clear').onclick = async () => {
  if (temporary) return;
  if (!confirm('Smazat všechny uložené studie včetně skrytých filtrem?')) return;
  try {
    await clearFiles();
    const removed=items.filter(item=>item.persisted);
    editor.remove(removed);
    items.splice(0,items.length,...items.filter(item=>!item.persisted));
    showIssues();
    if (current?.some(item=>removed.includes(item))) {
      clearDisplay(); $('empty').hidden = false; $('image-area').hidden = true;
    }
    renderList();
    if (!current && firstGroup) select(firstGroup);
    status('Uložené studie byly smazány.');
  }
  catch { status('Studie se nepodařilo smazat.'); }
};
function showLibrary(visible) {
  $('library').hidden = !visible;
  const toggle = $('library-toggle');
  toggle.textContent = visible ? 'Skrýt studie' : 'Zobrazit studie';
  toggle.setAttribute('aria-expanded', String(visible));
}
$('library-toggle').onclick = () => {
  showLibrary($('library').hidden);
  if (!$('library').hidden) $('library').focus();
};
function switchMode(mode) {
  const url = new URL(location.href);
  if (mode) url.searchParams.set('mode', mode);
  else url.searchParams.delete('mode');
  location.replace(url);
}

async function initialize() {
  $('once').onclick = $('temporary').onclick = () => switchMode(temporary ? '' : 'temp');
  if (temporary) {
    document.body.classList.add('temporary');
    window.addEventListener('pageshow', event => {
      if (event.persisted) location.reload();
    });
    $('temporary').textContent = 'Zpět k uloženým studiím';
    $('mode-note').textContent = 'Jen teď · bez uložení';
    document.querySelector('.privacy').textContent = 'Snímky se neukládají. Obnovením nebo zavřením stránky zmizí. Návrat do běžného režimu otevře uložené studie.';
    $('clear').hidden = true;
    $('clear').disabled = true;
    restoring = false;
    status('Vyberte soubory nebo složku.');
    return;
  }
  for (const input of inputs) input.disabled = true;
  $('clear').disabled = true;
  try {
    const saved = await loadFiles();
    if (saved.length) await add(saved, 'restore');
    else status('Vyberte soubory nebo složku.');
  } catch {
    const issues = importIssues();
    issues.add('STORAGE');
    showIssues(issues);
    status('Místní úložiště není dostupné. Zkontrolujte nastavení prohlížeče.');
  }
  finally {
    restoring = false;
    for (const input of inputs) input.disabled = false;
    $('clear').disabled = false;
  }
  if (import.meta.env.MODE === 'pages') return;
  if (new URLSearchParams(location.search).get('dataset') !== '1' &&
      !document.querySelector('meta[name="dicom-viewer-dataset"]')) return;
  try {
    const marker=document.querySelector('meta[name="dicom-viewer-dataset"]');
    const rootHint=document.querySelector('meta[name="dicom-viewer-dataset-root"]')?.content;
    const root = new URL(rootHint || './dataset/', location.href);
    if (root.origin !== location.origin) throw new Error('Neplatná cesta ke snímkům.');
    if (marker?.content === 'lazy') {
      const {datasetUrl,remoteRecords,datasetCounts}=await import('./remote-dataset.js');
      const response=await fetch(datasetUrl(root,'manifest-v2.json'),{redirect:'error',cache:'no-store'});
      if (!response.ok) throw new Error('Chybí seznam snímků.');
      const records=remoteRecords(await response.json(),root);
      items.push(...records);
      renderList();
      if (!current && firstGroup) select(firstGroup);
      const counts=datasetCounts(records);
      status(`Načten seznam ${counts.files} souborů: ${counts.frames} obrazových snímků, ${counts.reports} zpráv, ${counts.technical} technických souborů. Obrazová data se načítají při prohlížení.`);
      return;
    }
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

const area = $('image-area');
function screenLabel() {
  const expanded = document.fullscreenElement === area || area.classList.contains('expanded');
  $('screen').textContent = expanded ? 'Zpět do okna' : 'Celá obrazovka';
}
let maskSeries;
function updateMaskTools(group = current) {
  maskSeries = null;
  if ($('extras').hidden) return;
  const surface = $('surface-mask'), hint = $('mask-hint');
  surface.hidden = true;
  if (group?.[0]?.image.report) {
    hint.textContent = 'Masky lze použít jen u obrazových sérií.';
    return;
  }
  if (!group || !displayed || !group.includes(displayed.item)) {
    hint.textContent = 'Vyberte obrazovou sérii.';
    return;
  }
  maskSeries = group;
  const image = group[0].image;
  if (!['CT','MR','NIfTI'].includes(image.modality)) {
    hint.textContent = 'Pro masky vyberte běžnou sérii řezů CT, MR nebo NIfTI.';
    return;
  }
  try {
    const grid = maskGrid(group);
    const limit = sampleLimit(grid.axes,profile.value);
    const full = grid.axes.every(axis=>axis.length<=limit);
    surface.hidden = !full;
    hint.textContent = full
      ? 'Štětcem kreslíte na aktuálním řezu. Z 3D povrchu převezmete výběr přes více řezů.'
      : 'Na řezu můžete kreslit i při zmenšeném 3D náhledu. Pro masku z povrchu zkuste vyšší profil výkonu.';
  } catch (error) {
    hint.textContent = error.message;
  }
}
$('mask-help').onclick = () => {
  $('open-help').onclick();
  const guide = $('mask-guide');
  guide.open = true;
  guide.querySelector('summary').focus({preventScroll:true});
  help.scrollTop = guide.offsetTop - help.querySelector('.help-head').offsetHeight;
};
$('more').onclick = () => {
  $('extras').hidden = !$('extras').hidden;
  // Keep the same editor and unsaved work available when tools collapse.
  if ($('extras').hidden) $('extras').after($('mask-controls'));
  else $('mask-tools').append($('mask-controls'));
  updateMaskTools();
  $('more').setAttribute('aria-expanded', String(!$('extras').hidden));
  $('more').textContent = $('extras').hidden ? 'Nástroje ▾' : 'Nástroje ▴';
  if (!$('extras').hidden) $('mask-tools').querySelector('.tools').scrollIntoView({block:'nearest'});
};
document.addEventListener('fullscreenchange', screenLabel);
$('screen').onclick = async () => {
  if (document.fullscreenElement === area) await document.exitFullscreen();
  else if (area.classList.contains('expanded')) area.classList.remove('expanded');
  else {
    try { await area.requestFullscreen(); }
    catch { area.classList.add('expanded'); }
  }
  screenLabel();
};
document.addEventListener('keydown', event => {
  if (updates.open || help.open || $('volume').open || $('planes').open || !current || area.hidden || event.ctrlKey || event.altKey || event.metaKey ||
      event.target.matches('input,select,textarea,[contenteditable]')) return;
  const key = event.key.toLowerCase();
  if (event.shiftKey && !current[0].image.report && /^arrow(left|right|up|down)$/.test(key)) {
    event.preventDefault();
    viewport.pan(Number(key === 'arrowright') - Number(key === 'arrowleft'),
      Number(key === 'arrowdown') - Number(key === 'arrowup'));
    return;
  }
  if (key === 'arrowleft' || key === 'arrowright') {
    event.preventDefault();
    navigate(key === 'arrowleft' ? -1 : 1);
    return;
  }
  const actions = { f: 'screen' };
  if (!current[0].image.report) Object.assign(actions, { i: 'invert', l: 'lens-toggle', r: 'reset-tone', '0': 'fit' });
  if (key === 'escape' && area.classList.contains('expanded')) actions.escape = 'screen';
  if (!Object.hasOwn(actions, key)) return;
  event.preventDefault();
  if (!event.repeat) $(actions[key]).click();
});

initialize();
