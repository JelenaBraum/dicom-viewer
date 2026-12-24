// Stylized phantom. Each material has illustrative CT, T1 and T2 values.
const air = [-1000,0,0], fat = [-90,850,560], muscle = [50,410,240];
const bone = [980,35,25], marrow = [175,720,420], fluid = [5,90,980];
const brain = [36,560,490], white = [27,685,360], lung = [-710,60,75];
const blood = [70,320,640], skin = [15,280,185], dark = [-220,110,110];

export function toy() {
  const size = 192;
  const materials = [air, fat, muscle, bone, marrow, fluid, brain, white, lung, blood, skin, dark];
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
          slices[54+cz+z][(96+y)*size+96+x] = id;
        }
      }
    }
  }
  // Back to front along z. Nested shells share the same grid in every series.
  for (let i=0; i<=32; i++) {
    const t = i/32;
    oval(25+Math.round(40*t),60-Math.round(33*t*t),-10+Math.round(9*t),8,8,9,fat);
  }
  for (let i=0; i<=8; i++) {
    const t = i/8;
    oval(25+5*i,60-Math.round(33*t*t),-10+Math.round(9*t),3,4,3,bone);
  }
  oval(0,43,-5,36,39,30,fat);
  oval(0,43,-5,32,36,26,muscle);
  oval(0,42,-3,27,32,21,fat);
  oval(0,46,-2,23,9,15,blood);
  oval(0,61,1,9,11,10,fluid);
  for (const s of [-1,1]) {
    oval(15*s,29,-4,10,15,14,lung);
    oval(15*s,52,-10,6,9,6,brain);
    oval(15*s,52,-10,3,5,3,fluid);
    oval(17*s,64,-6,12,12,8,bone);
    oval(17*s,64,-5,9,8,7,muscle);
    for (let y=18; y<=39; y+=5) {
      // Paired ribs curving from the spine around the lungs.
      for (let k=0; k<=48; k++) {
        const a = k*Math.PI/48;
        oval(s*Math.round(27*Math.sin(a)), y+Math.round(3*Math.sin(a)), -4-Math.round(19*Math.cos(a)),2,1,2,bone);
      }
    }
  }
  oval(-3,34,6,9,10,8,blood);
  oval(0,30,16,3,13,2,bone);
  for (let y=8; y<=68; y+=6) {
    oval(0,y,-23,6,3,5,bone);
    oval(0,y,-23,2,3,2,white);
    oval(0,y,-27,2,2,3,bone);
  }
  for (const s of [-1,1]) {
    for (const [x,y,z,a,b,c] of [[28,62,-4,17,17,20],[18,51,17,10,28,10]]) {
      oval(s*x,y,z,a,b,c,fat);
      oval(s*x,y,z,a-2,b-2,c-2,muscle);
      oval(s*x,y,z,4,b-3,4,bone);
      oval(s*x,y,z,2,b-6,2,marrow);
      oval(s*x,77,z,13,9,12,fat);
      for (const d of [-6,0,6]) oval(s*x+d,78,z,2,6,3,bone);
    }
    // One folded ear and one sticking up, visible even in the middle slice.
    if (s < 0) {
      oval(-51,-26,-4,18,35,16,fat,0.27);
      oval(-55,-22,3,10,24,10,skin,0.27);
    } else {
      oval(42,-59,-2,15,34,13,fat,0.55);
      oval(44,-62,3,9,24,9,skin,0.55);
    }
  }
  oval(0,-26,0,49,49,36,fat);
  oval(0,-26,0,45,45,33,muscle);
  oval(0,-30,-3,40,39,30,bone);
  oval(0,-30,-3,36,35,26,fluid);
  for (const s of [-1,1]) {
    oval(s*16,-30,-4,18,32,24,brain);
    oval(s*15,-31,-4,12,23,18,white);
    oval(s*7,-31,-4,3,12,9,fluid,s*0.18);
    oval(s*23,-47,22,9,3,8,dark,s < 0 ? 0.4 : -0.12);
    oval(s*20,-31,22,11,12,13,skin);
    oval(s*20,-31,23,9,10,12,fluid);
    oval(s*20,-31,32,6,7,4,dark);
    oval(s*19-2,-33,34,2,2,2,fat);
  }
  oval(0,5,20,14,11,21,dark);
  oval(0,10,20,8,9,21,muscle);
  for (const s of [-1,1]) {
    oval(s*10,-6,19,17,14,23,fat);
    oval(s*10,-6,19,12,9,15,bone);
    oval(s*10,-6,19,9,6,14,air);
    for (const dx of [5,11,17]) oval(s*dx,3,29,2,4,3,bone);
  }
  oval(0,-13,36,11,7,10,dark);
  for (const s of [-1,1]) oval(s*5,-13,42,2,2,4,air);
  // Crooked jaw, a protruding canine and tufts along the crown.
  oval(2,7,9,19,8,12,bone,-0.16);
  oval(2,7,10,15,5,10,muscle,-0.16);
  oval(-14,2,17,3,10,5,bone,-0.23);
  oval(12,5,19,3,6,5,bone,0.22);
  for (const [x,y,a] of [[-12,-75,-0.55],[-3,-78,-0.21],[6,-75,0.37]]) {
    oval(x,y,0,4,13,6,skin,a);
  }
  oval(-68,64,0,10,10,10,bone);

  const series = ['Kostra a orgány', 'T1 · tuk', 'T2 · tekutiny'];
  return series.flatMap((seriesLabel, channel) => slices.map((labels,i) => {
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
        orientation: [1,0,0,0,0,-1], position: [-96,54-i,96] },
    },
    };
  }));
}
