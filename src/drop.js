export async function droppedFiles(transfer) {
  // Capture all handles before the drop event loses access to the data store.
  const entries = Array.from(transfer.items || [])
    .filter(item => item.kind === 'file')
    .map(item => item.webkitGetAsEntry?.() || item.getAsFile());
  if (!entries.length) return Array.from(transfer.files);
  const files = [];
  async function visit(entry) {
    if (!entry) throw new Error('Nečitelná položka');
    if (entry.isDirectory) {
      const reader = entry.createReader();
      while (true) {
        const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        for (const child of batch) await visit(child);
      }
    } else {
      files.push(entry.isFile ? await new Promise((resolve, reject) => entry.file(resolve, reject)) : entry);
    }
  }
  for (const entry of entries) await visit(entry);
  return files;
}
