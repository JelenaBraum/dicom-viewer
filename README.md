# DICOM Viewer

Stabilní vydání **0.21.2** (1. 1. 2027).

Verze 0.21.2 přidává vykreslování povrchových modelů i objemu přes Three.js / WebGL2. V okně 3D zvolte **Objem** nebo **Povrch** a **Vykreslování → Automaticky (GPU)**; pod touto volbou se zobrazí skutečně použitý renderer. Lze přepnout na **CPU**. Při nepodporované grafice, výpadku kontextu nebo překročení limitů GPU aplikace použije CPU. Tvorba modelu zůstává na CPU. PNG, STL a GLB používají dosavadní export. Three.js se načítá až při otevření 3D, ze stejného webu; zpracování zůstává na zařízení.

GPU geometrie má limit 64 MiB, objemové textury včetně masky 192 MiB (nejde o limit celkové paměti aplikace). Původní 8/16bitové vzorky se nahrávají bez rozšíření na float kopii. Kamera využívá již nahranou síť nebo objem; změna masky či parametrů model znovu sestaví. Při problémech zkuste volbu CPU. Audit skutečného sestaveného workeru se syntetickými daty lze spustit příkazem `node test/gpu.js chrome edge firefox webkit mobile` a `node test/volume-gpu.js chrome edge firefox webkit mobile` s dostupným Playwrightem. WebKit a mobilní emulace nenahrazují skutečné Safari a Samsung Internet.

