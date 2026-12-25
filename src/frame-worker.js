import { extractEntry } from './zip.js';
import { readFrame } from './dicom.js';

self.onmessage = async ({ data: { id, file, entry, image, frame } }) => {
  try {
    const result = await readFrame(entry ? await extractEntry(file, entry) : file, image, frame);
    self.postMessage({ id, bytes: result.bytes }, [result.bytes.buffer]);
  } catch {
    self.postMessage({ id });
  }
};
