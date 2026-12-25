import { loadRecord } from './storage.js';

let decoder;
let serial = 0;
const jobs = new Map();

// Read the file and its block offsets from one record, even if a different
// tab changed the storage compression after the study list was built.
export async function decodeFrame({ item, frame }) {
  const record = item.file ? item : await loadRecord(item.key);
  const image = record.image ?? item.image;
  if (!decoder) {
    decoder = new Worker(new URL('./frame-worker.js', import.meta.url), { type: 'module' });
    decoder.onmessage = ({ data: { id, bytes } }) => {
      const job = jobs.get(id);
      if (!job) return;
      clearTimeout(job.timer);
      jobs.delete(id);
      if (bytes) job.resolve(bytes);
      else job.reject(new Error('Nečitelný snímek.'));
    };
    const worker = decoder;
    decoder.onerror = () => {
      if (decoder !== worker) return;
      decoder.terminate();
      decoder = null;
      for (const job of jobs.values()) {
        clearTimeout(job.timer);
        job.reject(new Error('Dekódování selhalo.'));
      }
      jobs.clear();
    };
  }
  const bytes = await new Promise((resolve, reject) => {
    const id = ++serial;
    decoder.postMessage({ id, file: record.file, entry: record.entry, image, frame });
    const timer = image.jpeg ? setTimeout(decoder.onerror, 30000) : undefined;
    jobs.set(id, { resolve, reject, timer });
  });
  return { ...image, bytes, frames: 1, pixelOffset: 0 };
}
