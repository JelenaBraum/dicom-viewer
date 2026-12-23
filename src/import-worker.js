import { indexDicom } from './dicom.js';
import { packFile, repackFile } from './compression.js';
import { extractEntry, zipEntries } from './zip.js';

let archive;
self.onmessage = async ({ data: { file, mode, repack, zip, entry } }) => {
  try {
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
  } catch {
    self.postMessage(zip || entry ? { archiveError: true } : null);
  }
};
