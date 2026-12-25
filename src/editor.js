import { createMask } from './mask.js';

export function maskEditor(viewport, jump) {
  const get = id => document.getElementById(id);
  const panel=get('editor'), layer=get('mask-layer'), visible=get('see-mask');
  const box=layer.parentElement;
  let mask, item, pointer, paint;
  function end() {
    paint=null;
    pointer=null;
  }
  function tool(id) {
    end();
    for (const key of ['move-mask','brush','erase']) get(key).setAttribute('aria-pressed',String(key===id));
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
    get('undo').disabled=!mask.undo.length;
    get('redo').disabled=!mask.redo.length;
    if (layer.hidden) return;
    const pixels=mask.slice(item);
    const ctx=layer.getContext('2d');
    if (layer.width!==mask.w || layer.height!==mask.h) {
      layer.width=mask.w;
      layer.height=mask.h;
    }
    const image=ctx.createImageData(mask.w,mask.h);
    for (let i=0;i<pixels.length;i++) if (pixels[i]) {
      image.data[i*4]=255;
      image.data[i*4+1]=65;
      image.data[i*4+2]=148;
      image.data[i*4+3]=130;
    }
    ctx.putImageData(image,0,0);
  }
  function show(next) {
    if (item!==next) end();
    item=next;
    if (!mask?.slices.has(item)) tool('move-mask');
    else update();
  }
  function clear() {
    mask=null;
    tool('move-mask');
  }
  function history(back) {
    end();
    const target=back ? mask.back() : mask.forward();
    visible.checked=true;
    if (target && target!==item) jump(target);
    else update();
  }
  get('undo').onclick=()=>history(true);
  get('redo').onclick=()=>history(false);
  get('drop-mask').onclick=()=>{ if (confirm('Zahodit masku a všechny její úpravy? Původní snímky zůstanou.')) clear(); };
  visible.onchange=()=>tool('move-mask');
  for (const key of ['move-mask','brush','erase']) get(key).onclick=()=>tool(key);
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
    if (paint || !viewport.pixel(e)) return;
    box.setPointerCapture(e.pointerId);
    pointer=e.pointerId;
    paint=mask.stroke(item,get('radius').valueAsNumber,get('brush').getAttribute('aria-pressed')==='true'?255:0);
    move(e);
  },true);
  box.addEventListener('pointermove',move,true);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    box.addEventListener(type,e=>{ if (e.pointerId===pointer) end(); },true);
  }
  return {
    show,
    remove(items) { if (!items || items.some(it=>mask?.slices.has(it))) clear(); },
    existing:grid=>mask?.matches(grid) ? mask : null,
    replace:()=>!mask || confirm('Nahradit dosavadní masku včetně úprav? V této kartě lze mít jednu masku.'),
    accept(grid,data) {
      mask=createMask(grid,data);
      visible.checked=true;
      tool('move-mask');
      panel.scrollIntoView({block:'nearest'});
    },
  };
}
