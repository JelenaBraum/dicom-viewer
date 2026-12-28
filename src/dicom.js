import { displaySamples } from './nifti.js';
import { cineTiming } from './series.js';
import { ImportError } from './issues.js';
import { sbiChannel, decodeSbi } from './sbi.js';
import { spatialTags } from './geometry.js';
import dicomParser from 'dicom-parser';
import { frameSize, unpackBlock } from './compression.js';
import { jpegFrames, joinParts, decodeJpeg } from './jpeg.js';
import { decodeRLE } from './rle.js';

const bigEndianSyntax = '1.2.840.10008.1.2.2';
const supportedSyntaxes = new Set([
  bigEndianSyntax,
  '1.2.840.10008.1.2',
  '1.2.840.10008.1.2.1',
]);

function numberValue(dataset, tag, fallback) {
  const value = Number.parseFloat(dataset.string(tag));
  return Number.isFinite(value) ? value : fallback;
}

export function acquisitionDate(dataset) {
  const candidates = [
    dataset.string('x0008002a')?.slice(0, 8), // Acquisition DateTime
    dataset.string('x00080022'), // Acquisition Date
    dataset.string('x00080021'), // Series Date
    dataset.string('x00080020'), // Study Date
    dataset.string('x00080023'), // Content Date
  ];
  for (const value of candidates) {
    if (!/^\d{8}$/.test(value || '')) continue;
    const year = +value.slice(0, 4), month = +value.slice(4, 6), day = +value.slice(6, 8);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day)
      return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
  }
  return undefined;
}

