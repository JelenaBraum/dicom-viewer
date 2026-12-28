import test from 'node:test';
import assert from 'node:assert/strict';
import { safeName, seriesName, exportName } from '../src/export-name.js';

test('download uses the same canonical annotation anchor after slice sorting', () => {
  const first={key:'a',image:{seriesLabel:'CT příčné'},annotation:{title:'Moje rameno'}};
  const second={key:'b',image:{seriesLabel:'CT příčné'}};
  assert.equal(exportName([second,first],'tri-rezy','png'),'Moje rameno-tri-rezy.png');
  delete first.annotation;
  assert.equal(seriesName([second,first]),'CT příčné');
  assert.equal(seriesName([]),'serie');
});

test('filenames retain Czech text but cannot contain paths, controls or reserved devices', () => {
  assert.equal(safeName(' ../Krk: čelní\\řez\u202e\n '),'Krk čelní řez');
  assert.equal(safeName('CON'),'_CON');
  assert.equal(safeName('nul.txt'),'_nul.txt');
  assert.equal(safeName('...'),'serie');
  assert.equal(Array.from(safeName('Ž'.repeat(150))).length,100);
});
