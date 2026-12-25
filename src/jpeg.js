import { ImportError } from './issues.js';

function damaged() {
  throw new ImportError('DAMAGED', 'Neúplný nebo poškozený JPEG Baseline.');
}
function unsupported() {
  throw new ImportError('FORMAT', 'Nepodporované uspořádání JPEG Baseline.');
}
function limit() {
  throw new ImportError('LIMIT', 'JPEG překračuje limit dekodéru.');
}

// Each frame starts on an item boundary. Offsets include the eight-byte item
// headers. With no BOT, follow the JPEG marker stream, skipping APP payloads.
export function jpegFrames(bytes, pixels, image) {
  const { fragments, basicOffsetTable: table, dataOffset } = pixels;
  if (!fragments?.length || !table || (table.length && table.length !== image.frames)) damaged();
  if (fragments.length > 65536) limit();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dataOffset+8 > bytes.length || view.getUint32(dataOffset+4, true) !== table.length*4) damaged();
  let end = dataOffset + 8 + table.length*4;
  const frames = [];
  let parts = [], size = 0;
  for (const [i, fragment] of fragments.entries()) {
    const { position, length, offset } = fragment;
    if (position !== end+8 || !length || length%2 || position+length > bytes.length ||
        view.getUint32(end,true) !== 0xe000fffe || view.getUint32(end+4,true) !== length) damaged();
    if (!parts.length && table.length && offset !== table[frames.length]) damaged();
    end = position+length;
    parts.push({ position, length });
    size += length;
    if (size > 32*1024*1024) limit();
    // Only entropy-coded data may conclude a frame. Validate the full
    // stream below, including markers crossing fragment boundaries.
    let last = end-1;
    if (bytes[last] === 0) last--;
    const next = fragments[i+1];
    if (next && (table.length ? next.offset !== table[frames.length+1]
      : bytes[last] !== 0xd9 || bytes[next.position] !== 255 || bytes[next.position+1] !== 0xd8)) continue;
    if (bytes[last] !== 0xd9) damaged();
    const frame = joinParts(bytes, parts);
    inspect(frame, image);
    frames.push(parts);
    parts = [];
    size = 0;
  }
  if (parts.length || frames.length !== image.frames || end+8 > bytes.length ||
      view.getUint32(end,true) !== 0xe0ddfffe || view.getUint32(end+4,true) !== 0) damaged();
  return frames;
}

export function joinParts(bytes, parts, base = 0) {
  if (parts.length === 1) return bytes.subarray(parts[0].position-base, parts[0].position-base+parts[0].length);
  const out = new Uint8Array(parts.reduce((sum,p) => sum+p.length,0));
  let cursor = 0;
  for (const {position, length} of parts) {
    out.set(bytes.subarray(position-base,position-base+length),cursor);
    cursor += length;
  }
  return out;
}

// Accept only a single 8-bit sequential Huffman scan. Bound the MCU grid
// before jpeg-js allocates coefficient buffers, even for narrow images.
function inspect(b, image) {
  const word = i => b[i]*256 + b[i+1];
  if (word(0) !== 0xffd8) damaged();
  const channels = image.photometric === 'RGB' ? 3 : 1;
  let p = 2, ids, segments = 0;
  while (p < b.length) {
    if (++segments > 1024) limit();
    if (b[p++] !== 255) damaged();
    while (b[p] === 255) p++;
    const marker = b[p++], len = word(p), end = p+len;
    if (!(len >= 2 && end <= b.length)) damaged();
    if (marker === 0xc0) {
      if (ids || len !== 8+3*channels || b[p+7] !== channels ||
          word(p+3) !== image.rows || word(p+5) !== image.columns) damaged();
      if (b[p+2] !== 8) unsupported();
      ids = new Set();
      let blocks = 0, h = 1, v = 1;
      for (let i=p+8; i<end; i+=3) {
        const x=b[i+1]>>4, y=b[i+1]&15;
        if (ids.has(b[i]) || !x || !y || x>4 || y>4 || b[i+2]>3) damaged();
        ids.add(b[i]);
        h=Math.max(h,x);
        v=Math.max(v,y);
        blocks += x*y;
      }
      if (blocks>10) unsupported();
      const count = Math.ceil(image.columns/(8*h))*Math.ceil(image.rows/(8*v))*blocks;
      if (count > 524288) limit();
    } else if (marker === 0xda) {
      if (!ids || len !== 6+2*channels || b[p+2] !== channels ||
          b[end-3] || b[end-2] !== 63 || b[end-1]) unsupported();
      for (let i=p+3; i<end-3; i+=2) if (!ids.delete(b[i])) damaged();
      for (let j=end; j<b.length; j++) {
        if (b[j] !== 255) continue;
        while (b[j+1] === 255) j++;
        const m = b[++j];
        if (m === 0 || (m>=0xd0 && m<=0xd7)) continue;
        if (m === 0xd9 && j>end+1 && (j===b.length-1 || (j===b.length-2 && b[j+1]===0))) return;
        damaged();
      }
      damaged();
    } else if (marker === 0xdd) {
      if (len !== 4) damaged();
    } else if (marker === 0xdb) {
      if (len===2 || (len-2)%65) damaged();
      for (let i=p+2; i<end; i+=65) if (b[i]>3) unsupported();
    } else if (marker === 0xc4) {
      let i=p+2;
      if (i===end) damaged();
      while (i<end) {
        if (i+17>end || (b[i++] & 0xec)) damaged();
        let symbols=0, space=1;
        for (let k=0; k<16; k++) {
          const n=b[i++];
          symbols+=n;
          space=2*space-n;
          if (space<=0) damaged();
        }
        if (!symbols || symbols>256 || i+symbols>end) damaged();
        i+=symbols;
      }
    } else if (marker !== 0xfe && !(marker>=0xe0 && marker<=0xef)) {
      unsupported();
    }
    p = end;
  }
  damaged();
}

export async function decodeJpeg(data, image) {
  inspect(data, image);
  const { default: decode } = await import('jpeg-js/lib/decoder.js');
  try {
    const result = decode(data, {
      useTArray: true, formatAsRGBA: false, tolerantDecoding: false,
      colorTransform: image.jpeg !== 'RGB', maxResolutionInMP: 17, maxMemoryUsageInMB: 224,
    });
    if (result.width !== image.columns || result.height !== image.rows) damaged();
    if (image.photometric === 'RGB') return result.data;
    const gray = new Uint8Array(image.rows*image.columns);
    for (let i=0; i<gray.length; i++) gray[i] = result.data[3*i];
    return gray;
  } catch (error) {
    if (/maxMemoryUsage|allocate enough memory/.test(error.message)) limit();
    damaged();
  }
}