export async function parseDicom(file, onJpeg) {
  if (file.size > 256 * 1024 ** 2) throw new ImportError('LIMIT', 'Soubor DICOM přesahuje 256 MiB.');
  let bytes;
  let dataset;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
    // Deflated transfer syntax is unsupported. Reject before the parser inflates it.
    dataset = dicomParser.parseDicom(bytes, { inflater() { throw new ImportError('CODEC', 'Nepodporovaný DICOM Deflate.', '1.2.840.10008.1.2.1.99'); } });
  } catch (error) {
    if (error instanceof ImportError) throw error;
    const code = !bytes ? 'UNKNOWN' : String.fromCharCode(...bytes.subarray(128,132)) === 'DICM' ? 'DAMAGED' : 'OTHER';
    throw new ImportError(code, 'Soubor se nepodařilo načíst jako DICOM.');
  }
  const syntax = dataset.string('x00020010');
  const rle = syntax === '1.2.840.10008.1.2.5';
  const jpeg = syntax === '1.2.840.10008.1.2.4.50';
  if (syntax && !jpeg && !rle && !supportedSyntaxes.has(syntax)) {
    throw new ImportError('CODEC', 'Tento formát nebo komprese snímku zatím nejsou podporovány.', syntax);
  }
  if (dataset.string('x00020002') === '1.2.840.10008.1.3.10' || dataset.elements.x00041220) {
    const records = dataset.elements.x00041220?.items || [];
    const references = records.map(item => item.dataSet.string('x00041511')).filter(Boolean);
    return { directory: true, references };
  }
  const studyId = dataset.string('x0020000d') || `study:${file.name}`;
  const seriesId = dataset.string('x0020000e') || `series:${studyId}`;
  const id = dataset.string('x00080018') || `instance:${seriesId}:${file.name}:${file.size}:${file.lastModified}`;
  const common = {
    id, studyId, seriesId, file,
    modality: dataset.string('x00080060'),
    studyLabel: dataset.string('x00081030') || 'Studie',
    seriesLabel: dataset.string('x0008103e') || 'Série',
    acquisitionDate: acquisitionDate(dataset), dateChecked: true,
    instanceNumber: numberValue(dataset, 'x00200013', 0),
  };
  const imageType = (dataset.string('x00080008') || '').toUpperCase().split('\\').map(part => part.trim());
  if (common.modality === 'CT') {
    if (imageType.some(part => part === 'SBI' || part.startsWith('SBI_')) ||
        (!imageType[2] && /^SBI\s*\(/i.test(common.seriesLabel))) {
      const pixels = dataset.elements.x7fe00010;
      if (syntax === '1.2.840.10008.1.2.1' && /^Philips/i.test(dataset.string('x00080070') || '') &&
          dataset.string('x00080016') === '1.2.840.10008.5.1.4.1.1.7' &&
          dataset.uint16('x00280011') === 512 && dataset.uint16('x00280100') === 16 &&
          dataset.string('x00280004') === 'MONOCHROME2' && numberValue(dataset,'x00280008',1) === 1 &&
          pixels && !pixels.encapsulatedPixelData && pixels.dataOffset+pixels.length <= bytes.length) {
        try {
          const block = sbiChannel(bytes.subarray(pixels.dataOffset,pixels.dataOffset+pixels.length));
          return { ...common, kind: 'sbiCT', spatial: spatialTags(dataset), frames: 1,
            rows: 512, columns: 512, bitsAllocated: 16, bitsStored: 16, signed: true,
            photometric: 'MONOCHROME2', rescaleType: 'HU', slope: 1, intercept: 0,
            windowCenter: 400, windowWidth: 1800, bytes: decodeSbi(block), pixelOffset: 0,
            channelOffset: pixels.dataOffset+156, channelLength: block.length };
        } catch { /* Leave unverified containers in the existing information view. */ }
      }
      return { ...common, kind: 'sbi', frames: 1, checkedSbi: true };
    }
    if (imageType[2] === 'AXIAL') common.kind = 'axial';
    if (imageType[2] === 'MPR') common.kind = 'mpr';
  }
  if (dataset.string('x00080016') === '1.2.840.10008.5.1.4.1.1.88.67') {
    if (!dataset.elements.x0040a730?.items?.length || dataset.string('x0040a040') !== 'CONTAINER') {
      throw new Error('Zpráva o dávce záření nemá čitelný obsah.');
    }
    return { ...common, report: true, frames: 1, dataset };
  }
  const rows = dataset.uint16('x00280010');
  const columns = dataset.uint16('x00280011');
  const bitsAllocated = dataset.uint16('x00280100');
  const bitsStored = dataset.uint16('x00280101') || bitsAllocated;
  const highBit = dataset.uint16('x00280102');
  const signed = dataset.uint16('x00280103') === 1;
  const samples = dataset.uint16('x00280002') || 1;
  const photometric = dataset.string('x00280004');
  const planar = dataset.uint16('x00280006');
  const bigEndian = syntax === bigEndianSyntax;
  const ybr = !rle && planar === 0 && (photometric === 'YBR_FULL' ||
    (photometric === 'YBR_FULL_422' && (jpeg || columns % 2 === 0)));
  const rgb = (photometric === 'RGB' || ybr) && samples === 3 && bitsAllocated === 8 &&
    bitsStored === 8 && !signed && [0, 1].includes(planar);
  const monochrome = samples === 1 && ['MONOCHROME1', 'MONOCHROME2'].includes(photometric);
  if (rows * columns > 2 ** 24) throw new ImportError('LIMIT', 'Obraz přesahuje 16 777 216 pixelů.');
  const frames = Number(dataset.string('x00280008') ?? 1);
  const pixels = dataset.elements.x7fe00010;
  if (jpeg && (bitsAllocated !== 8 || dataset.uint16("x00280101") !== 8 || highBit !== 7 ||
      dataset.uint16('x00280103') !== 0 || (samples === 3 && planar !== 0))) {
    throw new ImportError('FORMAT', 'JPEG Baseline vyžaduje 8 bitů bez znaménka.');
  }
  if (!rows || !columns || !Number.isInteger(frames) || frames < 1 || !(rgb || monochrome) ||
      ![8, 16].includes(bitsAllocated) || bitsStored < 1 || bitsStored > bitsAllocated ||
      (highBit != null && highBit !== bitsStored - 1) ||
      !pixels || (bigEndian && bitsAllocated === 8 && pixels.vr !== 'OB') ||
      !!pixels.encapsulatedPixelData !== (rle || jpeg)) {
    throw new ImportError('FORMAT', 'Uspořádání obrazových dat tohoto souboru není podporováno.');
  }
  const requiredBytes = rows * columns * frames * (photometric === 'YBR_FULL_422' ? 2 : samples) * (bitsAllocated / 8);
  if (!Number.isSafeInteger(requiredBytes) || (!jpeg && !rle && (pixels.length < requiredBytes || pixels.dataOffset + requiredBytes > bytes.length))) {
    throw new ImportError('DAMAGED', 'Obrazová data jsou neúplná nebo poškozená.');
  }
  const image = {
    ...common, spatial: spatialTags(dataset), rows, columns, frames, timing: cineTiming(dataset,frames), bitsAllocated, bitsStored, signed,
    rescaleType: dataset.string('x00281054'),
    slope: numberValue(dataset, 'x00281053', 1),
    intercept: numberValue(dataset, 'x00281052', 0),
    windowCenter: numberValue(dataset, 'x00281050', NaN),
    windowWidth: numberValue(dataset, 'x00281051', NaN),
    photometric: ybr ? 'RGB' : photometric, ybr: ybr ? photometric : undefined,
    bigEndian, planar, bytes, pixelOffset: pixels.dataOffset,
  };
  if (jpeg) {
    onJpeg?.();
    image.jpeg = photometric;
    image.ybr = undefined;
    image.fragments = jpegFrames(bytes, pixels, image);
    image.bytes = await decodeJpeg(joinParts(bytes, image.fragments[0]), image);
    image.pixelOffset = 0;
  }
  if (rle) {
    if (pixels.fragments?.length !== frames || (rgb && planar !== 1)) throw new ImportError('FORMAT', 'Neplatné uspořádání DICOM RLE.');
    image.fragments = pixels.fragments.map(({ position, length }) => {
      if (position + length > bytes.length || length < 64) throw new ImportError('DAMAGED', 'Neúplný blok RLE.');
      return { position, length };
    });
    const first = image.fragments[0];
    image.bytes = decodeRLE(bytes.subarray(first.position, first.position + first.length), image);
    image.pixelOffset = 0;
  }
  return image;
}

