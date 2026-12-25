// A local storage format only. Never change DICOM transfer syntax or sample values.
export const canCompress = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

export function frameSize(image) {
  if (image.nativeBytes) return image.rows * image.columns * image.nativeBytes;
  if (image.ybr === 'YBR_FULL_422') return image.rows * image.columns * 2;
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
  if (mode === 'full' || !canCompress || image.fragments || image.directory) return { file, image };
  const whole = image.report || image.kind === 'sbi' || image.kind === 'sbiCT';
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

// Reconstruct the exact input, including metadata and any trailing elements.
// Never replace a stored record until all blocks have been decoded successfully.
export async function restoreOriginal(file, image) {
  if (!image.packing) return file;
  const { originalSize, blocks } = image.packing;
  const whole = image.report || image.kind === 'sbi' || image.kind === 'sbiCT';
  const size = whole ? originalSize : frameSize(image);
  let offset = whole ? 0 : image.pixelOffset;
  const parts = [file.slice(0, offset)];
  if (blocks.length !== image.frames) throw new Error('Neúplný index.');
  for (let frame = 0; frame < blocks.length; frame++) {
    if (blocks[frame].offset !== offset) throw new Error('Neplatná poloha dat.');
    const bytes = await unpackBlock(file, image, frame, size);
    if (bytes.length !== size) throw new Error('Neúplný snímek.');
    parts.push(bytes);
    offset += blocks[frame].length;
  }
  parts.push(file.slice(offset));
  const result = new Blob(parts);
  if (result.size !== originalSize) throw new Error('Neplatná velikost souboru.');
  return result;
}

export async function repackFile(file, image, mode) {
  const { packing, ...metadata } = image;
  const original = await restoreOriginal(file, image);
  const packed = await packFile(original, metadata, mode);
  const restored = await restoreOriginal(packed.file, packed.image);
  if (!await sameBytes(original, restored)) throw new Error('Kontrola dat selhala.');
  return packed;
}

export async function sameBytes(original, restored) {
  if (restored.size !== original.size) return false;
  const chunk = 1024 * 1024;
  for (let i = 0; i < original.size; i += chunk) {
    const a = new Uint8Array(await original.slice(i, i + chunk).arrayBuffer());
    const b = new Uint8Array(await restored.slice(i, i + chunk).arrayBuffer());
    if (a.length !== b.length || a.some((value, j) => value !== b[j])) return false;
  }
  return true;
}
