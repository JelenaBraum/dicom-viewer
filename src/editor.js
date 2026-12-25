import { draftControls } from './drafts.js';
import { foreground, labels } from './layers.js';
import { pixelValue } from './dicom.js';
import { createMask } from './mask.js';

export function maskEditor(viewport, jump) {
  const get = id => document.getElementById(id);
  const panel=get('editor'), layer=get('mask-layer'), visible=get('see-mask');
  const box=layer.parentElement;
  let mask, item, pointer, paint, group, frame, marker, worker;
  const layerChoice=get('active-layer'), note=get('edit-note');
  const active=()=>Number(layerChoice.value);
  const colors={255:[255,65,148],2:[28,218,244],3:[255,190,38]};
  const replace=()=>!mask || confirm('Nahradit otevřenou pracovní masku včetně neuložených úprav?');
  const drafts=draftControls(()=>mask,accept,replace);
  function accept(grid,data) {
    mask=createMask(grid,data);
    layerChoice.value='255';
    visible.checked=true;
    tool('move-mask');
    drafts(group);
    panel.scrollIntoView({block:'nearest'});
  }
  function stopSelection() {
    worker?.terminate();
    worker=null;
    marker=null;
    note.textContent='';
  }
  function selectPoint(pos) {
    const [x,y]=pos;
    const label=active();
    const split=get('split-mask').getAttribute('aria-pressed')==='true';
    const point=split?mask.index(item,x,y):x+y*mask.w;
    if (split && mask.data[point]!==label) {
      note.textContent='Klikněte dovnitř aktivní vrstvy.';
      return;
    }
    if (marker==null) {
      marker=point;
      note.textContent=split?'Klikněte do druhé části na témže řezu.':'Klikněte na pozadí na témže řezu.';
      return;
    }
    if (split) {
      const destination=labels.find(v=>v && v!==label && !mask.data.includes(v));
      if (!destination || marker===point) {
        note.textContent=destination?'Zvolte jiný bod.':'Pro rozdělení potřebujete prázdnou vrstvu.';
        return;
      }
      const fail=()=>{ tool('move-mask'); note.textContent='Rozdělení se nezdařilo. Maska zůstala stejná.'; };
      try {
        worker=new Worker(new URL('./split-worker.js',import.meta.url),{type:'module'});
        const task=worker;
        task.onerror=()=>{ if (task===worker) fail(); };
        task.onmessage=({data})=>{
          if (worker!==task) return;
          if (!data) return fail();
          mask.applySplit(item,data);
          tool('move-mask');
          note.textContent='Druhá část je ve vrstvě '+labels.indexOf(destination)+'. Zkontrolujte hranici na dalších řezech.';
        };
        const pixels=mask.data.slice();
        task.postMessage({pixels,size:mask.size,a:marker,b:point,label,destination},[pixels.buffer]);
        note.textContent='Rozděluji celý objem… Změnou nástroje nebo řezu výpočet zrušíte.';
      } catch { fail(); }
    } else {
      const pixels=mask.slice(item);
      const values=Float32Array.from({length:pixels.length},(_,i)=>pixelValue(frame,i));
      if (!foreground(pixels,mask.w,values,marker,point,label)) {
        marker=null;
        note.textContent='Vyberte znovu popředí a odlišné pozadí mimo jiné vrstvy.';
        return;
      }
      mask.applySlice(item,pixels);
      tool('move-mask');
      note.textContent='Výběr na tomto řezu můžete opravit štětcem nebo gumou.';
    }
  }
  function end() {
    paint=null;
    pointer=null;
  }
  function tool(id) {
    end();
    stopSelection();
    if (id==='split-mask') note.textContent='Klikněte do první části aktivní vrstvy. Druhý bod určí část pro novou vrstvu.';
    if (id==='mr-seeds') note.textContent='Klikněte na popředí. Výběr nahradí aktivní vrstvu na tomto řezu.';
    for (const key of ['move-mask','brush','erase','split-mask','mr-seeds']) get(key).setAttribute('aria-pressed',String(key===id));
    box.classList.toggle('editing',id!=='move-mask');
    if (id!=='move-mask') visible.checked=true;
    update();
  }
  function update() {
    panel.hidden=!mask?.slices.has(item);
    layer.hidden=panel.hidden || !visible.checked;
    if (panel.hidden) {
      layer.width=0;
      box.classList.remove('editing');
      return;
    }
    get('mr-seeds').hidden=!['MR','NIfTI'].includes(item.image.modality);
    get('undo').disabled=!mask.undo.length;
    get('redo').disabled=!mask.redo.length;
    if (layer.hidden) return;
    const selected=active();
    const pixels=mask.slice(item);
    const ctx=layer.getContext('2d');
    if (layer.width!==mask.w || layer.height!==mask.h) {
      layer.width=mask.w;
      layer.height=mask.h;
    }
    const image=ctx.createImageData(mask.w,mask.h);
    for (let i=0;i<pixels.length;i++) if (pixels[i]) {
      const color=colors[pixels[i]];
      image.data[i*4]=color[0];
      image.data[i*4+1]=color[1];
      image.data[i*4+2]=color[2];
      image.data[i*4+3]=pixels[i]===selected?145:80;
    }
    ctx.putImageData(image,0,0);
  }
  function show(next,series,image) {
    if (item!==next) {
      end();
      if (worker || marker!=null) tool('move-mask');
    }
    item=next;
    group=series;
    frame=image;
    drafts(group);
    if (!mask?.slices.has(item)) tool('move-mask');
    else update();
  }
  function clear() {
    mask=null;
    drafts(group);
    tool('move-mask');
  }
  function history(back) {
    end();
    tool('move-mask');
    const target=back ? mask.back() : mask.forward();
    visible.checked=true;
    if (target && target!==item) jump(target);
    else update();
  }
  get('undo').onclick=()=>history(true);
  get('redo').onclick=()=>history(false);
  get('drop-mask').onclick=()=>{ if (confirm('Zavřít masku a zahodit neuložené úpravy? Uložená kopie a snímky zůstanou.')) clear(); };
  visible.onchange=()=>tool('move-mask');
  layerChoice.onchange=()=>tool('move-mask');
  for (const key of ['move-mask','brush','erase','split-mask','mr-seeds']) get(key).onclick=()=>tool(key);
  get('radius').oninput=()=>{ get('radius-value').value=get('radius').value; };
  function move(e) {
    if (!paint || pointer!==e.pointerId) return;
    e.stopImmediatePropagation();
    const pos=viewport.pixel(e);
    if (!pos) return;
    paint(pos);
    update();
  }
  box.addEventListener('pointerdown', e=>{
    if (panel.hidden || !box.classList.contains('editing') || e.button!==0) return;
    e.stopImmediatePropagation();
    if (paint || worker || !viewport.pixel(e)) return;
    if (get('split-mask').getAttribute('aria-pressed')==='true' || get('mr-seeds').getAttribute('aria-pressed')==='true') {
      selectPoint(viewport.pixel(e));
      return;
    }
    box.setPointerCapture(e.pointerId);
    pointer=e.pointerId;
    paint=mask.stroke(item,get('radius').valueAsNumber,get('brush').getAttribute('aria-pressed')==='true'?active():0,active());
    move(e);
  },true);
  box.addEventListener('pointermove',move,true);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    box.addEventListener(type,e=>{ if (e.pointerId===pointer) end(); },true);
  }
  return {
    show,
    remove(items) { if (!items || items.some(it=>mask?.slices.has(it))) clear(); },
    existing:grid=>mask?.matches(grid) ? {sample:dims=>mask.sample(dims),label:active(),data:mask.data,visible:visible.checked} : null,
    replace,accept,
  };
}
