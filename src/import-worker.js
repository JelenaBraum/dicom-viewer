import { indexDicom } from './dicom.js';
import { packFile } from './compression.js';

self.onmessage = async ({ data: { file, mode } }) => {
  try {
    const image = await indexDicom(file);
    try {
      const packed = await packFile(file, image, mode);
      self.postMessage({ image: packed.image, packed: packed.file === file ? null : packed.file });
    } catch {
      self.postMessage({ image, fallback: true });
    }
  } catch {
    self.postMessage(null);
  }
};
