import { describe, hasGap, searchable } from './series.js';
import { decodeFrame } from './decoder.js';
import { renderDicom } from './dicom.js';

const get = id=>document.getElementById(id);
const query=get('find-series'), hide=get('hide-tech');
const entries=new Map(), queue=new Set();
let reading=false;
async function drain() {
  if (reading) return;
  reading=true;
  try {
    while (queue.size) {
      const canvas=queue.values().next().value;
      queue.delete(canvas);
      const entry=entries.get(canvas.parentElement);
      if (!entry?.visible || !canvas.isConnected) continue;
      try {
        const image=await decodeFrame(entry.sample);
        if (!entry.visible || !canvas.isConnected) continue;
        renderDicom(canvas,image,{thumbnail:true,center:image.windowCenter,width:image.windowWidth});
        canvas.dataset.ready='true';
      } catch { canvas.hidden=true; }
    }
  } finally { reading=false; }
}

const observer=new IntersectionObserver(changes=>{
  for (const {target,isIntersecting} of changes) {
    const entry=entries.get(target.parentElement);
    if (!entry) continue;
    entry.visible=isIntersecting;
    if (isIntersecting && !target.hidden) queue.add(target);
    else {
      queue.delete(target);
      target.width=0;
      delete target.dataset.ready;
    }
  }
  drain();
});

export function resetList() {
  observer.disconnect();
  queue.clear();
  entries.clear();
}

export function seriesButton(group, phaseCount, annotation) {
  const button=document.createElement('button');
  button.className='series';
  const image=group[0].image, [kind,technical]=describe(image);
  const phase=image.spatial?.phase;
  const count=group.reduce((n,it)=>n+it.image.frames,0);
  const dates=[...new Set(group.map(item=>item.image.acquisitionDate).filter(Boolean))].sort();
  const dateLabel=dates.length ? 'Pořízeno ' + dates.map(date=>{
    const [year,month,day]=date.split('-');
    return `${+day}. ${+month}. ${year}`;
  }).filter((value,index,all)=>index===0 || index===all.length-1).join(' – ') : null;
  const meta=[image.modality,dateLabel,phase?.[0] && 'Fáze '+phase[0],phaseCount>1 && 'Fází: '+phaseCount,
    phase?.[1] && 'Echo '+phase[1],image.photometric==='RGB' && 'RGB'].filter(Boolean);
  const info=document.createElement('span');
  const label=document.createElement('b'), original=document.createElement('span'), detail=document.createElement('small');
  label.textContent=kind+' ('+count+')';
  original.textContent=annotation?.title || image.seriesLabel;
  detail.textContent=meta.join(' · ');
  info.append(label,original,detail);
  if (annotation?.title && annotation.title !== image.seriesLabel) {
    const source=document.createElement('small');
    source.textContent='Původně: '+image.seriesLabel;
    info.append(source);
  }
  if (annotation?.note) {
    const note=document.createElement('small');
    note.className='series-note';
    note.textContent=annotation.note;
    info.append(note);
  }
  if (hasGap(group)) {
    const warning=document.createElement('small');
    warning.className='gap';
    warning.textContent='Možná chybí řezy';
    info.append(warning);
  }
  let middle=Math.floor(count/2), sample;
  for (const item of group) {
    if (middle<item.image.frames) { sample={item,frame:middle}; break; }
    middle-=item.image.frames;
  }
  entries.set(button,{technical,sample,first:group[0],text:searchable([image.studyLabel,kind,image.seriesLabel,annotation?.title,annotation?.note,...meta].join(' '))});
  if (!image.report && image.kind!=='sbi' && sample) {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=0;
    canvas.setAttribute('aria-hidden','true');
    button.append(canvas);
    observer.observe(canvas);
  }
  button.append(info);
  return button;
}

export function highlight(item) {
  for (const [button,entry] of entries) button.setAttribute('aria-pressed',String(entry.first===item));
}

export function filterList() {
  get('filters').hidden=!entries.size;
  if (!entries.size) { query.value=''; hide.checked=false; }
  const terms=searchable(query.value.trim()).split(/\s+/);
  let count=0;
  for (const [button,entry] of entries) {
    button.hidden=(hide.checked && entry.technical) || !terms.every(term=>entry.text.includes(term));
    if (!button.hidden) count++;
  }
  for (const study of get('studies').children) {
    study.hidden=!study.querySelector('.series:not([hidden])');
  }
  get('matches').textContent='Série: '+count+' z '+entries.size;
  get('reset-filter').hidden=!query.value && !hide.checked;
}
query.oninput=hide.onchange=filterList;
get('reset-filter').onclick=()=>{ query.value=''; hide.checked=false; filterList(); };
