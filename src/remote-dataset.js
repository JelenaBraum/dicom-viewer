// A self-hosted package may index files without loading their pixels at startup.
export function datasetCounts(records) {
  return records.reduce((counts, {image}) => {
    counts.files++;
    if (image.report) counts.reports++;
    else if (image.kind === 'sbi' || image.directory) counts.technical++;
    else counts.frames += image.frames;
    return counts;
  }, {files:0, frames:0, reports:0, technical:0});
}

export function datasetUrl(root, name) {
  if (!/^(?:manifest-v2\.json|(?:old\/f[0-9]{6}|[0-9]{6})\.dcm)$/.test(name))
    throw new Error('Neplatná cesta ke snímku.');
  const prefix=root.searchParams.get('app');
  if (prefix !== null) {
    if (prefix !== 'dataset/' || root.searchParams.size !== 1)
      throw new Error('Neplatná cesta ke snímkům.');
    const url=new URL(root);
    url.searchParams.set('app',prefix+name);
    return url;
  }
  return new URL(name,root);
}

export function remoteRecords(manifest, root) {
  if (manifest?.version !== 2 || !Array.isArray(manifest.files) ||
      manifest.files.length > 100000) throw new Error('Neplatný seznam snímků.');
  const records=[], keys=new Set();
  for (const entry of manifest.files) {
    if (!entry || typeof entry.path !== 'string' ||
        !/^dataset\/(?:old\/f[0-9]{6}|[0-9]{6})\.dcm$/.test(entry.path) ||
        typeof entry.size !== 'number' || !Number.isSafeInteger(entry.size) || entry.size <= 0 ||
        !entry.image || typeof entry.image.id !== 'string' ||
        !entry.image.id || keys.has(entry.image.id) ||
        !Number.isSafeInteger(entry.image.frames) || entry.image.frames < 1) {
      throw new Error('Neplatný seznam snímků.');
    }
    const url=datasetUrl(root,entry.path.slice('dataset/'.length));
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname))
      throw new Error('Neplatná cesta ke snímku.');
    keys.add(entry.image.id);
    records.push({key:entry.image.id,image:entry.image,size:entry.size,
      remote:{url:url.href,name:typeof entry.name==='string' ? entry.name : 'image.dcm'},
      persisted:false});
  }
  return records;
}

export async function remoteFile(item) {
  const response=await fetch(item.remote.url,{redirect:'error',cache:'no-store'});
  if (!response.ok) throw new Error('Soubor nelze načíst.');
  const blob=await response.blob();
  if (blob.size!==item.size) throw new Error('Soubor má neočekávanou velikost.');
  return new File([blob],item.remote.name);
}
