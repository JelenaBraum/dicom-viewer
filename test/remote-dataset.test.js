import test from 'node:test';
import assert from 'node:assert/strict';
import { datasetUrl, remoteRecords } from '../src/remote-dataset.js';

test('lazy package keeps files on its authenticated origin until selected', () => {
  const image={id:'synthetic.1',frames:1,studyId:'synthetic.study',seriesId:'synthetic.series'};
  const records=remoteRecords({version:2,files:[{path:'dataset/old/f000001.dcm',
    name:'synthetic.dcm',size:128,image}]},new URL('https://example.test/app/dataset/'));
  assert.equal(records.length,1);
  assert.equal(records[0].remote.url,'https://example.test/app/dataset/old/f000001.dcm');
  assert.equal(records[0].image,image);
  assert.equal(records[0].persisted,false);
  assert.throws(()=>remoteRecords({version:2,files:[{path:'dataset/../secret.dcm',
    size:128,image}]},new URL('https://example.test/app/dataset/')));
});

test('lazy package also supports an authenticated query router', () => {
  const root=new URL('https://example.test/?app=dataset/');
  assert.equal(datasetUrl(root,'manifest-v2.json').href,
    'https://example.test/?app=dataset%2Fmanifest-v2.json');
  const records=remoteRecords({version:2,files:[{path:'dataset/000001.dcm',
    size:128,image:{id:'synthetic.2',frames:1}}]},root);
  assert.equal(records[0].remote.url,'https://example.test/?app=dataset%2F000001.dcm');
});