function readWord({ bytes, bigEndian }, offset) {
  return bigEndian ? (bytes[offset] << 8) | bytes[offset + 1] : bytes[offset] | (bytes[offset + 1] << 8);
}

export function pixelValue(image, index) {
  const offset = image.pixelOffset + index * (image.bitsAllocated / 8);
  let value = image.bytes[offset];
  if (image.bitsAllocated === 16) value = readWord(image, offset);
  const range = 2 ** image.bitsStored;
  value %= range;
  if (image.signed && value >= range / 2) value -= range;
  return value * image.slope + image.intercept;
}

export function defaultWindow(image) {
  if (image.photometric === 'RGB') return { center: 128, width: 256 };
  if (Number.isFinite(image.windowCenter) && image.windowWidth >= 1) {
    return { center: image.windowCenter, width: image.windowWidth };
  }
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < image.rows * image.columns; i++) {
    const value = pixelValue(image, i);
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { center: (min + max + 1) / 2, width: Math.max(1, max - min + 1) };
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function windowValue(value, center, width) {
  if (width === 1) return value > center - 0.5 ? 255 : 0;
  return Math.round(Math.max(0, Math.min(1, (value - (center - 0.5)) / (width - 1) + 0.5)) * 255);
}

// Keep only the last grayscale transfer function, never source pixels.
let lastWindow;
export function renderDicom(canvas, image, { frame = 0, center, width, invert = false, thumbnail = false } = {}) {
  if (image.kind === 'sbi') throw new Error('Spektrální data SBI nelze přímo zobrazit.');
  if (!Number.isInteger(frame) || frame < 0 || frame >= image.frames) throw new Error('Požadovaný snímek neexistuje.');
  if (!Number.isFinite(center) || !Number.isFinite(width) || width < 1) ({ center, width } = defaultWindow(image));
  const scale = thumbnail ? Math.min(1, 96 / Math.max(image.columns,image.rows)) : 1;
  const w = Math.max(1,Math.round(image.columns*scale)), h = Math.max(1,Math.round(image.rows*scale));
  const source = p => Math.floor((Math.floor(p/w)+0.5)*image.rows/h)*image.columns +
    Math.floor((p%w+0.5)*image.columns/w);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Snímek se nepodařilo zobrazit.');
  const output = context.createImageData(w,h);
  const count = image.rows * image.columns;
  if (image.photometric === 'RGB') {
    const start = image.pixelOffset + frame * frameSize(image);
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const scaled = windowValue(v, center, width);
      lut[v] = invert ? 255 - scaled : scaled;
    }
    for (let p = 0; p < w*h; p++) {
      const i = thumbnail ? source(p) : p;
      if (image.ybr) {
        // Native 4:2:2 packs Y1 Y2 Cb Cr for each horizontal pixel pair.
        const paired = image.ybr === 'YBR_FULL_422';
        const pos = start + (paired ? (i >> 1) * 4 : i * 3);
        const y = image.bytes[pos + (paired ? i % 2 : 0)];
        const cb = image.bytes[pos + (paired ? 2 : 1)] - 128;
        const cr = image.bytes[pos + (paired ? 3 : 2)] - 128;
        output.data[p * 4] = lut[clampByte(y + 1.402 * cr)];
        output.data[p * 4 + 1] = lut[clampByte(y - 0.344136 * cb - 0.714136 * cr)];
        output.data[p * 4 + 2] = lut[clampByte(y + 1.772 * cb)];
      } else for (let channel = 0; channel < 3; channel++) {
        const offset = image.planar ? channel * count + i : i * 3 + channel;
        output.data[p * 4 + channel] = lut[image.bytes[start + offset]];
      }
      output.data[p * 4 + 3] = 255;
    }
    context.putImageData(output, 0, 0);
    return;
  }
  const reverse = (image.photometric === 'MONOCHROME1') !== invert;
  const range = 2 ** image.bitsStored;
  const key = [range,image.signed,image.slope,image.intercept,center,width,reverse];
  if (!lastWindow || !key.every((value,i)=>value===lastWindow.key[i])) {
    const lut = new Uint8Array(range);
    for (let i = 0; i < range; i++) {
      const sample = image.signed && i >= range / 2 ? i - range : i;
      const scaled = windowValue(sample * image.slope + image.intercept, center, width);
      lut[i] = reverse ? 255 - scaled : scaled;
    }
    lastWindow = {key,lut};
  }
  const {lut} = lastWindow;
  const stride = image.bitsAllocated / 8;
  const base = image.pixelOffset + frame * count * stride;
  for (let p = 0; p < w*h; p++) {
    const offset = base + (thumbnail ? source(p) : p)*stride;
    const raw = stride === 1 ? image.bytes[offset] : readWord(image, offset);
    const gray = lut[raw & (range - 1)];
    output.data[p * 4] = gray;
    output.data[p * 4 + 1] = gray;
    output.data[p * 4 + 2] = gray;
    output.data[p * 4 + 3] = 255;
  }
  context.putImageData(output, 0, 0);
}

