// DICOM PS3.3 C.7.6.5. Frame Time Vector starts with a zero increment.
export function cineTiming(ds, frames) {
  if (frames < 2) return;
  const pointer = ds.elements.x00280009;
  const tag = pointer && pointer.length === 4 && ds.uint16('x00280009') === 0x18
    ? ds.uint16('x00280009',1) : null;
  const valid = ms => Number.isFinite(ms) && ms > 0 && ms <= 3600000;
  if ((!pointer || tag === 0x1065) && frames <= 65536 && ds.elements.x00181065?.length <= 1048576) {
    const parts = ds.string('x00181065')?.split('\\');
    if (parts?.length === frames && parts[0].trim() && Number(parts[0]) === 0) {
      const ms = parts.slice(1).map(Number);
      if (ms.every(valid)) return ms;
    }
  }
  if (!pointer || tag === 0x1063) {
    const ms = Number(ds.string('x00181063'));
    if (valid(ms)) return ms;
  }
}

export function frameDelay(image, frame) {
  const ms = Array.isArray(image.timing) ? image.timing[frame] : image.timing;
  return ms > 0 && ms <= 3600000 ? ms : 125;
}

export function describe(image) {
  const type = image.spatial?.phase?.[8] || '';
  if (image.report) return ['Zpráva o dávce záření',true];
  if (/LOCALIZER|SCOUT/.test(type)) return ['Zaměřovací snímek',true];
  if (image.kind === 'sbi') return ['SBI · podklady',true];
  if (image.kind === 'sbiCT') return ['SBI · experimentální CT',true];
  if (image.frames > 1) return ['Vícesnímkový záznam',false];
  if (image.kind === 'mpr') return ['Rekonstrukce',false];
  const axes = image.spatial?.orientation;
  if (axes?.length === 6 && axes.every(Number.isFinite)) {
    const [a,b,c,d,e,f] = axes;
    const axis = [b*f-c*e,c*d-a*f,a*e-b*d].findIndex(x => Math.abs(x) > 0.98);
    if (axis >= 0) return [['Boční řezy','Čelní řezy','Příčné řezy'][axis],false];
  }
  return [{CT:'Výpočetní tomografie', MR:'Magnetická rezonance', US:'Ultrazvuk',
    CR:'Rentgen', DX:'Rentgen', MG:'Mamografie', PT:'Pozitronová tomografie'}[image.modality] || 'Obrazová série',false];
}

// Flag potential gaps only within one spatially consistent stack. Instance
// numbers alone can skip values when phases are interleaved.
export function hasGap(group) {
  const first = group[0].image, s = first.spatial, v = s?.orientation;
  if (!['CT','MR'].includes(first.modality) || group.length<2 || !s?.reference ||
      v?.length!==6 || !v.every(Number.isFinite)) return false;
  const [a,b,c,d,e,f] = v, normal=[b*f-c*e,c*d-a*f,a*e-b*d];
  const positions=[];
  for (const {image} of group) {
    const t=image.spatial;
    if (image.frames!==1 || t?.reference!==s.reference || t.position?.length!==3 ||
        !t.position.every(Number.isFinite) || t.orientation?.length!==6 ||
        !v.every((x,i)=>Math.abs(x-t.orientation[i])<0.0001)) return false;
    positions.push(normal.reduce((sum,n,i)=>sum+n*t.position[i],0));
  }
  positions.sort((x,y)=>x-y);
  const gaps=positions.slice(1).map((p,i)=>p-positions[i]).sort((x,y)=>x-y);
  const step=Math.abs(s.interval) || (gaps.length>1 ? gaps[Math.floor((gaps.length-1)/2)] : 0);
  return step>0 && gaps[0]>0.001 && gaps.at(-1)>1.5*step;
}

export const searchable = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
