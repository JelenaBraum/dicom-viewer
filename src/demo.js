// Stylized phantom. Each material has illustrative CT, T1 and T2 values.
const air = [-1000,0,0], fat = [-90,850,560], muscle = [50,410,240];
const bone = [980,35,25], marrow = [175,720,420], fluid = [5,90,980];
const brain = [36,560,490], white = [27,685,360], lung = [-710,60,75];
const blood = [70,320,640], skin = [15,280,185], dark = [-220,110,110];

const hair = [-440,22,18], clip = [135,15,12], enamel = [1250,10,8];
const materials = [air, fat, muscle, bone, marrow, fluid, brain, white, lung, blood, skin, dark,
  hair, clip, enamel];

// Side projection of the same volume. Colour is illustrative and never enters the scans.
function portrait(slices, size) {
  const depth = new Uint8Array(size*size);
  const rgba = new Uint8ClampedArray(depth.length*4);
  const palette = new Map([
    [hair,[255,253,244]], [clip,[238,47,38]], [enamel,[255,238,194]],
    [dark,[43,32,40]], [skin,[186,123,110]],
  ]);
  for (let z=1; z<slices.length; z++) {
    for (let i=0; i<depth.length; i++) if (slices[z][i]) depth[i] = z;
  }
  for (let i=0; i<depth.length; i++) {
    const z = depth[i];
    if (!z) continue;
    const material = materials[slices[z][i]];
    const dx = (depth[i+2]-depth[i-2])/4, dy = (depth[i+2*size]-depth[i-2*size])/4;
    const diffuse = (0.8+0.38*dx+0.46*dy)/Math.hypot(dx,dy,1);
    const x = i%size, y = Math.floor(i/size);
    const spots = Math.sin(x*0.22+y*0.28)+Math.cos(x*0.31-y*0.09)+Math.sin(y*0.52+x*0.11);
    const mottling = material===muscle || material===fat || material===skin ? 0.07*spots : 0;
    const light = 0.45+0.62*Math.max(0,diffuse)+mottling;
    const rgb = palette.get(material) ?? [193,142,125];
    for (let c=0;c<3;c++) rgba[4*i+c] = rgb[c]*light;
    rgba[4*i+3] = 255;
  }
  return { size, rgba };
}

