// A local storage format only. Never change DICOM transfer syntax or sample values.
export const canCompress = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export function frameSize(image) {
  return image.rows * image.columns * (image.bitsAllocated / 8) * (image.photometric === 'RGB' ? 3 : 1);
}

// Subtract the previous sample of the same channel, modulo its bit depth.
// Split 16-bit residuals into byte planes so repeated high bytes compress well.
function predict(bytes, image) {
  const output = new Uint8Array(bytes.length);
  if (image.bitsAllocated === 16) {
    let previous = 0;
    for (let i = 0; i < bytes.length / 2; i++) {
      const sample = bytes[2 * i] | (bytes[2 * i + 1] << 8);
      const delta = sample - previous;
      output[i] = delta;
      output[i + bytes.length / 2] = delta >> 8;
      previous = sample;
    }
  } else {
    const step = image.photometric === 'RGB' && !image.planar ? 3 : 1;
    for (let i = 0; i < bytes.length; i++) output[i] = bytes[i] - (bytes[i - step] || 0);
  }
  return output;
}

function undoPrediction(bytes, image) {
  if (image.bitsAllocated === 16) {
    const output = new Uint8Array(bytes.length);
    let sample = 0;
    for (let i = 0; i < bytes.length / 2; i++) {
      sample = (sample + bytes[i] + (bytes[i + bytes.length / 2] << 8)) & 65535;
      output[2 * i] = sample;
      output[2 * i + 1] = sample >> 8;
    }
    return output;
  }
  const step = image.photometric === 'RGB' && !image.planar ? 3 : 1;
  for (let i = step; i < bytes.length; i++) bytes[i] += bytes[i - step];
  return bytes;
}

async function gzip(blob) {
  return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

async function inflate(blob, size) {
  const reader = blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.length > size) {
      await reader.cancel();
      throw new Error('Neplatná délka dat.');
    }
    bytes.set(value, offset);
    offset += value.length;
  }
  if (offset !== size) throw new Error('Neúplná data.');
  return bytes;
}

export async function packFile(file, image, mode) {
  if (mode === 'full' || !canCompress) return { file, image };
  const whole = image.report || image.kind === 'sbi';
  const size = whole ? file.size : frameSize(image);
  const start = whole ? 0 : image.pixelOffset;
  const parts = [file.slice(0, start)];
  const blocks = [];
  let offset = start;
  for (let frame = 0; frame < image.frames; frame++) {
    const pos = start + frame * size;
    const raw = file.slice(pos, pos + size);
    let best = await gzip(raw);
    let codec = 'gzip';
    if (!whole && mode === 'strong') {
      const filtered = predict(new Uint8Array(await raw.arrayBuffer()), image);
      const candidate = await gzip(new Blob([filtered]));
      if (candidate.size < best.size) {
        best = candidate;
        codec = 'delta';
      }
    }
    if (best.size >= raw.size) {
      best = raw;
      codec = 'raw';
    }
    parts.push(best);
    blocks.push({ offset, length: best.size, codec });
    offset += best.size;
  }
  parts.push(file.slice(start + image.frames * size));
  const packed = new Blob(parts);
  if (packed.size >= file.size) return { file, image };
  // Detach slices backed by the input File before persisting a composite
  // blob. Some WebKit versions lose these ranges on a subsequent reload.
  const stored = new Blob([await packed.arrayBuffer()]);
  return { file: stored, image: { ...image, packing: { mode, originalSize: file.size, blocks } } };
}

export async function unpackBlock(file, image, frame, size) {
  const { offset, length, codec } = image.packing.blocks[frame];
  const block = file.slice(offset, offset + length);
  if (block.size !== length) throw new Error('Chybí část souboru.');
  if (codec === 'raw') return new Uint8Array(await block.arrayBuffer());
  const bytes = await inflate(block, size);
  if (codec === 'delta') return undoPrediction(bytes, image);
  if (codec !== 'gzip') throw new Error('Neznámý formát úložiště.');
  return bytes;
}
