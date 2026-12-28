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
      const { key, image, indexVersion, file, draft, annotation, generation } = cursor.value;
      records.push({ key, image, indexVersion, generation, draftId:draft?.id, annotation, size: file.size });
      cursor.continue();
    };
  });
  return records;
}
export async function loadRecord({key,generation}) {
  const record = await transaction('readonly', store => store.get(key));
  if (!record || record.generation!==generation) throw new Error('Soubor nebyl nalezen.');
  return record;
}
export const loadFile = async item => (await loadRecord(item)).file;
// A concurrent import from another tab must never overwrite an existing UID.
// A volume is all-or-nothing even if a quota or concurrent import interrupts the transaction.
export const saveVolume = records => transaction('readwrite',store=>{
  try { for (const record of records) store.add(record); }
  catch { store.transaction.abort(); }
});
export const saveFile = record => transaction('readwrite', store => store.add(record));
// A conversion must never bring back a study deleted in another tab.
export const replaceFile = record => transaction('readwrite', store => {
  const request = store.get(record.key);
  request.onsuccess = () => {
    if (!request.result || request.result.generation!==record.generation) store.transaction.abort();
    else store.put({ ...record, draft:request.result.draft, annotation:request.result.annotation,
      generation:request.result.generation });
  };
});
// Reject the entire deletion if a different tab replaced a slice or saved a newer draft.
export const deleteFiles = items => transaction('readwrite', store => {
  for (const {key,generation,draftId} of items) {
    const request=store.get(key);
    request.onsuccess=()=>{
      const record=request.result;
      if (!record || record.generation!==generation || record.draft?.id!==draftId) store.transaction.abort();
      else store.delete(key);
    };
  }
});
export const clearFiles = () => transaction('readwrite', store => store.clear());

export async function writeAnnotation(anchor, annotation) {
  const expected = anchor.annotation?.id;
  // Detach the stored Blob before replacing its own IndexedDB entry,
  // as with mask drafts. Reusing the stored backing file can lose it in WebKit.
  const before = await loadRecord(anchor);
  const copy = new Blob([await before.file.arrayBuffer()], {type:before.file.type});
  await transaction('readwrite', store => {
    const request = store.get(anchor.key);
    request.onsuccess = () => {
      const record = request.result;
      if (!record || record.generation !== anchor.generation || record.annotation?.id !== expected ||
          record.file.size !== before.file.size || JSON.stringify(record.image) !== JSON.stringify(before.image)) {
        store.transaction.abort();
        return;
      }
      record.file = copy;
      if (annotation) record.annotation = annotation;
      else delete record.annotation;
      store.put(record);
    };
  });
  anchor.annotation = annotation;
}

// Attach one packed draft to the first physical slice. Study deletion then
// removes it atomically, including in older versions of the viewer.
export async function writeDraft(anchor, draft) {
  const expected=anchor.draftId;
  const before=await loadRecord(anchor);
  const copy=new Blob([await before.file.arrayBuffer()],{type:before.file.type});
  await transaction('readwrite',store=>{
    const request=store.get(anchor.key);
    request.onsuccess=()=>{
      const record=request.result;
      if (!record || record.draft?.id!==expected || record.generation!==anchor.generation ||
          record.file.size!==before.file.size || JSON.stringify(record.image)!==JSON.stringify(before.image)) {
        store.transaction.abort();
        return;
      }
      record.file=copy;
      if (draft) record.draft=draft;
      else delete record.draft;
      store.put(record);
    };
  });
  anchor.draftId=draft?.id;
}