Vývojová **0.22.0-dev.2** v [odděleném testovacím vieweru](https://jelenalab.github.io/dicom-viewer/) přidává vykreslování povrchových modelů i objemu přes Three.js / WebGL2. V okně 3D zvolte **Objem** nebo **Povrch** a **Vykreslování → Automaticky (GPU)**; pod touto volbou se zobrazí skutečně použitý renderer. Lze přepnout na **CPU**. Při nepodporované grafice, výpadku kontextu nebo překročení limitů GPU aplikace použije CPU. Tvorba modelu zůstává na CPU. PNG, STL a GLB používají dosavadní export. Three.js se načítá až při otevření 3D, ze stejného webu; zpracování zůstává na zařízení.

GPU geometrie má limit 64 MiB, objemové textury včetně masky 192 MiB (nejde o limit celkové paměti aplikace). Původní 8/16bitové vzorky se nahrávají bez rozšíření na float kopii. Kamera využívá již nahranou síť nebo objem; změna masky či parametrů model znovu sestaví. Při problémech zkuste volbu CPU. Audit skutečného sestaveného workeru se syntetickými daty lze spustit příkazem `node test/gpu.js chrome edge firefox webkit mobile` a `node test/volume-gpu.js chrome edge firefox webkit mobile` s dostupným Playwrightem. WebKit a mobilní emulace nenahrazují skutečné Safari a Samsung Internet.

## [Otevřít prohlížeč DICOM](https://jelenabraum.github.io/dicom-viewer/)

Prohlédněte si snímky z CT, magnetické rezonance nebo rentgenu ve formátu DICOM nebo NIfTI bez instalace a registrace. Přímo na stránce najdete **Nápovědu**. Aplikace slouží k orientačnímu prohlížení, není určena k diagnostice.

Prohlížeč podporuje také NIfTI-1 a NIfTI-2 (jednosouborové `.nii` a `.nii.gz`). Stačí přetáhnout soubor, formát se rozpozná automaticky. Každý objem 4D souboru má vlastní sérii. U stejně velkých studií pomůže rozlišovací kód za rozměry. Pokud nelze ověřit prostorovou orientaci, zůstanou dostupné původní řezy bez MPR a 3D.

Podporujeme skalární 2D až 4D data (8/16/32bitová celá čísla a konečné hodnoty float32/64), do 256 MiB před i po rozbalení, nejvýše 8 192 řezů celkem a 512 objemů. Dvojice .hdr/.img, komplexní a barevná data zatím neotevřeme. Relativní intenzity používají pro zobrazení společnou 16bitovou škálu souboru. Aplikace uchovává vzorky a vybrané údaje pro zobrazení, proto si originál ponechte. U zvířat počítejte s lidským označením směrů.

**Použijte vlastní zařízení.** V běžném režimu import uloží místní kopie včetně osobních údajů. I po zavření stránky je může otevřít každý se stejným profilem prohlížeče.

1. Otevřete odkaz výše, v nabídce **Komprese** vyberte způsob uložení a klikněte na **Přidat snímky** nebo **Vybrat složku**.
2. Složku včetně podsložek můžete také přetáhnout přímo do stránky. Vlastní server nepotřebujete. Vyberte jeden nebo více souborů DICOM nebo NIfTI ze svého zařízení. Můžete vybrat i soubor ZIP. Pokud máte katalog DICOMDIR, přidejte celou složku včetně odkazovaných souborů.
3. Import běží na pozadí. Tlačítkem **Zastavit** ho přerušíte po aktuálním souboru. Už uložené snímky zůstanou dostupné. Počet snímků zahrnuje jednotlivé obrazy ve vícesnímkových souborech. Zprávy, katalogy a nepodporované podklady SBI se do něj nepočítají. Jde o výsledek indexování, úplné dekódování probíhá při prohlížení.
4. První série se otevře automaticky. Další vyberete v seznamu **Studie**. Kolečkem nad obrazem nebo šipkami procházejte snímky, podle potřeby upravte jas, kontrast nebo zvětšení.

Aplikace zpracovává snímky přímo v prohlížeči a nikam je neodesílá. V běžném režimu je uloží do místního úložiště (IndexedDB). Pro odstranění kopií zavřete ostatní karty s aplikací, v poslední klikněte na **Smazat vše** a potvrďte. Originály na disku zůstanou beze změny.

Pokud vám prohlížeč pomohl, můžete [podpořit jeho další vývoj](https://buymeacoffee.com/jelenabraum). Příspěvek je dobrovolný a nemá vliv na používání aplikace.

### Popisy a exporty

Pod sérií otevřete **Název a poznámka** a zvolte **Uložit popis**. V běžném režimu se popis uloží spolu se studií, v režimu **Jen teď** platí pouze do zavření stránky. **Stáhnout popisy (.json)** uloží souhrn do počítače; soubor obsahuje popisy a identifikátory sérií, nikoli snímky. Automatický import popisů zatím není podporovaný.

**Stáhnout snímek PNG** uloží celý aktuální snímek v původním rozlišení, s otočením, zrcadlením a viditelnou maskou. MPR nabízí **Stáhnout tři řezy PNG**, 3D **Stáhnout pohled PNG**. Archiv **ZIP PNG** používá výchozí obrazové nastavení jednotlivých snímků a neobsahuje rozpracované masky. Názvy souborů jedné série vycházejí přednostně z vašeho uloženého názvu.

Ve 3D použijte **Posouvat**, Shift + tažení, šipky nebo malý navigační náhled. **Přizpůsobit pohled** vrátí kameru na střed a 100% zvětšení. Posun ovlivňuje PNG, nikoli geometrii exportovaného STL/GLB. Tu určuje nastavení povrchu a Ořezu. Model není automaticky připravený pro 3D tisk.

### Procházení sérií a práce s maskami

**Co je nového?** u čísla verze otevře místní přehled posledního stabilního vydání.

- **Nástroje → Masky** nabízí podle série vstup do 3D povrchu, prázdnou masku u CT, MR a NIfTI nebo načtení uložené masky. **Jak na masky?** otevře obrázkový návod. Po sbalení Nástrojů zůstane editor nad snímkem.
- **3D → Povrch → Vytvořit masku** přenese výběr před vyhlazením do původních řezů pravidelné CT nebo MR série v plném rozlišení (mimo SBI). U MR je práh relativní k obrazovému oknu. Štětec a guma upravují jeden řez, historie pojme až 40 tahů podle velikosti řezu. **Objem** promítá aktivní vrstvu růžově i přes zakryté části. Zmenšený náhled může vynechat jemné úpravy.
- V **MPR** lze zapnout nebo vypnout růžový překryv aktivní vrstvy. Při příliš složitém povrchu vyzkoušejte **Ořez → Středních 50 %**. Výřez omezí každou osu na prostřední polovinu. **Celý rozsah** vrátí původní hranice.
- **Rozdělit** používá dva body na jednom řezu. Výběr se šíří v celé masce po šesti sousedech, bez vážení fyzické rozteče. Druhá část přejde do volné vrstvy. Zkontrolujte výsledek po řezech, hlavně u silných řezů. Vrátit lze poslední rozdělení. Tři vrstvy se nepřekrývají.
- **Nová maska na řezu** zapne štětec bez nutnosti vytvořit povrch. **Popředí a pozadí** vybere na jednom řezu propojené body s intenzitou bližší prvnímu vzorku než druhému. Nahradí aktivní vrstvu na tomto řezu. Ve 3D porovnejte povrch aktivní vrstvy bez vyhlazení a po dvou průchodech. Vyhlazení nepřepisuje vrstvy.
- **Uložit masku** uloží jednu kopii tří vrstev na sérii v místním profilu bez historie. Po úpravě uložení opakujte. **Načíst masku** ověří shodu série. **Smazat uloženou masku** ponechá otevřenou pracovní kopii a snímky. Smazání studie smaže i její masku. Při obnovení stránky se neuložené změny ztratí, stejně jako při zavření karty. V režimu Jen teď a u balíčku jsou úpravy dočasné.
- **Otevřít vyšetření** umožní vybrat soubory nebo složku. Na sdíleném počítači zvolte před výběrem **Jen teď**. Kompresi najdete v nabídce **Výkon a úložiště**.
- **Skrýt studie** uvolní místo pro obraz. Seznam vrátíte tlačítkem **Zobrazit studie**. Klávesou Tab se dostanete i k odkazu **Přejít na snímek**.
- Vyhledejte název studie, série nebo typ vyšetření i bez diakritiky. **Zobrazit vše** zruší hledání i skrytí technických sérií. Filtr nemění rozsah mazání. Smaže se celá vybraná studie včetně skrytých sérií.
- Miniatury se vytvářejí z prostředního snímku viditelných sérií. Při přepínání v téže kartě se obnoví poslední zobrazený snímek. Po obnovení stránky se poloha nepamatuje.
- Počet fází vychází z různých časových pozic v jedné sérii. Upozornění na mezeru mezi řezy je orientační. Chybějící začátek ani konec série z roztečí určit nelze.
- **Přehrát** spustí vícesnímkový soubor. Při rychlosti 1× se použije časování DICOM, pokud je čitelné. Jinak se použije 8 snímků za sekundu. Skutečné tempo závisí na výkonu. Starší uložené položky mohou postrádat časování. Pro přehrání s časováním otevřete originál v režimu **Jen teď**.

### Dočasné prohlížení

- [Jen teď](https://jelenabraum.github.io/dicom-viewer/?mode=temp) umožňuje prohlížení bez zápisu studií do databáze. Pro přímé otevření bez načtení uložených studií použijte tento odkaz.
- Při importu se zpracovává vždy jeden soubor. Dočasný režim si ponechá odkazy na vybrané soubory a položky ZIP rozbaluje podle potřeby. Listování archivem proto může být pomalejší. Obnovením stránky se dočasná série zavře. Návrat do běžného režimu znovu načte uložené studie. Ostatní karty se nemění. Nejde o záruku bezpečného vymazání dat ze zařízení.

### JPEG Baseline

Podporované jsou 8bitové snímky bez znaménka (MONOCHROME1/2, RGB, YBR_FULL a YBR_FULL_422), včetně vícesnímkových souborů a snímků rozdělených na více fragmentů. Import prověří strukturu každého snímku. První snímek dekóduje hned, ostatní při listování. Chyba uvnitř dat se tak může projevit až při zobrazení. Samostatné soubory JPG nelze otevřít.

Jeden snímek musí mít jeden sekvenční průchod a nejvýše 32 MiB komprimovaných dat. Limit je 65 536 fragmentů na soubor, 524 288 bloků 8 × 8 na snímek a 224 MiB pro alokace sledované dekodérem. Zpracování JPEG v pracovním vlákně má časový limit 30 sekund. Starší verze tyto série nezobrazí. Originály si ponechte.

### Když se něco nenačte

V části **Studie** otevřete **Podrobnosti importu**. Najdete tam důvody přeskočení souborů a doporučený postup. **Kopírovat kódy** přenese do schránky jen verzi aplikace, kódy potíží a případně rozpoznané kódování. Pokud prohlížeč kopírování nepovolí, označený text zkopírujte ručně. Aplikace sama žádné hlášení neposílá.

Při stejném identifikátoru prohlížeč porovná obsah celých souborů včetně hlaviček. Odlišné kódování může vyvolat konflikt i při stejných pixelech. Původní kopie zůstane uložená. Pokud ji mezitím přidala jiná karta, obnovte stránku a zkontrolujte studii. Při hlášení potíží neposílejte soubory ani snímky obrazovky.

### Ovládání obrazu

Snímek posunete tažením myší nebo prstem. Posuvníkem **Zvětšení** přiblížíte oblast uprostřed obrazu. Tlačítko **Přizpůsobit** vrátí celý snímek do středu a upraví jeho velikost podle okna.

- **Jas** a **Kontrast** upravíte posuvníky, zadáním středu a šířky okna nebo tažením pravým tlačítkem myši. Svislý pohyb mění střed, vodorovný šířku. Menší šířka znamená větší kontrast.
- **Původní** použije okno uložené v souboru, případně výchozí rozsah snímku. **Automaticky** nastaví okno podle aktuálního řezu a omezí vliv krajních hodnot. U vhodných CT jsou dostupné také orientační předvolby pro kosti, plíce, mozek, měkké tkáně a cévy. Ruční nastavení zůstává při listování stejné.
- **Nástroje** obsahují histogram vstupních intenzit, inverzi, otáčení, zrcadlení a lupu. Histogram a automatika využívají vzorek nejvýše 65 536 pixelů, u barevných snímků jasovou složku. Označení rotace a zrcadlení se vztahuje k původnímu obrazu, neurčuje anatomickou stranu.
- Přibližujte pomocí Ctrl + kolečka nebo dvěma prsty. **Přizpůsobit** obnoví polohu, orientaci a velikost. **Obnovit** vrátí původní okno a vypne inverzi. Úpravy mění jen zobrazení.
- Klávesy ← a → přepínají snímky. F přepíná celou obrazovku, I inverzi a L lupu. R obnoví okno a 0 přizpůsobí obraz.

### 3D zobrazení CT a MR

**Vlastní 3D rekonstrukce jsou ve vývoji.** V modelu mohou chybět jemné detaily, sousední struktury mohou splynout a po změně prahu může zůstat zobrazený poslední úspěšný náhled. V takovém případě se nad modelem objeví zpráva s původním prahem. Výsledek porovnejte s původními řezy ve 2D. Rekonstrukce není určena k diagnostice.

V pravidelné sérii samostatných řezů vyberte **3D**. Tažením nebo šipkami na plátně otáčíte objemem, kolečkem měníte zvětšení. Práh potlačí slabší intenzity, krytí určuje průhlednost. Pro CT se známou škálou HU používá náhled rozsah −1000 až 1500 HU. U MR a ostatních sérií vychází z okna jasu a kontrastu při otevření. Pokud je vidět příliš málo, snižte práh nebo ve 2D změňte okno. Práh je hodnota náhledu od 0 do 254.

Šesti hranicemi v procentech vymezíte výřez. **Výchozí** obnoví celý objem. Do tří míst v prohlížeči lze uložit natočení, zvětšení, ořez a vzhled. Pohledy jsou společné pro všechny série a neobsahují snímky ani identifikátory. Zvolený pohled odstraníte tlačítkem **Smazat**.

Prohlížeč nejprve sestaví malý náhled a po zastavení pohybu obraz zpřesní. Po načtení ukáže velikost mřížky a označí, zda používá plné rozlišení. Úsporný, vyvážený a výkonný profil dovolují přibližně 4,2, 29,4 a 58,7 milionu vzorků. Větší série se prostorově zmenší. Mezi řezy prohlížeč interpoluje. Tím nelze obnovit chybějící detaily. Jemné struktury se mohou ztratit. Jde o orientační objemové zobrazení. V režimu Povrch lze vypočtený model stáhnout jako STL v milimetrech nebo GLB v metrech. Po zavření se paměť objemu uvolní. Pokud série nesplňuje podmínky rekonstrukce, můžete dál prohlížet jednotlivé řezy.

### Povrchový model

V režimu **3D** přepněte **Objem** na **Povrch**. U CT s rozpoznanou škálou HU můžete zkusit **Kosti CT**. Předvolba vybírá vysoké intenzity přibližně od 230 HU a může zahrnout i jiné struktury. U MR nastavte okno ve 2D a upravte obě meze podle obrazu.

Kliknutím na povrch ponecháte souvislou oblast. Tlačítko **Zobrazit všechny části** výběr zruší. Pokud se struktury dotýkají, zkuste zvýšit práh nebo změnit ořez. Filtr skrývá oblasti menší než 64 vzorků. Vyhlazení 0 až 3 ovlivňuje tvar a může odstranit i tenké části. Porovnejte výsledek s původními řezy. Povrch je neprůhledný a na hranicích ořezu se uzavírá.

Model vzniká metodou Marching Cubes z aktuální 3D mřížky. Uložený pohled zachová nastavení povrchu bez výběru konkrétní části. Při překročení 2,5 milionu trojúhelníků zmenšete výřez nebo použijte úsporný profil.

### MPR – tři propojené roviny

Vyberte černobílou sérii CT nebo MR, nastavte jas a kontrast a stiskněte **MPR · 3 roviny**. Příčný, čelní a boční pohled ukazují stejný bod. Kříž posunete kliknutím nebo tažením. Kolečko a posuvník mění řez v daném pohledu. P a L označují pravou a levou stranu pacienta. Tlačítkem **Zpět na 2D** nebo klávesou Esc objem zavřete a uvolníte paměť.

Potřebujete alespoň tři samostatné snímky se společným souřadným systémem, stejnou orientací, škálou intenzit a pravidelnou roztečí. Pořadí vychází z polohy v prostoru. U šikmých sérií zůstávají roviny svázané s osami snímků. Řezy nejsou přepočítány do přesných anatomických rovin. Prohlížeč kontroluje duplicity a nepravidelnosti, ale z pravidelné řady nemusí poznat chybějící krajní řezy ani rovnoměrné vynechání snímků bez údaje o rozteči.

Objem vzniká jen v paměti. Podle profilu výkonu smí zabrat 64, 128 nebo 256 MiB navíc k mezipaměti a vykreslovacím plochám. Složité vícesnímkové objekty, vzájemně posunuté řezy a série s neúplnou geometrií zůstávají ve 2D.

### Uložení při importu

Volba platí pro nově přidané soubory i přetažené složky. Originály v zařízení zůstanou beze změny. Dříve uložené studie se nepřevádějí a opakovaný import přeskočí shodné identifikátory.

- **Plná velikost** ukládá kopii bez komprese. Hodí se při pomalém procesoru a dostatku místa.
- **Střední komprese** (výchozí) používá bezeztrátový gzip pro každý snímek zvlášť.
- **Silná komprese** navíc zkusí zakódovat rozdíly sousedních vzorků a vybere menší výsledek. Import je náročnější. U zpráv a dat SBI používají oba režimy gzip celého souboru.

Rozlišení i hodnoty pixelů zůstávají stejné. Pokud se data kompresí nezmenší, uloží se bez ní. Po importu uvidíte úsporu bez režie indexu a databáze. Rozbalování jednotlivých snímků probíhá na pozadí. Komprese šetří místo v úložišti, vykreslení jednoho snímku vyžaduje stejnou paměť a rozbalení může na pomalejším počítači chvíli trvat.

### Výkon a úložiště

Rozbalte **Výkon a úložiště** nad seznamem studií. Prohlížeč si zapamatuje zvolený profil, pokud to místní nastavení dovolí.

| Profil | Mezipaměť řezů | Přednačtení na každou stranu |
| --- | ---: | ---: |
| Úsporný | 8 MiB | žádné |
| Vyvážený (výchozí) | 48 MiB | až 2 řezy |
| Výkonný | 128 MiB | až 5 řezů |

Limit se týká uložených rozbalených pixelů, nikoli celkové spotřeby paměti. Při změně série nebo profilu se mezipaměť vyprázdní. Panel ukazuje také součet velikostí místních kopií bez indexu a režie databáze.

U studie zvolte požadovaný režim a **Změnit kompresi**. Prohlížeč obnoví a porovná obsah každého souboru před nahrazením místní kopie. Při přerušení zůstanou hotové převody uložené. Větší soubory mohou při převodu dočasně vyžadovat více místa a paměti. Soubory DICOM s RLE a JPEG Baseline se ukládají beze změny.

### Archivy a katalogy

- Archiv ZIP se otevírá místně po jednotlivých položkách. Podporovány jsou běžné nešifrované archivy ZIP bez komprese nebo s Deflate. Limity na archiv jsou 20 000 položek, 256 MiB na rozbalený soubor, celkem 8 GiB po rozbalení a nejvýše tisícinásobná expanze jednotlivé položky. ZIP64 a vnořené archivy rozbalte předem.
- DICOMDIR je katalog. Při importu prohlížeč porovná odkazy na instance s dostupnými soubory podle identifikátorů a ohlásí chybějící položky. Samotný katalog neposkytuje přístup k okolním souborům.

### Spektrální CT

Prohlížeč dává přednost běžným řezům CT. U podporované varianty Philips SBI 6.1 můžete v seznamu zvolit **SBI · experimentální CT**. Při prvním otevření se znovu prověří i dříve uložené soubory SBI. Počítejte s delším načítáním. Originální soubory zůstávají beze změny.

Experimentální dekodér čte pouze kanál 4 ze šestikanálové varianty 6.1 s mřížkou 512 × 512. Výsledkem je obraz podobný CT, který lze prohlížet po řezech, v MPR i ve 3D. Nejde o diagnosticky ověřené hodnoty HU ani o výpočet spektrálních map. Ověření je omezené na dostupné série. Zkontrolujte výsledek proti odpovídajícímu běžnému CT. Neznámé nebo nečitelné varianty se zobrazí jako podklady bez obrazového náhledu.

### Omezení webové verze

- K načtení stránky potřebujete internet. Snímky vybíráte ze zařízení. Web neumí načíst soukromý balíček ze serveru.
- Prohlížeč zobrazí nekomprimované černobílé snímky DICOM s 8 nebo 16 bity na vzorek (Implicit VR Little Endian a Explicit VR Little Endian i Big Endian, u 8bitového Big Endian pouze OB). Umí také nekomprimované 8bitové RGB s prokládanými i oddělenými kanály. Zobrazí nekomprimované 8bitové YBR_FULL a YBR_FULL_422 s prokládanými kanály (u 4:2:2 se sudým počtem sloupců). Podporuje také DICOM RLE Lossless pro 8bitové a 16bitové černobílé obrazy a 8bitové planární RGB (jeden fragment na snímek). Podporuje také JPEG Baseline uvnitř DICOM. JPEG Extended, JPEG Lossless, JPEG-LS a JPEG 2000 zatím nepodporuje. Komprese při ukládání v prohlížeči je samostatná volba.
- U strukturovaných zpráv o dávce rentgenového záření (X-Ray Radiation Dose SR) zobrazí strom položek včetně číselných hodnot a jednotek. Jde o základní textový náhled.
- Při prvním importu prohlížeč uloží místní kopie souborů a index. Snímky seskupí podle studie, série, modality a typu obrazu. Při dalším otevření načte index a při procházení čte jednotlivé snímky podle výkonnostního profilu. Na disku potřebujete místo pro uložené kopie i index.
- Při importu platí limit 256 MiB na jednotlivý soubor DICOM a 16 777 216 pixelů na jeden obraz. Celá složka může být větší.
- Velké studie se nemusí vejít do paměti nebo úložiště prohlížeče. Snímky se mezi zařízeními nesynchronizují. Vymazáním dat webu o uložené kopie přijdete, proto si původní soubory ponechte.
- Ke snímkům se může dostat kdokoli, kdo používá stejný profil prohlížeče. Úložiště sdílejí i další weby na doméně `jelenabraum.github.io`.
- Aplikace není určena k lékařské diagnostice. Správnost zobrazení ověřte v původním zdravotnickém softwaru.

## Spuštění na vlastním počítači

Nainstalujte Node.js a v adresáři projektu spusťte:

```sh
npm install
npm run dev
```

Adresu aplikace zobrazí terminál. Produkční sestavení vytvoříte příkazem `npm run build`. Testy spustíte pomocí `npm test`.

### Zkouška aktualizace a návratu

Exporty od verze 0.21 ověřuje `node test/exports.js` ve stejných prohlížečích a se stejnou závislostí na `playwright-core` jako test níže. Nastavení `TEST_PRODUCTION=1` testuje produkční `dist`, jinak oddělené `build/preview`. Kontroluje syntetickou sérii, názvy, poznámky, PNG, masky, ZIP a modely; výstupy ukládá jen do ignorované složky `local/audit-021`. Volitelná proměnná `BASELINE_BUILD` určuje místní sestavení předchozí stabilní verze pro kontrolu aktualizace a návratu k prohlížení. Při návratu na 0.20 neměňte kompresi studií s poznámkami: stará verze tyto nové popisy při přepisu záznamu nezachovává. Před návratem stáhněte jejich JSON; automatický import popisů zatím není podporovaný.

Pro test `node test/upgrade.js` připravte v samostatné pracovní kopii tag `v0.13.1` pomocí `npm ci` a `npm run build -- --mode pages`. Zkopírujte obsah jeho `dist` do `build/baseline-0131` v aktuální pracovní kopii. Nové sestavení vytvořte příkazem `node scripts/build-preview.js`. Pro kontrolu produkčního sestavení vytvořte `dist` příkazem `npm run build -- --mode pages` a pro běh testu nastavte proměnnou prostředí `TEST_PRODUCTION=1`. Použijte pouze vlastní zkontrolovaná sestavení bez dat.

Test vyžaduje dostupný modul `playwright-core` (např. přes `NODE_PATH`), nainstalovaný Chrome a Edge a odpovídající prohlížeče Playwright Firefox a WebKit. Lze zadat výběr, například `node test/upgrade.js chrome firefox`. Volba `mobile` emuluje telefon v Chromu. Test spustí obě verze na stejné místní adrese v izolovaném profilu a používá výhradně umělé soubory.

## Nasazení na GitHub Pages

**Vývoj.** Změny vznikají ve větvi `develop`. Po instalaci závislostí ve Windows spusťte `scripts\vyvoj.cmd` (Node.js a Python 3.10+). Náhled aktuální pracovní kopie se otevře na `http://127.0.0.1:8766/`. Po změně zdrojů ho ukončete pomocí Ctrl+C a spusťte znovu. Na ostatních systémech použijte `node scripts/build-preview.js`, `node scripts/check-public.js --preview` a `python3 scripts/local-server.py build/preview --port 8766`.

**Veřejný náhled.** Po kontrole odešlete stejnou větev do repozitáře jiné organizace s GitHub Pages nastavenými na GitHub Actions a proměnnou repozitáře `DICOM_PREVIEW=enabled`. Aktualizace větve `develop` tam sestaví náhled se žlutým označením TEST a zkráceným číslem revize. Používejte pouze umělé ukázky. Náhled musí mít jinou doménu než běžná verze, aby nesdílely úložiště.

**Ostrá verze.** Samotný push ani tag veřejnou aplikaci nezmění. Po ověření verze začleňte změny do `main` a označte vydání stabilním tagem. V původním repozitáři vyberte **Actions → Publish Pages → Run workflow**, větev `main` a do pole `release` zadejte přesný tag ve tvaru `vX.Y.Z`. Workflow ověří, že daná revize patří do historie `main` a verze v balíčku odpovídá tagu. Pro návrat vyberte dřívější kompatibilní vydání. Před návratem ověřte, že umí číst nově uložené studie.

Sestavení pro Pages ověříte příkazy `npm run build -- --mode pages` a `npm run check:public -- --pages`. Obsahuje pouze HTML, CSS a JavaScript. Načítání soukromých balíčků je v něm vypnuté.

## Soukromý balíček se snímky

Z vybrané složky se snímky můžete vytvořit samostatný web pro vlastní server:

```sh
npm run package:private -- --input <slozka-se-snimky> --output exports/<balicek>
```

Výstup obsahuje citlivé snímky. Na serveru nastavte přihlášení pro celý balíček včetně přímých adres souborů. Složku s výsledkem neposílejte do veřejného repozitáře.

Konkrétní nastavení přihlášení přes Apache (`.htaccess`), Nginx a kontrolu přístupu ke snímkům najdete v [návodu k zabezpečení soukromého balíčku](docs/self-hosting.md).

## Licence

Nápověda obsahuje přibalené licence aplikace a knihoven a odkaz na zdrojové kódy dané verze. Texty jsou dostupné i v místních a soukromých balíčcích. Kontrola `check:public` ověřuje verze běhových závislostí a úplnost evidovaných licenčních textů.

Autorkou projektu je Lenka Příplatová. Projekt je dostupný pod licencí EUPL 1.2, jejíž úplné znění je v souboru [LICENSE](LICENSE).

## Místní spuštění sestaveného webu

Rozbalenou aplikaci nebo soukromý balíček spusťte z terminálu. Na Windows použijte `scripts\start-local.cmd <slozka>` a v Linuxu nebo macOS `sh scripts/start-local.sh <slozka>`. Složka musí obsahovat sestavenou aplikaci s `index.html`. Spouštěč podle potřeby nainstaluje nástroj uv a otevře aplikaci v prohlížeči. Ukončíte jej pomocí Ctrl+C. Pokud balíček obsahuje snímky, aplikace je načte automaticky.

Spouštěč používá adresu `http://127.0.0.1:8765`. Pokud je port obsazený, nastavte proměnnou prostředí `DICOM_VIEWER_PORT` na jiný port. Změna portu znamená samostatné úložiště prohlížeče.

V rozbaleném balíčku spusťte soubor `start-local.cmd` na Windows nebo `sh start-local.sh` v Linuxu a macOS. Spouštěč použije složku balíčku. Ve zdrojovém projektu bez argumentu otevře složku `dist`.
