import { geometry, plane, tintPlane } from './geometry.js';
import { decodeFrame } from './decoder.js';
import { renderDicom } from './dicom.js';
import { saveCanvasPng } from './download.js';
import { exportName } from './export-name.js';
import { planeExportRect } from './plane-export.js';

const views = [
  ['Příčná', [0,1,2], 'P → L · vpředu ↓ vzadu'],
  ['Čelní', [0,2,1], 'P → L · hlava ↓ nohy'],
  ['Boční', [1,2,0], 'vpředu → vzadu · hlava ↓ nohy'],
];
const dialog = document.getElementById('planes');
const message = document.getElementById('plane-info');
const panels = document.getElementById('panels');
const overlay = document.getElementById('mpr-mask');
const download = document.getElementById('download-mpr-png');
let generation = 0;
dialog.onclose = () => {
  generation++;
  download.disabled=true;
  download.onclick=null;
  overlay.onchange=null;
  panels.replaceChildren();
};
document.getElementById('close-planes').onclick = () => dialog.close();

export async function openPlanes(items, selected, settings, profile, editor) {
  download.disabled=true;
  download.onclick=null;
  overlay.parentElement.hidden=true;
  const request = ++generation;
  dialog.showModal();
  panels.replaceChildren();
  let grid;
  try {
    grid = geometry(items, { low: 64, balanced: 128, high: 256 }[profile]);
  } catch (error) {
    message.textContent = error.message;
    return;
  }
  const { axes, sorted, bytes } = grid;
  const image = sorted[0].image;
  const mask = editor.existing(grid);
  overlay.checked=!!mask?.visible;
  try {
    const raw = new Uint8Array(bytes);
    for (let i = 0; i < sorted.length; i++) {
      message.textContent = 'Sestavuji objem · ' + (i+1) + ' / ' + sorted.length;
      const frame = await decodeFrame({ item: sorted[i], frame: 0 });
      if (request !== generation || !dialog.open) return;
      if (frame.bytes.length !== bytes / sorted.length) throw new Error();
      raw.set(frame.bytes, i * frame.bytes.length);
    }
    const volume = image.bitsAllocated === 8 ? raw : new Uint16Array(raw.buffer);
    const cursor = axes.map(a => a.source === 2
      ? (a.step > 0 ? sorted.indexOf(selected) : sorted.length - 1 - sorted.indexOf(selected))
      : Math.floor(a.length / 2));
    message.textContent = axes.map(a => a.length).join(' × ') + ' · ' +
      axes.map(a => Number(a.mm.toFixed(3))).join(' × ') + ' mm/voxel · ' +
      (grid.oblique ? 'Šikmá série, názvy rovin jsou přibližné. ' : '') +
      'Kliknutím nebo tažením posunete kříž, kolečkem měníte řez.';
    let pending = false;
    function update() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        if (request === generation && dialog.open) draws.forEach(draw => draw());
      });
    }
    overlay.parentElement.hidden=!mask;
    overlay.onchange=update;
    const draws = views.map(([title, order, orientation]) => {
      const [x,y,z] = order;
      const [a,b,c] = order.map(i => axes[i]);
      const panel = document.createElement('section');
      const heading = document.createElement('strong');
      const box = document.createElement('div');
      const canvas = document.createElement('canvas');
      const legend = document.createElement('small');
      legend.textContent = orientation;
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = 0;
      slider.max = c.length-1;
      slider.setAttribute('aria-label', title + ' rovina');
      slider.oninput = () => { cursor[z] = slider.valueAsNumber; update(); };
      box.append(canvas);
      panel.append(heading, box, slider, legend);
      panels.append(panel);
      canvas.style.aspectRatio = (a.mm*a.length) + ' / ' + (b.mm*b.length);
      canvas.style.width = 'min(100%, ' + (100*a.mm*a.length/(b.mm*b.length)) + 'cqh)';
      const clamp = (v, axis) => Math.max(0, Math.min(axis.length-1, Math.floor(v)));
      function point(event) {
        const rect = canvas.getBoundingClientRect();
        cursor[x] = clamp((event.clientX - rect.left)*a.length/rect.width, a);
        cursor[y] = clamp((event.clientY - rect.top)*b.length/rect.height, b);
        update();
      }
      canvas.onpointerdown = event => {
        if (event.button !== 0) return;
        canvas.setPointerCapture(event.pointerId);
        point(event);
      };
      canvas.onpointermove = event => { if (canvas.hasPointerCapture(event.pointerId)) point(event); };
      box.onwheel = event => {
        if (event.ctrlKey || !event.deltaY) return;
        event.preventDefault();
        cursor[z] = clamp(cursor[z]+Math.sign(event.deltaY), c);
        update();
      };
      return () => {
        slider.value = cursor[z];
        heading.textContent = title + ' · ' + (cursor[z]+1) + ' / ' + c.length;
        const data = plane(volume, grid, cursor, order);
        renderDicom(canvas, { ...image, bytes: data, pixelOffset: 0, columns: a.length, rows: b.length }, settings);
        const context = canvas.getContext('2d');
        if (mask && overlay.checked) {
          const pixels=context.getImageData(0,0,a.length,b.length);
          tintPlane(pixels.data,mask.data,mask.label,axes,cursor,order);
          context.putImageData(pixels,0,0);
        }
        context.fillStyle = 'rgba(80,240,207,.75)';
        context.fillRect(cursor[x], 0, 1, b.length);
        context.fillRect(0, cursor[y], a.length, 1);
      };
    });
    draws.forEach(draw => draw());
    download.disabled=false;
    download.onclick=async()=>{
      try {
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if (request!==generation || !dialog.open) return;
        const cards=[...panels.querySelectorAll('section')];
        const gap=20, top=42, bottom=36, box=512;
        const width=cards.length*box+gap*(cards.length+1);
        const height=box+top+bottom;
        const output=document.createElement('canvas');
        output.width=width;
        output.height=height;
        const ctx=output.getContext('2d');
        ctx.fillStyle='#101b26';
        ctx.fillRect(0,0,width,height);
        ctx.fillStyle='#eef5f8';
        ctx.font='600 16px system-ui, sans-serif';
        let x=gap;
        for (const [i,card] of cards.entries()) {
          const source=card.querySelector('canvas');
          const rect=planeExportRect(axes,views[i][1],box);
          ctx.fillText(card.querySelector('strong').textContent,x,27);
          ctx.drawImage(source,x+rect.x,top+rect.y,rect.width,rect.height);
          ctx.fillText(card.querySelector('small').textContent,x,height-12);
          x+=box+gap;
        }
        await saveCanvasPng(output,exportName(items,'tri-rezy','png'));
        message.textContent='Aktuální tři řezy staženy jako PNG.';
      } catch { message.textContent='Obrázek nelze uložit.'; }
    };
  } catch {
    if (request !== generation) return;
    panels.replaceChildren();
    message.textContent = 'Objem se nepodařilo sestavit. Ověřte dostupnost všech řezů a volnou paměť.';
  }
}
