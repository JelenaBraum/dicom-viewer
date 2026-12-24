// Stylized phantom. Each material has illustrative CT, T1 and T2 values.
const air = [-1000,0,0], fat = [-90,850,560], muscle = [50,410,240];
const bone = [980,35,25], marrow = [175,720,420], fluid = [5,90,980];
const brain = [36,560,490], white = [27,685,360], lung = [-710,60,75];
const blood = [70,320,640], skin = [15,280,185], dark = [-220,110,110];

const hair = [-440,22,18], clip = [135,15,12], enamel = [1250,10,8];
const materials = [air, fat, muscle, bone, marrow, fluid, brain, white, lung, blood, skin, dark,
  hair, clip, enamel];

// Coordinates are in quarter-size portrait pixels. Depth is estimated, not observed.
// 1.5 mm in plane, 2.4 mm between sections. Positive z faces the viewer.
export function toy(reference) {
  const size = 300, height = 328, step = 1.6;
  const slices = Array.from({length:109}, () => new Uint8Array(size*height));
  function oval(cx,cy,cz,a,b,c,material,angle=0) {
    const cos=Math.cos(angle), sin=Math.sin(angle), id=materials.indexOf(material);
    const rx=Math.ceil(Math.hypot(a*cos,b*sin)), ry=Math.ceil(Math.hypot(a*sin,b*cos));
    for(let y=Math.max(0,Math.floor(cy-ry)); y<=Math.min(height-1,cy+ry); y++) {
      for(let x=Math.max(0,Math.floor(cx-rx)); x<=Math.min(size-1,cx+rx); x++) {
        const u=x-cx,v=y-cy;
        const q=((u*cos+v*sin)/a)**2+((v*cos-u*sin)/b)**2;
        if(q>1) continue;
        const h=c*Math.sqrt(1-q);
        const first=Math.max(0,54+Math.ceil((cz-h)/step));
        const last=Math.min(108,54+Math.floor((cz+h)/step));
        for(let i=first;i<=last;i++) slices[i][y*size+x]=id;
      }
    }
  }
  function path(m,points) {
    for(let i=1;i<points.length;i++) {
      const [x,y,z,r]=points[i-1], [xx,yy,zz,rr]=points[i];
      const n=Math.max(1,Math.ceil(Math.hypot(xx-x,yy-y,zz-z)/Math.max(1,Math.min(r,rr)*0.55)));
      for(let j=0;j<=n;j++) {
        const t=j/n, radius=r+(rr-r)*t;
        oval(x+(xx-x)*t,y+(yy-y)*t,z+(zz-z)*t,radius,radius,radius,m);
      }
    }
  }
  const line=(m,p,r)=>path(m,p.map(([x,y,z])=>[x,y,z,r]));
  // Lumbar waist, rib cage, neck and pelvis.
  oval(93,135,-25,41,31,31,fat,-0.13);
  oval(118,148,-12,49,31,30,fat,0.31);
  oval(151,168,4,46,41,37,fat,0.28);
  oval(93,135,-25,38,28,28,muscle,-0.13);
  oval(118,148,-12,46,28,27,muscle,0.31);
  oval(151,168,4,43,38,34,muscle,0.28);
  path(muscle,[[166,156,10,31],[176,129,20,23],[188,105,29,21]]);
  const tail=[[63,138,-30,6],[48,155,-35,4],[41,174,-34,3],[43,199,-31,2.7],
    [40,214,-29,2],[31,229,-28,1.4],[20,237,-26,1]];
  path(skin,tail);
  line(bone,tail.slice(0,6),1);
  // Abdomen. Stomach and bowel have distinct walls, contents and gas pockets.
  oval(111,148,-13,28,20,23,fat,0.3);
  oval(94,149,-21,10,7,9,fluid);
  oval(117,154,-23,14,9,7,blood,0.55);
  oval(117,154,-23,12,7,5,fluid,0.55);
  oval(118,151,-23,9,3,4,air,0.55);
  oval(110,157,-29,14,3,5,blood,0.5);
  for(let i=0;i<5;i++) {
    const coil=[[97+i*4,145,-9,3],[105+i*4,157,-6,3],[107+i*4,160,-13,3]];
    path(muscle,coil);
    line(i%2?air:fluid,coil,1.4);
  }
  for(const s of [-1,1]) {
    const x=s>0?116:106, z=s>0?0:-26;
    oval(x,138,z,9,5,5,blood,0.24);
    oval(x,138,z,6,3,3,brain,0.24);
    line(fluid,[[x,138,z],[104,142,z],[94,149,-21]],1);
    oval(131,164,1+s*10,12,22,12,blood,-0.38);
    oval(149,158,5+s*15,18,24,12,lung,-0.26);
    oval(165,160,8+s*14,12,18,10,lung,0.36);
  }
  oval(158,178,1,13,16,12,muscle,-0.48);
  for(const s of [-1,1]) {
    oval(158+s*5,180,1,4,9,6,blood,-0.44);
    oval(158+s*5,169,1,5,4,5,blood);
  }
  const windpipe=[[198,119,35],[187,132,26],[174,149,14],[157,155,4]];
  line(skin,windpipe,3.8);
  line(air,windpipe,2.5);
  for(const s of [-1,1]) line(air,[[157,155,4],[151,158,5+s*13],[144,166,4+s*17]],1.5);
  line(blood,[[159,170,0],[159,148,1],[142,140,-4],[114,131,-13],[92,129,-21]],2.2);
  // Articulated limb chains, near and far sides at separate depths.
  const limbs=[
    [[73,136,-7,19],[70,177,-5,13],[46,232,-2,7],[44,246,-1,5],[42,280,2,6]],
    [[95,137,-46,16],[114,178,-48,11],[87,227,-51,6],[88,240,-51,5],[95,270,-50,5]],
    [[147,165,29,16],[126,208,29,10],[131,271,31,7],[130,283,31,6],[131,304,33,7]],
    [[185,166,-14,12],[178,207,-17,9],[177,261,-16,6],[177,275,-16,5],[181,296,-15,6]],
  ];
  for(const [i,p] of limbs.entries()) {
    path(muscle,p);
    const [x,y,z]=p.at(-1);
    oval(x+4,y+4,z,10,6,8,skin,0.3);
    for(let j=1;j<p.length;j++) {
      const a=p[j-1], b=p[j], r=j===1?3.5:2.3;
      line(bone,[a,b],r);
      line(marrow,[a,b],r*0.45);
      oval(...b.slice(0,3),r+1,r+1,r+1,bone);
      if(j===2) line(bone,[a,[b[0]+(i<2?3:-3),b[1],b[2]]],1.2);
    }
    for(let k=0;k<4;k++) {
      const tip=[x+3+k*3,y+10-Math.abs(k-1.5),z-6+4*k];
      line(skin,[[x+2,y+4,z],tip],2.7);
      line(bone,[[x,y,z],tip],1.2);
      oval(tip[0]+1,tip[1]+1,tip[2],1.4,2,1.2,dark,-0.5);
    }
    const [u,v,w]=p[0];
    if(i<2) oval(u+8,v-5,w,13,5,3,bone,-0.45);
    else oval(u-4,v-14,w,6,18,3,bone,-0.35);
  }
  // Seven cervical, thirteen thoracic, seven lumbar and three sacral segments.
  function vertebra(x,y,z,r) {
    oval(x,y,z,r,r*1.35,r*1.5,bone);
    oval(x,y-1,z,r,1.2,1.4,white);
    oval(x,y+2,z,r*0.65,1,1.6,marrow);
  }
  for(let i=0;i<10;i++) vertebra(71+i*5,122+0.6*i,-29+i*1.8,2.6);
  for(let i=0;i<13;i++) {
    const x=121+3.45*i, y=128+0.37*i, z=-11+i*1.7;
    const h=0.68+0.32*Math.sin(i*Math.PI/12);
    for(const s of [-1,1]) {
      const rib=[];
      for(let k=0;k<=24;k++) {
        const a=k*Math.PI/24;
        rib.push([x-7*Math.sin(a)+13*k/24,y+31*h*(1-Math.cos(a)),z+s*29*h*Math.sin(a)]);
      }
      line(bone,rib,1.15);
    }
    vertebra(x,y,z,1.9);
  }
  line(bone,[[134,171,-10],[149,192,-3],[166,188,5],[176,175,10]],2);
  for(let i=0;i<7;i++) vertebra(166+i*3.6,131-i*5,11+i*2.7,3.1);
  // Pelvic ring and sacroiliac joints.
  for(const [x,z] of [[73,-7],[95,-46]]) {
    line(bone,[[85,123,-24],[x+5,126,z],[x,136,z],[81,145,-25]],3);
  }
  line(bone,[[81,145,-25],[75,138,-27]],2);
  // Tapered pinnae, cranial vault and paired internal structures.
  for(const s of [-1,1]) {
    for(let i=0;i<35;i++) {
      const t=i/34;
      oval(197+s*(32+39*t),84-39*t+s*(-5),28-s*10-8*t,
        16*(1-t)+2,15*(1-t)+1,5-3*t,skin,-s*0.55);
    }
    line(dark,[[197+s*33,90,28-s*10],[197+s*27,94,29-s*10]],2);
  }
  oval(198,91,31,40,32,31,fat,-0.17);
  oval(198,91,31,38,30,29,muscle,-0.17);
  oval(195,87,29,30,25,24,bone,-0.14);
  oval(195,87,29,27,22,21,fluid,-0.14);
  for(const s of [-1,1]) {
    oval(195+s*11,87,29,14,20,19,brain,-0.15);
    oval(195+s*10,86,29,9,13,14,white,-0.15);
    oval(195+s*5,85,29,3,7,9,fluid,0.2);
  }
  oval(185,101,20,12,8,11,brain);
  path(dark,[[200,117,43,9],[222,126,60,7]]);
  path(skin,[[193,114,42,10],[208,129,53,6],[224,132,61,4]]);
  line(bone,[[193,114,42],[208,129,53],[224,132,61]],3);
  path(muscle,[[207,99,47,16],[220,114,62,12],[231,116,69,7]]);
  line(bone,[[207,99,47],[219,113,62],[229,116,69]],6);
  oval(231,114,72,9,6,6,dark,0.16);
  for(const s of [-1,1]) {
    line(air,[[207+s*3,98,47],[221+s*3,113,62],[231+s*4,115,76]],1.8);
    const x=209+s*24,y=91-s*4,z=49-s*9;
    oval(x,y,z,10,9,9,skin);
    oval(x,y,z+1,8,7,7,fluid);
    oval(x,y,z+7,7,2.4,2,dark,-0.14);
    oval(x-2,y,z+8,2,2,1,white);
    oval(x,y-4,z+5,10,3,3,skin,-0.14);
    oval(x,y+4,z+5,10,2,3,skin,-0.13);
  }
  for(const [x,y,z,h,a] of [[214,125,66,4,0.46],[219,125,67,2,-0.2],
    [223,128,68,3,-0.27],[226,129,69,2,0.46],[230,128,69,2,-0.23]]) {
    line(bone,[[219,114,62],[x,y-h,z]],1.6);
    oval(x,y,z,1.7,h,2,enamel,a);
  }
  // Arch over each cheek, paired mandibles and dental roots.
  for(const s of [-1,1]) {
    const cheek=[193+s*19,99,36-s*8];
    line(bone,[cheek,[202+s*14,108,49-s*5],[219,113,62]],2.5);
    line(bone,[cheek,[195+s*12,118,45-s*5],[215,131,57],[225,131,64]],2.8);
    line(bone,[[205,103,43],[212+s*5,114,57],[225,122,66]],3);
  }
  line(bone,[[187,101,29],[185,103,23]],4);
  // Individually modelled forehead, cheek and neck folds.
  for(let k=0;k<5;k++) {
    line(skin,[[193+k*3,65,41],[198+k*3,78,53],[201+k*3,94,57]],1.1);
    line(skin,[[173+k*3,111,45],[166+k*3,129,43],[158+k*3,143,39]],1.2);
    line(skin,[[174+k*2,101,58],[184+k*2,111,58],[194+k*2,116,56]],1);
  }
  // Folded skin at the silhouette, with shallow grooves between the ridges.
  for(const [x,y] of [[183,80],[179,85],[176,90],[175,95],[176,104],[180,109]]) {
    path(skin,[[x+2,y,53,2],[x-2,y,57,2],[x+2,y+2,59,1.5],[x+7,y+3,57,1]]);
    line(dark,[[x,y+1,57.6],[x+3,y+3,57.6],[x+6,y+4,57.6]],0.85);
  }
  for(const p of [[[195,21,32],[174,16,30],[153,28,30]],[[194,16,32],[182,3,31]],
    [[207,17,31],[219,6,30],[233,8,28]]]) line(hair,[[199,63,33],[199,53,33],...p],1);
  oval(201,55,34,8,3,2,clip);
  oval(203,55,37,5,4.5,4,clip);
  oval(201,50,37,2.5,2,2,dark);
  for(const x of [201,205]) for(const y of [54,57]) oval(x,y,38.5,1.35,1.35,3.2,dark);
  // Only constrain the outer envelope. The underlying organs are generated in 3D.
  if(reference) {
    for(let i=0;i<size*height;i++) {
      const red=reference[i*4], blue=reference[i*4+2];
      const x=i%size, y=Math.floor(i/size);
      if(y<61 || (x>168 && y<135) || x<51) continue;
      if(red>47 && red-blue>5) continue;
      for(const plane of slices) plane[i]=0;
    }
  }
  oval(266,245,0,10/1.5,10/1.5,10/1.5,bone);
  const series = ['Kostra a orgány', 'T1 · tuk', 'T2 · tekutiny'];
  const items = series.flatMap((seriesLabel, channel) => slices.map((labels,i) => {
    const pixels = new Int16Array(labels.length);
    for (let j = 0; j < labels.length; j++) {
      const material = materials[labels[j]];
      const relief = reference && material===skin ? Math.round((reference[j*4]-128)*0.55) : 0;
      pixels[j] = material[channel] + relief;
    }
    return {
    key: 'demo-' + channel + '-' + i, file: new Blob([pixels]), size: pixels.byteLength, persisted: false,
    image: {
      studyId: 'toy', seriesId: 'toy-' + channel, studyLabel: 'Fifinka · umělý model', seriesLabel,
      instanceNumber: i+1, modality: channel ? 'MR' : 'CT', rescaleType: channel ? undefined : 'HU', frames: 1, rows: height, columns: size,
      bitsAllocated: 16, bitsStored: 16, signed: true, photometric: 'MONOCHROME2',
      slope: 1, intercept: 0, pixelOffset: 0, windowCenter: channel ? 500 : 280, windowWidth: channel ? 1000 : 1550,
      spatial: { source: true, reference: 'toy', spacing: [1.5,1.5], interval: 2.4, phase: [],
        orientation: [1,0,0,0,0,-1], position: [-225,(54-i)*2.4,246] },
    },
    };
  }));
  return items;
}
