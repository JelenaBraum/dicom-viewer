const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('dicom-viewer', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'key' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transaction(mode, action) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const result = action(tx.objectStore('files'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
export async function loadFiles() {
  const records = [];
  await transaction('readonly', store => {
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const { key, image, indexVersion } = cursor.value;
      records.push({ key, image, indexVersion });
      cursor.continue();
    };
  });
  return records;
}
export async function loadFile(key) {
  const record = await transaction('readonly', store => store.get(key));
  if (!record) throw new Error('Soubor nebyl nalezen.');
  return record.file;
}
export const saveFile = record => transaction('readwrite', store => store.put(record));
export const deleteFiles = keys => transaction('readwrite', store => keys.forEach(key => store.delete(key)));
export const clearFiles = () => transaction('readwrite', store => store.clear());
