let database;
const openDatabase = () => database ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('dicom-viewer', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'key' });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transaction(mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const result = action(tx.objectStore('files'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = event => reject(event.target.error ?? tx.error);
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
      const { key, image, indexVersion, file } = cursor.value;
      records.push({ key, image, indexVersion, size: file.size });
      cursor.continue();
    };
  });
  return records;
}
export async function loadRecord(key) {
  const record = await transaction('readonly', store => store.get(key));
  if (!record) throw new Error('Soubor nebyl nalezen.');
  return record;
}
export const loadFile = async key => (await loadRecord(key)).file;
// A concurrent import from another tab must never overwrite an existing UID.
export const saveFile = record => transaction('readwrite', store => store.add(record));
// A conversion must never bring back a study deleted in another tab.
export const replaceFile = record => transaction('readwrite', store => {
  const request = store.getKey(record.key);
  request.onsuccess = () => {
    if (request.result === undefined) store.transaction.abort();
    else store.put(record);
  };
});
export const deleteFiles = keys => transaction('readwrite', store => keys.forEach(key => store.delete(key)));
export const clearFiles = () => transaction('readwrite', store => store.clear());