export async function indexDicom(file, onJpeg) {
  const image = await parseDicom(file, onJpeg);
  if (image.directory) return image;
  if (image.kind === 'sbi') {
    const { file: source, ...metadata } = image;
    return metadata;
  }
  if (image.report) {
    const { dataset, file: source, ...metadata } = image;
    return metadata;
  }
  const { center, width } = defaultWindow(image);
  const { bytes, file: source, ...metadata } = image;
  return { ...metadata, windowCenter: center, windowWidth: width };
}

export async function readFrame(file, image, frame) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= image.frames) throw new Error('Požadovaný snímek neexistuje.');
  if (image.kind === 'sbiCT') {
    const start = image.channelOffset, end = start+image.channelLength;
    const block = image.packing
      ? (await unpackBlock(file,image,0,image.packing.originalSize)).subarray(start,end)
      : new Uint8Array(await file.slice(start,end).arrayBuffer());
    if (block.length !== image.channelLength) throw new Error('Neúplný blok SBI.');
    return { ...image, bytes: decodeSbi(block) };
  }
  if (image.jpeg) {
    const parts = image.fragments[frame];
    const start = parts[0].position, last = parts.at(-1), end = last.position + last.length;
    const block = new Uint8Array(await file.slice(start,end).arrayBuffer());
    if (block.length !== end-start) throw new Error('Neúplná data JPEG.');
    const bytes = await decodeJpeg(joinParts(block,parts,start), image);
    return { ...image, bytes, frames: 1, pixelOffset: 0 };
  }
  if (image.fragments) {
    const { position, length } = image.fragments[frame];
    const data = new Uint8Array(await file.slice(position, position + length).arrayBuffer());
    if (data.length !== length) throw new Error('Neúplná data RLE.');
    return { ...image, bytes: decodeRLE(data, image), frames: 1, pixelOffset: 0 };
  }
  const size = frameSize(image);
  const start = image.pixelOffset + frame * size;
  const bytes = image.packing ? await unpackBlock(file, image, frame, size)
    : new Uint8Array(await file.slice(start, start + size).arrayBuffer());
  if (bytes.length !== size) throw new Error('Neúplná obrazová data.');
  return { ...image, bytes:image.nativeBytes?displaySamples(bytes,image):bytes, frames: 1, pixelOffset: 0 };
}

