// Synthetic toy and calibration ball. One voxel per millimetre, arbitrary intensities.
export function toy() {
  const size = 192;
  const slices = Array.from({ length: 109 }, () => new Int16Array(size * size).fill(-1000));
  function oval(cx, cy, cz, a, b, c, level, angle = 0) {
    const cos = Math.cos(angle), sin = Math.sin(angle), r = Math.max(a, b);
    for (let y = cy-r; y <= cy+r; y++) {
      for (let x = cx-r; x <= cx+r; x++) {
        const u = x-cx, v = y-cy;
        const q = ((u*cos+v*sin)/a)**2 + ((v*cos-u*sin)/b)**2;
        if (q > 1) continue;
        const reach = Math.floor(c*Math.sqrt(1-q));
        for (let z = -reach; z <= reach; z++) {
          slices[54+cz+z][(96+y)*size+96+x] = level - 110*(q+(z/c)**2);
        }
      }
    }
  }
  for (let i=0; i<=32; i++) {
    const t = i/32;
    oval(25+Math.round(40*t),60-Math.round(33*t*t),-10+Math.round(9*t),8,8,9,180);
  }
  oval(0,43,-5,36,39,30,310);
  oval(0,53,7,21,28,21,830);
  for (const s of [-1,1]) {
    oval(28*s,62,-4,17,17,20,190);
    oval(17*s,59,12,11,23,17,470);
    oval(18*s,76,15,14,9,19,900);
    for (const j of [-1,1]) oval(18*s+5*j,80,11,1,4,14,260);
    oval(s*48,-30,-4,19,38,19,-190,s*0.34);
    oval(s*52,-26,5,11,25,11,-440,s*0.34);
  }
  oval(0,22,2,34,8,29,-260);
  oval(0,29,17,8,9,20,1100);
  oval(0,29,18,3,3,20,160);
  oval(0,-26,0,49,49,36,525);
  oval(0,-48,2,12,26,34,890);
  oval(-21,-32,7,19,22,27,10,-0.18);
  for (const s of [-1,1]) {
    oval(s*20,-31,17,9,10,20,1000);
    oval(s*19,-30,19,6,8,21,-470);
    oval(s*19-2,-33,20,2,2,22,1120);
    oval(s*23,-47,14,7,2,17,-260,s*0.18);
  }
  oval(0,5,20,14,11,21,-680);
  oval(0,10,20,8,9,21,90);
  oval(0,8,20,1,6,21,-260);
  for (const s of [-1,1]) {
    oval(s*10,-6,19,17,14,23,930);
    for (const [dx,dy] of [[10,-7],[16,-3],[18,-10]]) oval(s*dx,dy,18,1,1,23,60);
  }
  oval(0,-13,22,11,7,25,-365);
  oval(-3,-15,22,3,1,25,880);
  oval(-68,64,0,10,10,10,1150);
  return slices.map((pixels,i) => ({
    key: 'demo-' + i, file: new Blob([pixels]), size: pixels.byteLength, persisted: false,
    image: {
      studyId: 'toy', seriesId: 'toy', studyLabel: 'Fifinka · model hračky', seriesLabel: 'Řezy',
      instanceNumber: i+1, modality: 'CT', frames: 1, rows: size, columns: size,
      bitsAllocated: 16, bitsStored: 16, signed: true, photometric: 'MONOCHROME2',
      slope: 1, intercept: 0, pixelOffset: 0, windowCenter: 75, windowWidth: 2150,
      spatial: { source: true, reference: 'toy', spacing: [1,1], interval: 1, phase: [],
        orientation: [1,0,0,0,0,-1], position: [-96,54-i,96] },
    },
  }));
}
