import {validTransfer,drawTransfer} from './transfer.js';
import {colorModes,colorScale,drawColorLegend,withColorLegend} from './color-scale.js';
import { boneLevel, faces, visibleFaces } from './guide3.js';
import { geometry } from './geometry.js';
import { decodeFrame } from './decoder.js';
import { supportsCT } from './tones.js';
import { layout, insert, sampleLimit, averageSbi } from './volume.js';
import { downloadBlob, saveCanvasPng } from './download.js';
import { exportName } from './export-name.js';
import { overviewRect, panLimit } from './camera3.js';

const get = id => document.getElementById(id);
const dialog = get('volume'), canvas = get('projection'), info = get('volume-info');
const sliders = ['threshold','opacity','zoom3','x0','x1','y0','y1','z0','z1'];
const defaults = [boneLevel,55,100,0,100,0,100,0,100];
let session;

function release() {
  session?.abort();
  session = null;
  canvas.width = 0;
  canvas.hidden = true;
  get('volume-controls').disabled = get('guide3').disabled = true;
  get('cube3').style.display = 'none';
  get('map3').width = 255;
  get('hint3').textContent = get('level3').textContent = '';
  get('download-stl').disabled = get('download-glb').disabled = true;
  get('download-3d-png').disabled = true;
  get('navigator3').hidden = true;
  get('renderer3').textContent='';get('color-legend3').hidden=true;
}
dialog.onclose = release;
get('close-volume').onclick = () => dialog.close();

