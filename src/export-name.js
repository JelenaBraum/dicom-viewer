// Keep readable series labels while excluding paths, controls and reserved names.
export function safeName(value, fallback = 'serie') {
  let name = String(value ?? '').normalize('NFC')
    .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/gu, ' ').replace(/^[. ]+|[. ]+$/g, '');
  name = Array.from(name).slice(0, 100).join('').replace(/[. ]+$/g, '');
  if (!name) return fallback;
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) name = '_' + name;
  return name;
}

export function seriesName(items) {
  const anchor = items.reduce((best, item) => !best || item.key < best.key ? item : best, null);
  const title = anchor?.annotation?.title?.trim();
  return safeName(title || anchor?.image?.seriesLabel);
}

export function exportName(items, suffix, extension) {
  return `${seriesName(items)}-${suffix}.${extension}`;
}
