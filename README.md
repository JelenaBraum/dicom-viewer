# DICOM Viewer

Prohlížeč pro zobrazení snímků DICOM přímo v počítači. Vybrané soubory se zpracují v prohlížeči a zůstanou v jeho místním úložišti. Po opětovném otevření stránky jsou dostupné, dokud je nesmažete nebo nevymažete data prohlížeče.

## Použití

Otevřete aplikaci, vyberte soubory nebo složku se snímky a zvolte studii. V aplikaci můžete procházet řezy, upravit zobrazení a uložené studie odstranit. Prohlížeč může omezit velikost úložiště.

Podporované jsou základní nekomprimované monochromatické snímky. Nepodporované formáty aplikace oznámí. Správnost zobrazení ověřujte s původním zdravotnickým softwarem. Aplikace není určena k lékařské diagnostice.

## Spuštění na vlastním počítači

Nainstalujte Node.js a v adresáři projektu spusťte:

```sh
npm install
npm run dev
```

Adresu aplikace zobrazí terminál. Produkční sestavení vytvoříte příkazem `npm run build`. Testy spustíte pomocí `npm test`.

## GitHub Pages

Po schválení zveřejnění repozitáře bude aplikace dostupná na adrese [jelenabraum.github.io/dicom-viewer/](https://jelenabraum.github.io/dicom-viewer/).

Po kontrole obsahu repozitáře, historie, sestavení a záznamů CI a po schválení zveřejnění nastavte v repozitáři **Settings → Pages → Source → GitHub Actions**. V záložce **Actions** spusťte workflow **Publish Pages after approval** z větve `main`. Workflow otestuje aplikaci, vytvoří produkční sestavení a zveřejní jeho obsah. GitHub Free podporuje Pages pro veřejné repozitáře.

Na GitHub Pages se nasazuje samotná aplikace. DICOM soubory si návštěvník vybere ve svém prohlížeči a aplikace je uloží do IndexedDB. Snímky lze opětovně otevřít ve stejném prohlížeči na stejné adrese nebo je odstranit přímo v aplikaci.

Na sdíleném zařízení po prohlížení zvolte **Smazat vše**. Úložiště prohlížeče sdílejí všechny projekty na stejné doméně `jelenabraum.github.io`. Před nasazením proto zkontrolujte i ostatní weby na této doméně.

Sestavení pro Pages ověříte příkazy `npm run build -- --mode pages` a `npm run check:public -- --pages`. Obsahuje pouze HTML, CSS a JavaScript. Načítání soukromých balíčků je v něm vypnuté.

## Soukromý balíček se snímky

Z vybrané složky se snímky můžete vytvořit samostatný web pro vlastní server:

```sh
npm run package:private -- --input <slozka-se-snimky> --output exports/<balicek>
```

Výstup obsahuje citlivé snímky. Na serveru nastavte přihlášení pro celý balíček včetně přímých adres souborů. Složku s výsledkem neposílejte do veřejného repozitáře. Postup může provést také vývojový agent podle souboru AGENTS.md.

Konkrétní nastavení přihlášení přes Apache (`.htaccess`), Nginx a kontrolu přístupu ke snímkům najdete v [návodu k zabezpečení soukromého balíčku](docs/self-hosting.md).

## Licence

Autorkou projektu je Lenka Příplatová. Projekt je dostupný pod licencí EUPL 1.2, jejíž úplné znění je v souboru [LICENSE](LICENSE).

## Místní spuštění sestaveného webu

Rozbalenou aplikaci nebo soukromý balíček spusťte z terminálu. Na Windows použijte `scripts\start-local.cmd <slozka>` a v Linuxu nebo macOS `sh scripts/start-local.sh <slozka>`. Složka musí obsahovat sestavenou aplikaci s `index.html`. Spouštěč podle potřeby nainstaluje nástroj uv a otevře aplikaci v prohlížeči. Ukončíte jej pomocí Ctrl+C. Pokud balíček obsahuje snímky, aplikace je načte automaticky.

Spouštěč používá adresu `http://127.0.0.1:8765`. Pokud je port obsazený, nastavte proměnnou prostředí `DICOM_VIEWER_PORT` na jiný port. Změna portu znamená samostatné úložiště prohlížeče.

V rozbaleném balíčku spusťte soubor `start-local.cmd` na Windows nebo `sh start-local.sh` v Linuxu a macOS. Spouštěč použije složku balíčku. Ve zdrojovém projektu bez argumentu otevře složku `dist`.
