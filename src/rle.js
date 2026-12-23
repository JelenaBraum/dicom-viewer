// DICOM PS3.5 Annex G. Each fragment contains one complete frame, with
// most-significant bytes first and separate color planes.
export function decodeRLE(data, image) {
  const fail = () => { throw new Error('Poškozený snímek DICOM RLE.'); };
  const count = image.rows * image.columns;
  const rgb = image.photometric === 'RGB';
  const planes = rgb ? 3 : image.bitsAllocated / 8;
  if (data.length < 64 || count * planes > 128 * 1024 ** 2 || count * planes > data.length * 64) fail();
  const header = new DataView(data.buffer, data.byteOffset, 64);
  if (header.getUint32(0, true) !== planes || header.getUint32(4, true) !== 64) fail();
  const output = new Uint8Array(count * planes);
  for (let plane = 0; plane < planes; plane++) {
    let pos = header.getUint32(4 * (plane + 1), true);
    const end = plane + 1 === planes ? data.length : header.getUint32(4 * (plane + 2), true);
    if (pos >= end || end > data.length) fail();
    let written = 0;
    while (pos < end && written < count) {
      const code = data[pos++];
      if (code === 128) continue;
      const repeat = code > 128;
      const n = repeat ? 257 - code : code + 1;
      if (pos + (repeat ? 1 : n) > end || written % image.columns + n > image.columns) fail();
      for (let j = 0; j < n; j++) {
        const index = rgb ? plane * count + written : written * planes + planes - plane - 1;
        output[index] = data[pos + (repeat ? 0 : j)];
        written++;
      }
      pos += repeat ? 1 : n;
    }
    if (written !== count || end - pos > 1 || (pos < end && data[pos] !== 0 && data[pos] !== 128)) fail();
  }
  return output;
}
