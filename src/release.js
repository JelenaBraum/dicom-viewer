export function releaseLabel(version, preview) {
  const development = version.includes('-');
  return `v${version} · ${preview ? (development ? 'TEST vývojové verze' : 'TEST vydané verze') : (development ? 'Vývojová verze' : 'Vydaná verze')}`;
}
