import { readNifti } from './nifti.js';
import dicomParser from 'dicom-parser';
import { spatialTags } from './geometry.js';
import { acquisitionDate, indexDicom } from './dicom.js';
import { ImportError } from './issues.js';
import { packFile, repackFile, restoreOriginal, sameBytes } from './compression.js';
import { extractEntry, zipEntries } from './zip.js';

let archive, lastInput;
self.onmessage = async ({ data: { file, mode, repack, zip, entry, header, dateHeader, legacySbi, compare } }) => {
  try {
    if (compare) {
      if (compare.entry) compare.file = await extractEntry(compare.file, compare.entry);
      const match = lastInput.size === (compare.image.packing?.originalSize ?? compare.file.size) &&
        await sameBytes(lastInput, await restoreOriginal(compare.file, compare.image));
      self.postMessage(match ? 'DUPLICATE' : 'CONFLICT');
      return;
    }
    lastInput = null;
    if (legacySbi) {
      const original = await restoreOriginal(file, legacySbi);
      const image = await indexDicom(original);
      if (image.id !== legacySbi.id || !['sbi','sbiCT'].includes(image.kind)) throw new Error();
      self.postMessage({ ...image, packing: legacySbi.packing });
      return;
    }
    if (header || dateHeader) {
      // Storage compression leaves the DICOM header intact.
      const bytes = new Uint8Array(await file.slice(0, header || dateHeader).arrayBuffer());
      const dataset = dicomParser.parseDicom(bytes, { untilTag: 'x7fe00010' });
      self.postMessage(header ? spatialTags(dataset) : acquisitionDate(dataset) || null);
      return;
    }
    if (repack) {
      self.postMessage(await repackFile(file, repack, mode));
      return;
    }
    if (zip) {
      archive = file;
      self.postMessage({ entries: await zipEntries(file) });
      return;
    }
    if (entry) file = await extractEntry(archive, entry);
    // Requests are serial. Keep just this source for an optional UID comparison.
    lastInput = file;
    const nifti=await readNifti(file,mode,(done,total)=>self.postMessage({niftiProgress:true,done,total}));
    if (nifti) { self.postMessage(nifti); return; }
    const image = await indexDicom(file, () => self.postMessage('JPEG_START'));
    if (image.directory) {
      self.postMessage({ image });
      return;
    }
    try {
      const packed = await packFile(file, image, mode);
      self.postMessage({ image: packed.image, packed: packed.file === file && !entry ? null : packed.file });
    } catch {
      self.postMessage({ image, packed: entry ? file : null, fallback: true });
    }
  } catch (error) {
    if (compare) self.postMessage('UNVERIFIED');
    else if (legacySbi || repack || header || dateHeader) self.postMessage(null);
    else if (error instanceof ImportError) self.postMessage({ code: error.code, encoding: error.encoding });
    else self.postMessage({ code: zip || (entry && !lastInput) ? 'ZIP' : 'UNKNOWN' });
  }
};
