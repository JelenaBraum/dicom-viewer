import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { nifti } from './nifti-fixture.js';
import { readNifti } from '../src/nifti.js';
import { geometry } from '../src/geometry.js';
import { readFrame,pixelValue } from '../src/dicom.js';
import { restoreOriginal } from '../src/compression.js';

const read=(buf,name='file')=>readNifti(new File([buf],name),'strong');

test('NIfTI 1 and 2, both byte orders, separate 4D volumes and preserve signed intensities',async()=>{
  for (const le of [true,false]) for (const two of [true,false]) {
    const bytes=nifti({two,le,scale:2});
    const {slices}=await read(bytes);
    assert.equal(slices.length,6);
    assert.notEqual(slices[2].image.seriesId,slices[3].image.seriesId);
    assert.throws(()=>geometry(slices));
    const grid=geometry(slices.slice(0,3));
    assert.deepEqual(grid.axes.map(a=>a.step),[-1,-3,-6]);
    assert.deepEqual(grid.axes.map(a=>a.mm),[0.5,2,3]);
    assert.deepEqual(grid.origin,[-1,-2,3]);
    for (const [i,{file,image}] of slices.entries()) {
      const frame=await readFrame(file,image,0);
      assert.equal(pixelValue(frame,0),(6*i-1)*2);
    }
    const zipped=await read(gzipSync(bytes));
    assert.equal(zipped.slices[0].image.id,slices[0].image.id);
  }
});
test('qfac reverses slice sorting, ambiguous transforms remain 2D only',async()=>{
  for (const two of [true,false]) {
    const {slices}=await read(nifti({two,t:1,transform:'q'}));
    assert.equal(geometry(slices).sorted[0],slices[2]);
    for (const transform of ['sq','']) {
      const data=await read(nifti({two,t:1,transform}));
      assert.throws(()=>geometry(data.slices));
    }
  }
});
test('floating point display is relative and the stored bytes round-trip',async()=>{
  const buf=nifti({type:16,t:1,le:false});
  const {slices}=await read(buf);
  const {file,image}=slices[0];
  const frame=await readFrame(file,image,0);
  assert.equal(pixelValue(frame,0),0);
  assert.ok(pixelValue(frame,5)>pixelValue(frame,1));
  assert.deepEqual(Buffer.from(await (await restoreOriginal(file,image)).arrayBuffer()),buf.subarray(352,376));
});
test('rejects invalid sizes, complex data, truncated files and malformed gzip',async()=>{
  const buf=nifti();
  const bad=Buffer.from(buf);
  bad.writeInt16LE(8192,42);
  for (const data of [bad,buf.subarray(0,358),nifti({type:32}),gzipSync(buf).subarray(0,25)]) {
    await assert.rejects(read(data,'sample.nii'),e=>['NIFTI','DAMAGED','LIMIT'].includes(e.code));
  }
  assert.equal(await read(Buffer.alloc(512)),null);
});