export async function openVolume(items, settings, profile, editor, startSurface = false) {
  release();
  const make=get('make-mask'), overlay=get('overlay3');
  make.disabled=true;
  overlay.parentElement.hidden=true;
  get('mask-note').textContent='';
  get('grid3').textContent = '';
  get('volume-title').textContent = '3D · Série';
  dialog.showModal();
  const controller = session = new AbortController();
  const { signal } = controller;
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal });
  const image = items[0].image;
  const ct = supportsCT(image);
  const resolution = { low: 320, balanced: 512, high: 720 }[profile];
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
    const mask=editor.existing(grid);
    overlay.checked=!!mask;
    const limit=sampleLimit(grid.axes,profile);
    const full=grid.axes.every(a=>a.length<=limit);
    for (const option of get('mode3').querySelectorAll('option[value$="-mask"]')) option.disabled=!mask;
    const allowed=full && image.kind!=='sbiCT';
    get('mask-note').textContent=!full ? 'Maska vyžaduje plné rozlišení. Zkuste vyšší profil výkonu.' :
      !allowed ? 'Pro experimentální SBI nelze masku vytvořit.' : 'Převezme výběr před vyhlazením. Neuložené úpravy zmizí při obnovení stránky.';
    const worker = new Worker(new URL('./volume-worker.js', import.meta.url), { type: 'module' });
    let timer, resizeTimer, observer, id = 0, yaw, pitch, panX=0, panY=0, panMode=false,
      ready = false, complete = false, dragging = false;
    const stage=get('stage3'), nav=get('nav-map3');
    const aspect=()=>{ const r=stage.getBoundingClientRect(); return r.width/Math.max(1,r.height); };
    signal.onabort = () => {
      clearTimeout(timer);clearTimeout(resizeTimer);observer?.disconnect();
      worker.postMessage({dispose:true});
      // A busy CPU mesher cannot receive dispose until it finishes.
      setTimeout(()=>worker.terminate(),250);
    };
    worker.onerror = failed;
    const values = () => sliders.map(key => get(key).valueAsNumber);
    const palette = get('palette');
    const mode = get('mode3'), smooth = get('smooth3'), upper = get('upper3'), clean = get('clean3');
    let seed = null, point = null, guide, sent, shown, stale = false, gpuActive = false;
    const cube=get('cube3'), orient=get('orient3'), direction=get('direction3');
    const threshold=get('threshold');
    direction.replaceChildren(new Option('Natočit…',''));
    faces.forEach(([label],i)=>direction.add(new Option(['Zprava','Zleva','Zepředu','Zezadu','Od hlavy','Od nohou'][i],i)));
    function turn(i) {
      [,yaw,pitch]=faces[i];
      direction.value='';
      refresh();
    }
    on(direction,'change',()=>{ if (direction.value) turn(+direction.value); });
    on(cube,'click',e=>{ if (e.target.dataset.face) turn(+e.target.dataset.face); });
    function drawCube() {
      cube.style.display=shown && orient.checked ? 'block' : 'none';
      if (!shown || !orient.checked) return;
      cube.replaceChildren();
      for (const {i,label,x,y,z,points} of visibleFaces(shown.yaw,shown.pitch)) {
        const node=tag=>document.createElementNS('http://www.w3.org/2000/svg',tag);
        const group=node('g'), face=node('polygon'), text=node('text'), title=node('title');
        face.setAttribute('points',points.map(p=>p.join(',')).join(' '));
        face.setAttribute('fill', ['#23485c','#175d59','#493e63'][i>>1]);
        face.dataset.face=i;
        title.textContent=label;
        group.append(title,face);
        if (z< -0.39) {
          text.setAttribute('x',x);
          text.setAttribute('y',y);
          text.textContent=label;
          group.append(text);
        }
        cube.append(group);
      }
    }
    on(orient,'change',drawCube);
    function drawNavigator() {
      if (!shown) return;
      const rect=overviewRect(shown);
      for (const key of ['x','y','width','height']) get('nav-rect3').setAttribute(key,rect[key]*128);
    }
    function setPanMode(value) {
      panMode=value;
      get('pan3').setAttribute('aria-pressed',String(value));
      get('rotate3').setAttribute('aria-pressed',String(!value));
      canvas.style.cursor=value?'move':'grab';
    }
    on(get('pan3'),'click',()=>setPanMode(true));
    on(get('rotate3'),'click',()=>setPanMode(false));
    setPanMode(false);
    function moveCamera(x,y) { panX=panLimit(x); panY=panLimit(y); point=null; refresh(); }
    const nudge=(x,y)=>moveCamera(panX+x*0.1/(get('zoom3').valueAsNumber/100),panY+y*0.1/(get('zoom3').valueAsNumber/100));
    for (const [name,x,y] of [['left',-1,0],['right',1,0],['up',0,-1],['down',0,1]])
      on(get('pan-'+name+'3'),'click',()=>nudge(x,y));
    on(get('fit3'),'click',()=>{ get('zoom3').value=100; moveCamera(0,0); });
    let navStart;
    on(nav,'pointerdown',e=>{
      if (e.button!==0 || !ready || !shown) return;
      e.preventDefault(); nav.focus(); nav.setPointerCapture(e.pointerId);
      const bounds=nav.getBoundingClientRect(), x=(e.clientX-bounds.left)/bounds.width, y=(e.clientY-bounds.top)/bounds.height;
      const rect=overviewRect(shown);
      if (!(x>=rect.x && x<=rect.x+rect.width && y>=rect.y && y<=rect.y+rect.height)) moveCamera(x-0.5,y-0.5);
      navStart={x:e.clientX,y:e.clientY,panX,panY,width:bounds.width,height:bounds.height};
      dragging=true;
    });
    on(nav,'pointermove',e=>{
      if (!navStart || !nav.hasPointerCapture(e.pointerId)) return;
      moveCamera(navStart.panX+(e.clientX-navStart.x)/navStart.width,navStart.panY+(e.clientY-navStart.y)/navStart.height);
    });
    on(nav,'pointerup',e=>{
      if (!navStart || Math.hypot(e.clientX-navStart.x,e.clientY-navStart.y)>3) return;
      const bounds=nav.getBoundingClientRect();
      moveCamera((e.clientX-bounds.left)/bounds.width-0.5,(e.clientY-bounds.top)/bounds.height-0.5);
    });
    on(nav,'lostpointercapture',()=>{navStart=null;dragging=false;refresh();});
    on(nav,'keydown',e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (!delta) return; e.preventDefault(); nudge(...delta);
    });
    const results=new Map();
    let costs, limit3, activeKey;
    const guideKey=view=>JSON.stringify([view.crop,view.surface,view.surface && view.upper,
      view.surface && view.clean,view.surface && view.smooth]);
    function paintGuide() {
      const ctx=get('map3').getContext('2d');
      ctx.clearRect(0,0,255,3);
      guide?.forEach((v,i)=>{
        const exact=results.get(activeKey)?.get(i);
        const code=exact===0 ? 0 : exact>0 && !v ? 2 : v;
        ctx.fillStyle=['#627589','#ff8584','#ffce70','#56dec1',null,null,'#8db6ff'][code];
        ctx.fillRect(i,0,1,3);
        if (exact==='complex' || (exact==null && costs && costs[i]>=limit3*0.95)) {
          ctx.fillStyle='#ef9cfa';
          ctx.fillRect(i,0,1,exact==='complex' ? 3 : 1);
        }
      });
      hint();
    }
    function hint() {
      const t=threshold.valueAsNumber;
      get('level3').textContent=t;
      const exact=results.get(activeKey)?.get(t);
      const label=['Spíš prázdné','Málo dat nebo útržky','Přechod',ct ? 'Hustší struktury' : 'Spíš souvislé',
        'Riziko limitu','Blízko limitu','I méně husté tkáně'];
      let message=guide ? label[guide[t]] : 'Počítám odhad…';
      if (costs && costs[t]>=limit3*0.95) message+=' · Riziko limitu';
      if (costs && guide && costs[t]) message+=' · ≈ '+Math.round(costs[t]).toLocaleString('cs-CZ')+' △';
      if (exact==='complex') message='Překročen limit povrchu';
      else if (exact===0) message='Prázdný povrch';
      else if (exact>0) {
        const extra=guide && guide[t] ? label[guide[t]]+' · ' : '';
        message=extra+'Sestaveno · '+exact.toLocaleString('cs-CZ')+' △';
      }
      get('hint3').textContent=message;
    }
    const comparing=()=>mode.value.endsWith('-mask');
    const surface = () => mode.value === 'surface' || comparing();
    get('bone3').hidden = !ct;
    get('mix3').hidden = !ct;
    get('dense3').textContent=ct ? '● hustší struktury' : '● souvislé';
    function modelSettings() {
      if (comparing()) return {surface:true, fromMask:true, smooth:mode.value==='smooth-mask'?2:0, upper:255, clean:false};
      return { surface: surface(), smooth: smooth.valueAsNumber, upper: upper.valueAsNumber, clean: clean.checked };
    }
    const transfer=()=>get('transfer-enabled3').checked?[0,1,2,3,4].map(i=>get('transfer-'+i).valueAsNumber):null;
    function restore(state) {
      get('transfer-enabled3').checked=validTransfer(state?.transfer);
      for(let i=0;i<5;i++)get('transfer-'+i).value=validTransfer(state?.transfer)?state.transfer[i]:0;
      mode.value = state?.surface ? 'surface' : 'volume';
      get('color-mode3').value=colorModes.includes(state?.colorMode)?state.colorMode:'none';
      smooth.value = state?.smooth ?? 1;
      upper.value = state?.upper ?? 255;
      clean.checked = state?.clean ?? true;
      point = seed = null;
      yaw = state?.yaw ?? 0.35;
      pitch = state?.pitch ?? -0.15;
      panX = panLimit(state?.panX); panY = panLimit(state?.panY);
      palette.value = state?.color ?? (ct ? 'ivory' : 'ice');
      sliders.forEach((key,i) => { get(key).value = state?.values?.[i] ?? (i === 0 && !ct ? 55 : defaults[i]); });
      refresh();
    }
    function send(side, next) {
      const [threshold, opacity, zoom, ...crop] = values();
      const view = { transfer:surface()?null:transfer(), colorMode:get('color-mode3').value, backend:get('backend3').value, overlay: overlay.checked, ct, yaw, pitch, panX, panY, aspect:aspect(), threshold, opacity, zoom: zoom/100, crop, color: palette.value, ...modelSettings(), point, seed };
      if (view.fromMask) {
        view.seed=view.point=null;
        view.threshold=127;
      }
      sent = view;
      point = null;
      worker.postMessage({ next, view, side, overview:side===resolution, id: ++id }, next ? [next.data.buffer, ...(next.mask ? [next.mask.buffer] : [])] : []);
    }
    // Finish one fast preview during continuous dragging. Only the newest
    // pending camera position matters. A new volume replaces any old work.
    let previewBusy = false, pending = false;
    on(make,'click',()=>{
      if (make.disabled || !dialog.open || !editor.replace()) return;
      make.disabled=true;
      info.textContent='Připravuji masku…';
      worker.postMessage({capture:true,id:++id,view:{...shown,seed}});
    });
    for (const [format,button] of [['stl',get('download-stl')],['glb',get('download-glb')]]) {
      on(button,'click',()=>{
        if (button.disabled || stale || !shown?.surface || !complete) return;
        button.disabled=true;
        info.textContent='Připravuji soubor modelu…';
        worker.postMessage({exportModel:format,id});
      });
    }
    on(get('download-3d-png'),'click',async()=>{
      try { await saveCanvasPng(withColorLegend(canvas,shown?.colorMode,shown?.transfer),exportName(items,'pohled-3d','png'));
        info.textContent='Aktuální 3D pohled stažen jako PNG.';
      } catch { info.textContent='Obrázek nelze uložit.'; }
    });
    function refresh(next) {
      make.disabled=true;
      get('download-stl').disabled = get('download-glb').disabled = true;
      overlay.parentElement.hidden=!mask || surface();
      clearTimeout(timer);
      get('guide3').hidden=comparing();
      get('save3').disabled=comparing();
      get('volume-title').textContent=comparing() ? '3D · Vrstva '+get('active-layer').selectedOptions[0].textContent+' · '+mode.selectedOptions[0].textContent : surface() ? '3D · Povrch' : '3D · Objem';
      get('risk3').hidden=!surface();
      const nextKey=guideKey({crop:values().slice(3),...modelSettings()});
      if (next) results.clear();
      if (next || activeKey!==nextKey) {
        activeKey=nextKey;
        guide=costs=null;
        paintGuide();
      } else hint();
      get('surface-options').hidden = !surface() || comparing();
      get('backend3').parentElement.hidden=false;get('color-mode3').parentElement.hidden=false;
      get('transfer3').hidden=surface();get('transfer-fields3').hidden=!get('transfer-enabled3').checked;
      for(let i=0;i<5;i++)get('transfer-'+i).nextElementSibling.value=get('transfer-'+i).value+' %';
      if(transfer())drawTransfer(get('transfer-graph3'),transfer());
      palette.disabled=!!colorScale(get('color-mode3').value);
      get('opacity').parentElement.hidden = surface();
      get('all3').disabled = seed == null;
      for (const field of [smooth,upper]) field.nextElementSibling.value = field.value;
      for (const key of sliders) get(key).nextElementSibling.value = get(key).value;
      if (!ready) return;
      if (previewBusy && !next) {
        pending = true;
        return;
      }
      previewBusy = true;
      pending = false;
      if (surface()) info.textContent = 'Vykresluji povrch…';
      send(gpuActive ? (surface()?resolution:Math.min(resolution,256)) : surface()?256:144, next);
    }
    worker.onmessage = ({ data }) => {
      if (signal.aborted || data.id !== id) return;
      if (!dialog.open) return;
      if (data.exportModel || data.exportError) {
        if (data.blob) {
          downloadBlob(data.blob,exportName(items,'model-3d',data.exportModel));
          info.textContent='Model stažen do počítače.';
        } else info.textContent='Model nelze uložit. Zkuste menší výřez.';
        if (shown?.surface && !stale && complete && image.kind!=='sbiCT')
          get('download-stl').disabled = get('download-glb').disabled = false;
        return;
      }
      if (data.maskError) {
        info.textContent='Masku nelze vytvořit. Zkontrolujte výběr a volnou paměť.';
        make.disabled=false;
        return;
      }
      if (data.mask) {
        dialog.close();
        editor.accept(grid,data.mask);
        return;
      }
      if (data.guide) {
        if (guideKey(sent)!==activeKey) return;
        guide=data.guide;
        costs=data.costs;
        limit3=data.triangleLimit;
        paintGuide();
        return;
      }
      if (sent.surface && !sent.fromMask && sent.seed==null && !sent.point && (data.error==='complex' || data.triangles!=null)) {
        const key=guideKey(sent);
        if (!results.has(key)) {
          if (results.size>=12) results.delete(results.keys().next().value);
          results.set(key,new Map());
        }
        results.get(key).set(sent.threshold,data.error || data.triangles);
        if (key===activeKey) paintGuide();
      }
      if (pending) { previewBusy=false; return refresh(); }
      if (data.error || data.triangles===0) {
        previewBusy = false;
        get('download-stl').disabled = get('download-glb').disabled = true;
        if (data.error==='empty' && data.side!==resolution && complete && !dragging) {
          timer=setTimeout(()=>send(resolution),160);
          return;
        }
        stale=true;
        const reason={
          complex:'Povrch je příliš složitý. V Ořezu zkuste Středních 50 %, menší výřez nebo jiný práh.',
          surface:'Povrch nelze sestavit. Zkuste menší výřez.',
          volume:'Objem nelze vykreslit. Zkuste úsporný profil.',
          empty:'Objem není vidět. Snižte práh nebo upravte ořez a zvětšení.',
        }[data.error] || 'Prázdný povrch. Snižte práh či vyhlazení nebo upravte horní mez a ořez.';
        if (sent.fromMask || shown?.fromMask) {
          canvas.hidden=true;
          shown=null;
          info.textContent=data.triangles===0?'Vrstva je v tomto výřezu prázdná. Zkontrolujte výběr vrstvy a vyhlazení.':reason;
          return;
        }
        info.textContent=reason+(shown ? ' Zůstává poslední náhled ('+(shown.surface?'povrch':'objem')+', práh '+shown.threshold+').' : '');
        return;
      }
      if (data.triangles != null) {
        if (!sent.fromMask) seed = data.seed;
        get('all3').disabled = seed == null;
      }
      shown=sent;
      const legend=get('color-legend3');legend.hidden=!colorScale(shown.colorMode);if(!legend.hidden)drawColorLegend(legend,shown.colorMode);
      gpuActive=data.backend==='gpu';
      get('renderer3').textContent=data.backend==='gpu'?'GPU · WebGL2':data.fallback?'CPU · GPU není dostupné nebo data překročila jeho limity':'CPU';
      stale=false;
      drawCube();
      canvas.width = data.width;
      canvas.height = data.height;
      canvas.getContext('2d').putImageData(new ImageData(data.rgba, data.width, data.height), 0, 0);
      if (data.overview) {
        get('overview3').getContext('2d').putImageData(new ImageData(data.overview,128,128),0,0);
        get('navigator3').hidden=false;
      }
      drawNavigator();
      canvas.hidden = false;
      get('download-3d-png').disabled = false;
      previewBusy = false;
      if (!complete) return;
      if (data.side === resolution) {
        if (surface()) {
          if (image.kind!=='sbiCT') get('download-stl').disabled = get('download-glb').disabled = false;
          if (sent.fromMask) {
            info.textContent=(sent.smooth?'Vyhlazeno ve dvou průchodech':'Bez vyhlazení')+' · '+data.triangles.toLocaleString('cs-CZ')+' trojúhelníků · Původní maska se nemění.';
            return;
          }
          make.disabled=!allowed;
          info.textContent = (seed == null ? 'Povrch' : 'Vybraná část') + ' · ' +
            data.triangles.toLocaleString('cs-CZ') + ' trojúhelníků · Otáčet / Posouvat mění práci tažením. V režimu Otáčet kliknutím vybíráte.';
          return;
        }
        info.textContent = data.empty ? 'V tomto záběru není objem vidět. Posuňte záběr v náhledu nebo zvolte Přizpůsobit pohled; případně snižte práh nebo vypněte Vlastní průhlednost.' :
          '3D · ' + data.width+' × '+data.height + ' px · Tažením otáčíte; Posouvat nebo Shift + tažení posouvá pohled.';
      } else if (!dragging) {
        info.textContent = 'Zpřesňuji náhled…';
        timer = setTimeout(() => send(resolution), 160);
      }
    };
    restore({surface:startSurface});
    on(dialog, 'input', event => {
      if ([orient,direction].includes(event.target)) return;
      const i = sliders.indexOf(event.target.id);
      if (event.target === get('slot')) return;
      if (i === 0 || i >= 3 || event.target === upper || event.target === clean) seed = point = null;
      if (event.target === upper) get('threshold').value = Math.min(get('threshold').valueAsNumber, upper.valueAsNumber-1);
      else upper.value = Math.max(upper.valueAsNumber, get('threshold').valueAsNumber+1);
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
      if (panMode || e.shiftKey) {
        nudge(e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,e.key==='ArrowUp'?-1:e.key==='ArrowDown'?1:0);
        return;
      }
      if (e.key === 'ArrowLeft') yaw -= 0.1;
      if (e.key === 'ArrowRight') yaw += 0.1;
      if (e.key === 'ArrowUp') pitch = Math.max(-Math.PI/2, pitch-0.1);
      if (e.key === 'ArrowDown') pitch = Math.min(Math.PI/2, pitch+0.1);
      refresh();
    });
    on(get('bone3'), 'click', () => {
      mode.value = 'surface';
      get('threshold').value = boneLevel;
      upper.value = 255;
      smooth.value = 1;
      clean.checked = true;
      palette.value = 'ivory';
      seed = point = null;
      refresh();
    });
    on(get('all3'), 'click', () => { seed = point = null; refresh(); });
    let last, start, movingCamera;
    on(canvas, 'pointerdown', e => {
      if (e.button!==0) return;
      canvas.setPointerCapture(e.pointerId);
      start = last = e;
      movingCamera=panMode || e.shiftKey;
      dragging = true;
    });
    on(canvas, 'pointermove', e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      if (movingCamera) {
        const bounds=canvas.getBoundingClientRect(), scale=Math.min(bounds.width,bounds.height)*get('zoom3').valueAsNumber/100;
        panX=panLimit(panX-(e.clientX-last.clientX)/scale);
        panY=panLimit(panY-(e.clientY-last.clientY)/scale);
      } else {
        yaw += (e.clientX-last.clientX)*0.012;
        pitch = Math.max(-Math.PI/2, Math.min(Math.PI/2, pitch+(e.clientY-last.clientY)*0.012));
      }
      last = e;
      refresh();
    });
    on(canvas, 'pointerup', e => {
      if (movingCamera || stale || comparing() || !surface() || !complete || !start || Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>3) return;
      const rect = canvas.getBoundingClientRect();
      point = [(e.clientX-rect.left)/rect.width, (e.clientY-rect.top)/rect.height];
    });
    on(canvas, 'lostpointercapture', () => { dragging = false; refresh(); });
    on(canvas, 'wheel', e => {
      if (e.ctrlKey) return;
      e.preventDefault();
      get('zoom3').value = get('zoom3').valueAsNumber - Math.sign(e.deltaY)*10;
      refresh();
    });
    function cropTo(margin) {
      seed=point=null;
      sliders.slice(3).forEach((key,i)=>{ get(key).value=i%2 ? 100-margin : margin; });
      refresh();
    }
    on(get('center-crop'),'click',()=>cropTo(25));
    on(get('full-crop'),'click',()=>cropTo(0));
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
        localStorage.setItem(slot(), JSON.stringify({ transfer:transfer(), colorMode:get('color-mode3').value, yaw, pitch, panX, panY, color: palette.value, values: values(), ...modelSettings() }));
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
    let lastAspect=aspect();
    observer=new ResizeObserver(()=>{
      const nextAspect=aspect();
      if (Math.abs(nextAspect-lastAspect)<0.001) return;
      lastAspect=nextAspect;
      clearTimeout(resizeTimer);
      resizeTimer=setTimeout(()=>{if (ready && !signal.aborted) refresh();},100);
    });
    observer.observe(stage);
    const low = ct ? -1000 : settings.center-settings.width/2;
    const width = ct ? 2500 : settings.width;

    const Raw = image.signed ? Int16Array : Uint16Array;
    for (const cap of limit > 56 ? [56,limit] : [limit]) {
      const { size, map, extent } = layout(grid.axes, cap);
      const native = cap === limit;
      const data = new (native ? Raw : Uint8ClampedArray)(size[0]*size[1]*size[2]);
      get('grid3').textContent = (native && size.every((n,i) => n === grid.axes[i].length)
        ? 'Plné rozlišení' : 'Zmenšený náhled') + ' · ' + size.join(' × ') + (grid.oblique ? ' · Šikmé řezy, orientace je přibližná.' : '');
      let count = 0;
      const average = native && image.kind === 'sbiCT' && size.some((n,i) => n < grid.axes[i].length);
      const total = average ? grid.sorted.length : map[2].length;
      const read = index => {
        info.textContent = (ready ? 'Zpřesňuji objem' : 'Načítám náhled') + ' · ' + (++count) + ' / ' + total;
        return decodeFrame({ item: grid.sorted[index], frame: 0 });
      };
      if (average) {
        const dimensions = [image.columns,image.rows,grid.sorted.length];
        if (!await averageSbi(data,map,dimensions,async index => {
          const frame = await read(index);
          return signal.aborted ? null : frame.bytes;
        })) return;
      } else {
        for (const { index, offset } of map[2]) {
          const frame = await read(index);
          if (signal.aborted) return;
          insert(data, map, frame, offset, low, width);
        }
      }
      seed = point = null;
      ready = true;
      complete = cap === limit;
      get('volume-controls').disabled = get('guide3').disabled = false;
      const selected=mask?.sample(size);
      if (selected) for (let i=0;i<selected.length;i++) selected[i]=selected[i]===mask.label?255:0;
      refresh({ data, mask:selected, size, extent, gain: native ? image.slope*255/width : 1,
        bias: native ? (image.intercept-low)*255/width : 0 });
    }
  } catch { failed(); }
}
