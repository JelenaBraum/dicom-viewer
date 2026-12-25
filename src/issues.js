// Only fixed codes and known transfer syntax labels can leave the import UI.
const syntaxNames = new Map([
  ['1.2.840.10008.1.2.1.99', 'Deflate'],
  ...[['50','JPEG Baseline'], ['51','JPEG Extended'], ['57','JPEG Lossless'],
    ['70','JPEG Lossless'], ['80','JPEG-LS'], ['81','JPEG-LS'],
    ['90','JPEG 2000'], ['91','JPEG 2000']].map(([id,name]) => ['1.2.840.10008.1.2.4.' + id, name]),
]);
const messages = {
  NIFTI: 'Nepodporovaná varianta NIfTI. Zkuste jednosouborový číselný obraz .nii nebo .nii.gz.',
  OTHER: 'Bez rozpoznatelné hlavičky DICOM nebo NIfTI. Na CD bývají i jiné soubory.',
  CODEC: 'Nepodporované kódování. Zkuste nekomprimovaný export DICOM.',
  FORMAT: 'Tuto variantu DICOM zatím nelze zobrazit.',
  DAMAGED: 'Neúplná nebo poškozená data. Zkuste novou kopii souboru.',
  LIMIT: 'Překročen limit souboru, rozměrů obrazu nebo paměti dekodéru.',
  ZIP: 'Archiv nebo jeho část nelze rozbalit. Zkuste ho rozbalit v zařízení.',
  CATALOG: 'DICOMDIR je jen katalog. Přidejte složku včetně snímků.',
  DUPLICATE: 'Shodné kopie byly přeskočeny.',
  CONFLICT: 'Stejný identifikátor, jiný obsah. Původní kopie zůstala zachována. Ověřte zdroj.',
  UNVERIFIED: 'Shoda identifikátoru bez ověření obsahu. Obnovte stránku a zkontrolujte studii.',
  STORAGE: 'Ukládání selhalo. Zkontrolujte volné místo a oprávnění prohlížeče.',
  UNKNOWN: 'Příčinu se nepodařilo určit. Zkuste soubor otevřít samostatně.',
};

export class ImportError extends Error {
  constructor(code, message, syntax) {
    super(message);
    this.code = code;
    this.encoding = syntaxNames.get(syntax);
  }
}

export function importIssues() {
  const counts = new Map();
  return {
    add(code, encoding) {
      if (typeof code !== 'string' || !Object.hasOwn(messages, code)) code = 'UNKNOWN';
      const known = code === 'CODEC' && [...syntaxNames.values()].includes(encoding);
      const key = known ? code + ' / ' + encoding : code;
      counts.set(key, (counts.get(key) || 0) + 1);
    },
    lines() {
      return Array.from(counts, ([key, count]) => {
        const [code, encoding] = key.split(' / ');
        return (encoding ? encoding + ' · ' : '') + messages[code] + ' (' + count + ')';
      });
    },
    codes() { return [...counts.keys()].join('\n'); },
  };
}
