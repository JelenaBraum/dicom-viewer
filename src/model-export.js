// Mesh coordinates are millimetres. Neither format includes patient labels.
function vertices(model) {
  return function* () {
    for (let i=0;i<model.count;i++) {
      const chunk=model.chunks[Math.floor(i/12288)];
      const offset=(i%12288)*6;
      yield chunk.subarray(offset,offset+6);
    }
  }();
}

export function binaryStl(model) {
  if (!model?.count || model.count%3 || model.count/3>0xffffffff) throw new Error('Neplatný povrch.');
  const header=new Uint8Array(84);
  new TextEncoder().encodeInto('DICOM Viewer | units: mm',header);
  new DataView(header.buffer).setUint32(80,model.count/3,true);
  const parts=[header];
  let chunk, view, offset=0;
  const next=vertices(model);
  for (let triangle=0;triangle<model.count/3;triangle++) {
    if (triangle%4096===0) {
      if (chunk) parts.push(chunk.subarray(0,offset));
      chunk=new Uint8Array(4096*50);
      view=new DataView(chunk.buffer);
      offset=0;
    }
    const a=next.next().value,b=next.next().value,c=next.next().value;
    const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
    const ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const n=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
    const length=Math.hypot(...n)||1;
    for (let d=0;d<3;d++) view.setFloat32(offset+d*4,n[d]/length,true);
    for (const [j,vertex] of [a,b,c].entries())
      for (let d=0;d<3;d++) view.setFloat32(offset+12+j*12+d*4,vertex[d],true);
    view.setUint16(offset+48,0,true);
    offset+=50;
  }
  parts.push(chunk.subarray(0,offset));
  return new Blob(parts,{type:'model/stl'});
}

export function binaryGlb(model) {
  if (!model?.count || model.count%3) throw new Error('Neplatný povrch.');
  const byteLength=model.count*12;
  if (byteLength*2>0xffffffff) throw new Error('Model je příliš velký.');
  const position=new Float32Array(model.count*3),normal=new Float32Array(model.count*3);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  let i=0;
  for (const vertex of vertices(model)) {
    for (let d=0;d<3;d++) {
      const value=vertex[d]/1000;
      position[i*3+d]=value;
      normal[i*3+d]=vertex[d+3];
      min[d]=Math.min(min[d],value);
      max[d]=Math.max(max[d],value);
    }
    i++;
  }
  const gltf={asset:{version:'2.0',generator:'DICOM Viewer'},scene:0,
    scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},mode:4,material:0}]}],
    materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[0.85,0.87,0.9,1],metallicFactor:0,roughnessFactor:1}}],
    accessors:[{bufferView:0,componentType:5126,count:model.count,type:'VEC3',min,max},
      {bufferView:1,componentType:5126,count:model.count,type:'VEC3'}],
    bufferViews:[{buffer:0,byteOffset:0,byteLength},{buffer:0,byteOffset:byteLength,byteLength}],
    buffers:[{byteLength:byteLength*2}]};
  const encoded=new TextEncoder().encode(JSON.stringify(gltf));
  const jsonLength=(encoded.length+3)&~3;
  const json=new Uint8Array(jsonLength);
  json.fill(32);
  json.set(encoded);
  const header=new ArrayBuffer(20),view=new DataView(header);
  view.setUint32(0,0x46546c67,true);
  view.setUint32(4,2,true);
  view.setUint32(8,20+jsonLength+8+byteLength*2,true);
  view.setUint32(12,jsonLength,true);
  view.setUint32(16,0x4e4f534a,true);
  const binHeader=new ArrayBuffer(8),binView=new DataView(binHeader);
  binView.setUint32(0,byteLength*2,true);
  binView.setUint32(4,0x004e4942,true);
  return new Blob([header,json,binHeader,position,normal],{type:'model/gltf-binary'});
}
