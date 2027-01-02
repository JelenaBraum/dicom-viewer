import test from 'node:test';
import assert from 'node:assert/strict';
import {releaseLabel} from '../src/release.js';
import {datasetCounts} from '../src/remote-dataset.js';

test('a preview of a released version is distinct from unreleased development',()=>{
  assert.equal(releaseLabel('0.21.4',false),'v0.21.4 · Vydaná verze');
  assert.equal(releaseLabel('0.21.4',true),'v0.21.4 · TEST vydané verze');
  assert.equal(releaseLabel('0.22.0-dev.5',true),'v0.22.0-dev.5 · TEST vývojové verze');
});

test('package counts distinguish multi-frame images, reports and technical objects',()=>{
  assert.deepEqual(datasetCounts([{image:{frames:7}},{image:{frames:1}},
    {image:{frames:1,report:true}},{image:{frames:1,kind:'sbi'}}]),
    {files:4,frames:8,reports:1,technical:1});
});
