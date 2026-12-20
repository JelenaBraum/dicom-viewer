import dicomParser from 'dicom-parser';

const supportedSyntaxes = new Set([
  '1.2.840.10008.1.2',
  '1.2.840.10008.1.2.1',
]);

function numberValue(dataset, tag, fallback) {
  const value = Number.parseFloat(dataset.string(tag));
  return Number.isFinite(value) ? value : fallback;
}

export async function parseDicom(file) {
  let bytes;
  let dataset;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
    dataset = dicomParser.parseDicom(bytes);
  } catch {
    throw new Error('Soubor se nepodařilo načíst jako DICOM.');
  }
  const syntax = dataset.string('x00020010');
  if (syntax && !supportedSyntaxes.has(syntax)) {
    throw new Error('Tento formát nebo komprese snímku zatím nejsou podporovány.');
  }
  const rows = dataset.uint16('x00280010');
  const columns = dataset.uint16('x00280011');
  const bitsAllocated = dataset.uint16('x00280100');
  const bitsStored = dataset.uint16('x00280101') || bitsAllocated;
  const highBit = dataset.uint16('x00280102');
  const signed = dataset.uint16('x00280103') === 1;
  const samples = dataset.uint16('x00280002') || 1;
  const photometric = dataset.string('x00280004');
  const frames = numberValue(dataset, 'x00280008', 1);
  const pixels = dataset.elements.x7fe00010;
  if (!rows || !columns || !Number.isInteger(frames) || frames < 1 || samples !== 1 ||
      ![8, 16].includes(bitsAllocated) || bitsStored < 1 || bitsStored > bitsAllocated ||
      (highBit != null && highBit !== bitsStored - 1) ||
      !['MONOCHROME1', 'MONOCHROME2'].includes(photometric) || !pixels || pixels.encapsulatedPixelData) {
    throw new Error('Uspořádání obrazových dat tohoto souboru není podporováno.');
  }
  const requiredBytes = rows * columns * frames * (bitsAllocated / 8);
  if (!Number.isSafeInteger(requiredBytes) || pixels.length < requiredBytes || pixels.dataOffset + requiredBytes > bytes.length) {
    throw new Error('Obrazová data jsou neúplná nebo poškozená.');
  }
  const studyId = dataset.string('x0020000d') || `study:${file.name}`;
  const seriesId = dataset.string('x0020000e') || `series:${studyId}`;
  const id = dataset.string('x00080018') || `instance:${seriesId}:${file.name}:${file.size}:${file.lastModified}`;
  return {
    id, studyId, seriesId, file, rows, columns, frames, bitsAllocated, bitsStored, signed,
    studyLabel: dataset.string('x00081030') || 'Studie',
    seriesLabel: dataset.string('x0008103e') || 'Série',
    instanceNumber: numberValue(dataset, 'x00200013', 0),
    slope: numberValue(dataset, 'x00281053', 1),
    intercept: numberValue(dataset, 'x00281052', 0),
    windowCenter: numberValue(dataset, 'x00281050', NaN),
    windowWidth: numberValue(dataset, 'x00281051', NaN),
    photometric, bytes, pixelOffset: pixels.dataOffset,
  };
}

function pixelValue(image, index) {
  const offset = image.pixelOffset + index * (image.bitsAllocated / 8);
  let value = image.bytes[offset];
  if (image.bitsAllocated === 16) value |= image.bytes[offset + 1] << 8;
  const range = 2 ** image.bitsStored;
  value %= range;
  if (image.signed && value >= range / 2) value -= range;
  return value * image.slope + image.intercept;
}

export function defaultWindow(image) {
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

export function renderDicom(canvas, image, { frame = 0, center, width, invert = false } = {}) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= image.frames) throw new Error('Požadovaný snímek neexistuje.');
  if (!Number.isFinite(center) || !Number.isFinite(width) || width < 1) ({ center, width } = defaultWindow(image));
  canvas.width = image.columns;
  canvas.height = image.rows;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Snímek se nepodařilo zobrazit.');
  const output = context.createImageData(image.columns, image.rows);
  const count = image.rows * image.columns;
  for (let i = 0; i < count; i++) {
    const value = pixelValue(image, frame * count + i);
    const scaled = width === 1 ? (value > center - 0.5 ? 255 : 0) :
      Math.round(Math.max(0, Math.min(1, (value - (center - 0.5)) / (width - 1) + 0.5)) * 255);
    const gray = (image.photometric === 'MONOCHROME1') !== invert ? 255 - scaled : scaled;
    output.data[i * 4] = gray;
    output.data[i * 4 + 1] = gray;
    output.data[i * 4 + 2] = gray;
    output.data[i * 4 + 3] = 255;
  }
  context.putImageData(output, 0, 0);
}
