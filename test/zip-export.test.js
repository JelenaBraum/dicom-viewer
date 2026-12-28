import test from 'node:test';
import assert from 'node:assert/strict';
import { ZipExport } from '../src/zip-export.js';
import { zipEntries, extractEntry } from '../src/zip.js';

test('PNG archive preserves every entry and validates its CRC', async () => {
  const writer=new ZipExport();
  await writer.add('studie-001/serie-001/snimek-0001.png',new Blob(['synthetic-png-1']));
  await writer.add('studie-001/serie-001/snimek-0002.png',new Blob(['synthetic-png-2']));
  await writer.add('popisy.json',new Blob(['{"synthetic":true}']));
  const archive=writer.finish();
  const entries=await zipEntries(archive);
  assert.equal(entries.length,3);
  assert.deepEqual(await Promise.all(entries.map(async entry=>[entry.name,
    await (await extractEntry(archive,entry)).text()])),[
    ['studie-001/serie-001/snimek-0001.png','synthetic-png-1'],
    ['studie-001/serie-001/snimek-0002.png','synthetic-png-2'],
    ['popisy.json','{"synthetic":true}'],
  ]);
});
