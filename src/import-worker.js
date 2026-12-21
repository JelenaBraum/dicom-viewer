import { indexDicom } from './dicom.js';

self.onmessage = async ({ data: file }) => {
  try {
    self.postMessage(await indexDicom(file));
  } catch {
    // Never send parser errors, file names or raw datasets to the UI.
    self.postMessage(null);
  }
};