export async function readReport(file, image) {
  if (image?.packing) file = new Blob([await unpackBlock(file, image, 0, image.packing.originalSize)]);
  const { dataset } = await parseDicom(file);
  if (!dataset) throw new Error('Soubor neobsahuje zprávu o dávce záření.');
  const charset = dataset.string('x00080005');
  const decoder = new TextDecoder(charset === 'ISO_IR 100' ? 'windows-1252' :
    charset === 'ISO_IR 101' ? 'iso-8859-2' : 'utf-8');
  function text(ds, tag) {
    const element = ds?.elements[tag];
    if (!element) return '';
    return decoder.decode(ds.byteArray.subarray(element.dataOffset, element.dataOffset + element.length)).trim();
  }
  const first = (ds, tag) => ds?.elements[tag]?.items?.[0]?.dataSet;
  const lines = [];
  function visit(ds, depth) {
    const kind = ds.string('x0040a040');
    const label = text(first(ds, 'x0040a043'), 'x00080104') || kind || 'Položka';
    let value = '';
    if (kind === 'NUM') {
      const measurement = first(ds, 'x0040a300');
      const units = first(measurement, 'x004008ea');
      const number = measurement?.string('x0040a30a');
      value = number ? [number, text(units, 'x00080100') || text(units, 'x00080104')].join(' ').trim()
        : text(first(ds, 'x0040a301'), 'x00080104') || 'Hodnota není dostupná';
    } else if (kind === 'CODE') {
      value = text(first(ds, 'x0040a168'), 'x00080104');
    } else if (kind !== 'CONTAINER') {
      const tag = { TEXT: 'x0040a160', DATETIME: 'x0040a120', DATE: 'x0040a121', TIME: 'x0040a122', UIDREF: 'x0040a124', PNAME: 'x0040a123' }[kind];
      value = tag ? text(ds, tag) : 'Nepodporovaný typ položky';
    }
    lines.push({ depth, label, value });
    for (const item of ds.elements.x0040a730?.items || []) visit(item.dataSet, depth + 1);
  }
  visit(dataset, 0);
  return lines;
}
