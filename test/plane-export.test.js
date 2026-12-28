import test from 'node:test';
import assert from 'node:assert/strict';
import { planeExportRect } from '../src/plane-export.js';

test('MPR export preserves physical aspect ratios for anisotropic planes', () => {
  const axes=[{length:100,mm:0.5},{length:100,mm:1},{length:20,mm:5}];
  assert.deepEqual(planeExportRect(axes,[0,1,2]),{x:128,y:0,width:256,height:512});
  assert.deepEqual(planeExportRect(axes,[1,2,0]),{x:0,y:0,width:512,height:512});
  assert.deepEqual(planeExportRect(axes,[2,0,1]),{x:0,y:128,width:512,height:256});
});
