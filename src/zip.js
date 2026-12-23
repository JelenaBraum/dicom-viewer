// Read the ZIP central directory, then open a single entry at a time in the
// import worker. Paths never leave the archive or reach the filesystem.
const MiB = 1024 ** 2;
const fail = () => { throw new Error('Poškozený nebo nepodporovaný ZIP.'); };
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
async function view(file, start, size) {
  const data = await file.slice(start, start + size).arrayBuffer();
  if (data.byteLength !== size) fail();
  return new DataView(data);
}

export async function zipEntries(file) {
  const length = Math.min(file.size, 65557);
  const tail = await view(file, file.size - length, length);
  let p = length - 22;
  while (p >= 0 && (tail.getUint32(p, true) !== 0x06054b50 || p + 22 + tail.getUint16(p + 20, true) !== length)) p--;
  if (p < 0 || tail.getUint32(p + 4, true) !== 0) fail();
  const count = tail.getUint16(p + 10, true);
  const size = tail.getUint32(p + 12, true);
  const offset = tail.getUint32(p + 16, true);
  if (count !== tail.getUint16(p + 8, true) || count > 20000 || size > 16 * MiB ||
      offset + size !== file.size - length + p) fail();
  const directory = await view(file, offset, size);
  const entries = [];
  let total = 0;
  p = 0;
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (directory.getUint32(p, true) !== 0x02014b50) fail();
    const flags = directory.getUint16(p + 8, true);
    const method = directory.getUint16(p + 10, true);
    const crc = directory.getUint32(p + 16, true);
    const compressed = directory.getUint32(p + 20, true);
    const bytes = directory.getUint32(p + 24, true);
    const nameSize = directory.getUint16(p + 28, true);
    const local = directory.getUint32(p + 42, true);
    if (nameSize > 2048 || directory.getUint16(p + 34, true) !== 0) fail();
    const name = decoder.decode(new Uint8Array(directory.buffer, p + 46, nameSize)).replaceAll('\\', '/');
    p += 46 + nameSize + directory.getUint16(p + 30, true) + directory.getUint16(p + 32, true);
    total += bytes;
    if ((flags & 1) || ![0, 8].includes(method) || local + 30 + compressed > offset ||
        bytes > 256 * MiB || total > 8192 * MiB || bytes > 1000 * compressed ||
        name.startsWith('/') || name.includes(':') || name.includes('\0') || name.split('/').includes('..')) fail();
    if (!name.endsWith('/') && !name.startsWith('__MACOSX/') && bytes) {
      entries.push({ name, local, method, crc, bytes, compressed, end: offset });
    }
  }
  if (p !== size) fail();
  return entries;
}

export async function extractEntry(file, entry) {
  const { local, method, compressed, bytes, crc, name, end } = entry;
  const header = await view(file, local, 30);
  if (header.getUint32(0, true) !== 0x04034b50 || header.getUint16(8, true) !== method ||
      (header.getUint16(6, true) & 1)) fail();
  const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  if (start + compressed > end) fail();
  let stream = file.slice(start, start + compressed).stream();
  if (method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let used = 0, sum = 0xffffffff;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    used += value.length;
    if (used > bytes) { await reader.cancel(); fail(); }
    for (let i = 0; i < value.length; i++) sum = table[(sum ^ value[i]) & 255] ^ (sum >>> 8);
    chunks.push(value);
  }
  if (used !== bytes || (~sum >>> 0) !== crc) fail();
  return new File(chunks, name, { lastModified: 0 });
}
