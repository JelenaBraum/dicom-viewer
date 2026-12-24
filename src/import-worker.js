import dicomParser from 'dicom-parser';
import { spatialTags } from './geometry.js';
import { ImageLimitError, indexDicom } from './dicom.js';
import { packFile, repackFile, restoreOriginal } from './compression.js';
import { extractEntry, zipEntries } from './zip.js';

let archive;
self.onmessage = async ({ data: { file, mode, repack, zip, entry, header, legacySbi } }) => {
  try {
    if (legacySbi) {
      const original = await restoreOriginal(file, legacySbi);
      const image = await indexDicom(original);
      if (image.id !== legacySbi.id || !['sbi','sbiCT'].includes(image.kind)) throw new Error();
      self.postMessage({ ...image, packing: legacySbi.packing });
      return;
    }
    if (header) {
      // Storage compression leaves the DICOM header intact.
      const bytes = new Uint8Array(await file.slice(0, header).arrayBuffer());
      self.postMessage(spatialTags(dicomParser.parseDicom(bytes, { untilTag: 'x7fe00010' })));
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
    const image = await indexDicom(file);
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
    if (error instanceof ImageLimitError) {
      self.postMessage({ limit: true });
      return;
    }
    self.postMessage(zip || entry ? { archiveError: true } : null);
  }
};