export function toy() {
  const size = 240;
  const slices = Array.from({ length: 109 }, () => new Uint8Array(size * size));
  function oval(cx, cy, cz, a, b, c, level, angle = 0) {
    const id = materials.indexOf(level);
    const cos = Math.cos(angle), sin = Math.sin(angle), r = Math.max(a, b);
    for (let y = cy-r; y <= cy+r; y++) {
      for (let x = cx-r; x <= cx+r; x++) {
        const u = x-cx, v = y-cy;
        const q = ((u*cos+v*sin)/a)**2 + ((v*cos-u*sin)/b)**2;
        if (q > 1) continue;
        const reach = Math.floor(c*Math.sqrt(1-q));
        for (let z = -reach; z <= reach; z++) {
          slices[54+cz+z][y*size+x] = id;
        }
      }
    }
  }
  // Tapered chains follow the joints and curves of a standing dog in profile.
  function chain(level, points) {
    for (let i=1;i<points.length;i++) {
      const [x,y,z,r] = points[i-1], [xx,yy,zz,rr] = points[i];
      const n = Math.ceil(Math.hypot(xx-x,yy-y,zz-z));
      for (let j=0;j<=n;j++) {
        const t = j/n, radius = Math.max(1,Math.round(r+(rr-r)*t));
        oval(Math.round(x+(xx-x)*t),Math.round(y+(yy-y)*t),Math.round(z+(zz-z)*t),
          radius,radius,radius,level);
      }
    }
  }
  const tail = [[52,98,0,6],[34,112,0,4],[25,137,0,3],[20,163,0,2],[9,180,0,1]];
  chain(skin, tail);
  chain(bone, tail.slice(0,4).map(([x,y,z])=>[x,y,z,1]));
  oval(86,105,0,48,22,18,fat,0.07);
  oval(121,113,0,40,33,25,fat,0.16);
  oval(86,105,0,46,20,16,muscle,0.07);
  oval(121,113,0,38,31,23,muscle,0.16);
  chain(muscle,[[139,105,0,20],[159,79,0,14],[175,56,0,13]]);
  oval(82,109,0,25,14,13,fat);
  oval(97,115,0,12,16,14,blood,0.37);
  oval(69,113,0,8,7,9,fluid);
  for (const side of [-1,1]) {
    oval(81,100,side*8,9,5,4,brain);
    oval(124,111,side*10,22,21,10,lung);
    oval(56,102,side*9,13,8,4,bone,0.35);
    for(let i=0;i<9;i++) {
      const x=103+i*5, h=1-((i-4)/9)**2;
      const rib=[];
      for(let k=0;k<=20;k++) {
        const a=k*Math.PI/20;
        rib.push([x-6*Math.sin(a),112-27*h*Math.cos(a),side*21*h*Math.sin(a),1]);
      }
      chain(bone,rib);
    }
  }
  oval(129,123,3,11,13,9,blood,-0.5);
  chain(bone,[[108,137,0,1],[142,137,0,2]]);
  for(let i=0;i<16;i++) {
    const x=48+7*i;
    oval(x,Math.round(86+0.0015*(x-114)**2),0,3,4,4,bone);
    oval(x,Math.round(86+0.0015*(x-114)**2),0,2,2,2,white);
  }
  chain(bone,[[151,88,0,3],[176,55,0,3]]);
  for(const side of [-1,1]) {
    const z=side*17, d=side*8;
    const hind=[[56,104,z,16],[70,139,z,10],[46+d,173,z,5],[42+d,205,z,3],[46+d,214,z,4]];
    const fore=[[140,105,z,11],[132,145,z,7],[139+d,190,z,4],[139+d,207,z,3],[144+d,214,z,4]];
    for (const limb of [hind,fore]) {
      chain(muscle,limb);
      chain(bone,limb.map(([x,y,z],i)=>[x,y,z,i<2?3:2]));
      chain(marrow,limb.map(([x,y,z])=>[x,y,z,1]));
      const x=limb.at(-1)[0];
      oval(x+3,215,z,9,5,6,skin);
      for(const dz of [-4,0,4]) {
        oval(x+9,217,z+dz,5,3,2,muscle);
        oval(x+8,217,z+dz,4,1,1,bone);
        oval(x+13,218,z+dz,2,1,1,dark);
      }
    }
  }
  // Slim muzzle and skull. The thin ears slope away from the crown.
  for(const side of [-1,1]) {
    const z=side*12;
    chain(skin, [[171,43,z,8],[154,32,z+side*5,9],[138,16,z+side*9,1]]);
    oval(155,30,z+side*10,17,5,5,skin,0.69);
  }
  oval(181,50,0,25,22,21,fat,0.25);
  oval(181,50,0,23,20,19,muscle,0.25);
  oval(180,48,0,20,17,17,bone,0.22);
  oval(180,48,0,17,14,14,fluid,0.22);
  for(const side of [-1,1]) {
    oval(180,48,side*6,16,13,7,brain,0.22);
    oval(181,48,side*5,11,8,5,white,0.22);
    oval(179,47,side*3,6,3,2,fluid,0.22);
  }
  chain(dark,[[193,65,0,9],[217,76,0,5]]);
  chain(skin,[[191,68,0,8],[212,81,0,4]]);
  chain(bone,[[191,68,0,3],[212,80,0,2]]);
  chain(muscle,[[196,56,0,13],[219,66,0,7]]);
  chain(bone,[[196,56,0,8],[219,66,0,4]]);
  oval(222,65,0,7,5,8,dark,0.3);
  for(const side of [-1,1]) {
    oval(207,60,side*3,12,2,2,air,0.42);
    const z=side*15;
    oval(196,51,z,8,7,6,skin);
    oval(196,51,z,6,5,5,fluid);
    oval(196,51,z+side*5,6,2,2,dark,-0.13);
    oval(198,50,z+side*7,1,1,1,hair);
    oval(195,47,z+side*4,9,3,3,skin,0.16);
    oval(195,55,z+side*3,8,2,3,skin,-0.11);
    for(let k=0;k<3;k++) {
      oval(184-k*4,48+k*4,side*20,2,6,2,skin,0.4);
      oval(163-k*4,75+k*5,side*12,2,9,2,skin,-0.86);
    }
    for(const [x,y,h,a] of [[201,71,4,-0.6],[206,72,3,0.1],[212,74,5,0.5],[217,74,3,-0.3]]) {
      oval(x,y,side*7,1,h,2,enamel,a);
    }
  }
  for(const bend of [-16,-4,12]) {
    chain(hair,[[180,32,0,1],[180,22,0,1],[180+Math.round(bend/2),8,0,1],
      [180+bend,6,0,1],[180+bend+Math.sign(bend)*3,10,0,1]]);
  }
  oval(180,25,0,6,5,4,clip);
  oval(185,25,0,2,3,4,dark);
  for(const x of [178,182]) for(const y of [23,27]) oval(x,y,4,1,1,1,dark);
  oval(207,191,0,10,10,10,bone);

  const series = ['Kostra a orgány', 'T1 · tuk', 'T2 · tekutiny'];
  const items = series.flatMap((seriesLabel, channel) => slices.map((labels,i) => {
    const pixels = new Int16Array(labels.length);
    for (let j = 0; j < labels.length; j++) pixels[j] = materials[labels[j]][channel];
    return {
    key: 'demo-' + channel + '-' + i, file: new Blob([pixels]), size: pixels.byteLength, persisted: false,
    image: {
      studyId: 'toy', seriesId: 'toy-' + channel, studyLabel: 'Fifinka · umělý model', seriesLabel,
      instanceNumber: i+1, modality: channel ? 'MR' : 'CT', rescaleType: channel ? undefined : 'HU', frames: 1, rows: size, columns: size,
      bitsAllocated: 16, bitsStored: 16, signed: true, photometric: 'MONOCHROME2',
      slope: 1, intercept: 0, pixelOffset: 0, windowCenter: channel ? 500 : 280, windowWidth: channel ? 1000 : 1550,
      spatial: { source: true, reference: 'toy', spacing: [1,1], interval: 1, phase: [],
        orientation: [1,0,0,0,0,-1], position: [-120,54-i,120] },
    },
    };
  }));
  return { items, portrait: portrait(slices, size) };
}
