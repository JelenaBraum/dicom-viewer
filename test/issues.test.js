import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDicom } from '../src/dicom.js';
import { importIssues } from '../src/issues.js';
import { sameBytes } from '../src/compression.js';
import { makeFile } from './fixtures.js';

test('distinguish codec, unrecognized file, incomplete image, layout and size failures', async () => {
  await assert.rejects(parseDicom(makeFile({ syntax: '1.2.840.10008.1.2.4.90' })),
    { code: 'CODEC', encoding: 'JPEG 2000' });
  await assert.rejects(parseDicom(makeFile({ syntax: '1.2.840.10008.1.2.1.99' })),
    { code: 'CODEC', encoding: 'Deflate' });
  await assert.rejects(parseDicom(new Blob(['not a DICOM file'])), { code: 'OTHER' });
  await assert.rejects(parseDicom(makeFile({ values: [1] })), { code: 'DAMAGED' });
  await assert.rejects(parseDicom(makeFile({ frames: 'bad' })), { code: 'FORMAT' });
  await assert.rejects(parseDicom(makeFile({ rows: 65535 })), { code: 'DAMAGED' });
  await assert.rejects(parseDicom(makeFile({ rows: 65535, columns: 300 })), { code: 'LIMIT' });
});

test('technical codes never include arbitrary syntax, tag content or unknown keys', async () => {
  const issues = importIssues();
  const unsafe = 'synthetic-test-value';
  await assert.rejects(parseDicom(makeFile({ syntax: unsafe })), error => {
    issues.add(error.code, error.encoding);
    return error.code === 'CODEC' && error.encoding === undefined;
  });
  issues.add('CODEC', unsafe);
  issues.add('CODEC', 'JPEG-LS');
  issues.add('CODEC', 'JPEG-LS');
  issues.add('__proto__', unsafe);
  issues.add('toString');
  issues.add(unsafe);
  assert.equal(issues.codes(), 'CODEC\nCODEC / JPEG-LS\nUNKNOWN');
  assert.equal(issues.lines().length, 3);
  assert.ok(!issues.lines().join().includes(unsafe));
});

test('UID comparison covers bytes after the first chunk and different lengths', async () => {
  const head = new Uint8Array(1024 * 1024);
  const a = new Blob([head, 'x']);
  assert.ok(await sameBytes(a, new Blob([head, 'x'])));
  assert.equal(await sameBytes(a, new Blob([head, 'y'])), false);
  assert.equal(await sameBytes(a, new Blob([head])), false);
});
