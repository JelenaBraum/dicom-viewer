import { geometry } from './geometry.js';
import { loadRecord, writeDraft } from './storage.js';
import { signature } from './layers.js';

// Transfer a snapshot, never the editable buffer. The user can keep browsing
// while the worker packs it. Always terminate, including on startup failure.
async function convert(operation,pixels,size) {
  const worker=new Worker(new URL('./split-worker.js',import.meta.url),{type:'module'});
  try {
    return await new Promise((resolve,reject)=>{
      worker.onerror=worker.onmessageerror=()=>reject(new Error());
      worker.onmessage=({data})=>data ? resolve(data) : reject(new Error());
      worker.postMessage({operation,pixels,size},[pixels.buffer]);
    });
  } finally { worker.terminate(); }
}

export function draftControls(working,accept,replace) {
  const get=id=>document.getElementById(id);
  const save=get('save-mask'), load=get('load-mask'), remove=get('delete-mask'), start=get('start-mr');
  const message=get('draft-note');
  let group, pending=false;
  function refresh(next) {
    if (group!==next) message.textContent='';
    group=next;
    const mask=working();
    const saved=group?.find(it=>it.draftId);
    const active=mask && group?.length===mask.slices.size && group.every(it=>mask.slices.has(it));
    save.hidden=!active || !group.every(it=>it.persisted);
    load.hidden=remove.hidden=!saved;
    start.hidden=active || !['MR','NIfTI'].includes(group?.[0]?.image.modality) ||
      (group[0].image.kind==='nifti' && (!group[0].image.spatial || group.length<3));
    start.textContent=group?.[0]?.image.kind==='nifti'?'Nová maska':'Nová maska MR';
    for (const button of [save,load,remove,start]) button.disabled=pending;
  }
  async function run(action) {
    if (pending || !group) return;
    const source=group, mask=working();
    pending=true;
    refresh(group);
    const note=text=>{ if (source===group) message.textContent=text; };
    try {
      const anchor=source.find(it=>it.draftId);
      if (action===remove) {
        if (!confirm('Smazat uloženou masku této série? Snímky i případná otevřená pracovní kopie zůstanou.')) return;
        await writeDraft(anchor,null);
        note('Uložená maska smazána.');
        return;
      }
      const grid=geometry(source,1024);
      const n=grid.axes.reduce((p,a)=>p*a.length,1);
      const first=grid.sorted[0];
      if (n>56*1024**2 || (anchor && anchor!==first)) throw new Error();
      if (action===save) {
        if (!mask?.matches(grid) || !source.every(it=>it.persisted)) throw new Error();
        if (anchor && !confirm('Přepsat dříve uloženou masku této série?')) return;
        const id=crypto.getRandomValues(new Uint32Array(4)).join('-');
        note('Ukládám stav při kliknutí…');
        const packed=await convert('pack',mask.data.slice());
        const draft={id,version:1,geometry:signature(grid),blob:new Blob([packed])};
        await writeDraft(first,draft);
        note('Kopie vrstev uložena v tomto prohlížeči.');
        return;
      }
      let data;
      if (action===load) {
        const {draft}=await loadRecord(first);
        if (!draft || draft.id!==first.draftId || draft.version!==1 || draft.geometry!==signature(grid) ||
            draft.blob.size!==Math.ceil(n/4)) throw new Error();
        data=await convert('unpack',new Uint8Array(await draft.blob.arrayBuffer()),n);
      } else data=new Uint8Array(n);
      if (source!==group || mask!==working() || !replace()) return;
      accept(grid,data);
      note(action===load?'Načtena uložená maska.':'Zvolte Popředí a pozadí nebo Štětec.');
    } catch {
      note(action===start?'Zvolte pravidelnou sérii MR nebo NIfTI do 56 Mi voxelů.':
        'Operace se nezdařila. Ověřte volné místo, shodu série a změny v jiných kartách.');
    } finally { pending=false; refresh(group); }
  }
  for (const button of [save,load,remove,start]) button.onclick=()=>run(button);
  return refresh;
}
