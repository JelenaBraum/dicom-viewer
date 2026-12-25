import { distribution } from './tones.js';
import { extractEntry } from './zip.js';
import { readFrame } from './dicom.js';

self.onmessage = async ({ data: { id, file, entry, image, frame, histogram } }) => {
  try {
    const result = await readFrame(entry ? await extractEntry(file, entry) : file, image, frame);
    const stats = histogram ? distribution({ ...result, pixelOffset: 0 }) : undefined;
    self.postMessage({ id, bytes: result.bytes, stats }, [result.bytes.buffer]);
  } catch {
    self.postMessage({ id });
  }
};
