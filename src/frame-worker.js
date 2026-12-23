import { readFrame } from './dicom.js';

self.onmessage = async ({ data: { id, file, image, frame } }) => {
  try {
    const result = await readFrame(file, image, frame);
    self.postMessage({ id, bytes: result.bytes }, [result.bytes.buffer]);
  } catch {
    self.postMessage({ id });
  }
};
