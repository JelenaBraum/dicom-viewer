import test from 'node:test';
import assert from 'node:assert/strict';
import { indexDicom, readFrame, parseDicom } from '../src/dicom.js';
import { packFile } from '../src/compression.js';
import { example, jpegFile } from './jpeg-fixtures.js';

for (const [color, names] of [
  ['MONOCHROME2',['mono']], ['MONOCHROME1',['mono']], ['RGB',['rgb']],
  ['YBR_FULL_422',['ybr','ybr420']], ['YBR_FULL',['ybr']],
]) {
  for (const table of [true,false]) test(color+' Baseline, offset table '+table, async () => {
    const pairs = names.map(example);
    const file = new Blob([await jpegFile({ color, table, streams:pairs.map(p=>p[0]), split:table ? 18 : 2 })]);
    const image = await indexDicom(file);
    assert.equal(image.frames,pairs.length);
    assert.equal(image.jpeg,color);
    assert.equal(image.ybr,undefined);
    assert.equal((await packFile(file,image,'strong')).file,file);
    for (const [i,[,expected]] of pairs.entries()) {
      const frame = await readFrame(file,image,i);
      assert.equal(frame.bytes.length,expected.length);
      assert.ok(frame.bytes.every((v,k) => Math.abs(v-expected[k])<=3));
    }
  });
}

test('Baseline validates tags, offsets, dimensions and later frames before storage', async () => {
  const [good] = example('mono');
  const huge=Buffer.from(good);
  huge.writeUInt16BE(65535,huge.indexOf(Buffer.from([255,192]))+5);
  for(const opts of [{signed:1},{bitsStored:7},{bitsAllocated:16},{badOffset:true},{frames:2},
    {streams:[huge]}, {color:'RGB'}, {streams:[good,good.subarray(0,-2)]},
    {streams:[good,good],table:false,frames:1}, {rows:65535,columns:65535}]) {
    await assert.rejects(indexDicom(new Blob([await jpegFile(opts)])));
  }
  const bytes = await jpegFile({split:65536});
  await assert.rejects(parseDicom(new Blob([bytes.subarray(0,-8)])));
  assert.equal((await parseDicom(new Blob([bytes]))).bytes.length,64);
});
