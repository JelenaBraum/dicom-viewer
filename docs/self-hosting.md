# Zabezpečení soukromého balíčku na vlastním serveru

Soukromý balíček obsahuje webovou aplikaci a skutečné DICOM soubory v adresáři `dataset/`. Webový server musí před jejich odesláním do prohlížeče ověřit, že má návštěvník oprávnění k přístupu. Kvůli tomu nemusíte instalovat vlastní aplikační backend. Apache i Nginx umějí vyžadovat přihlášení přímo při obsluze statických souborů.

Heslo vložené do HTML nebo JavaScriptu ochranu nezajistí. Návštěvník si může zdrojový kód přečíst a zkusit otevřít samotný DICOM soubor přes jeho URL. Server proto musí chránit celý adresář balíčku včetně `index.html`, `assets/`, `dataset/manifest.json` a jednotlivých snímků.

## Příprava a nasazení

1. Vytvořte soukromý balíček příkazem popsaným v [README](../README.md).
2. Na hostingu vytvořte samostatný adresář nebo doménu s platným certifikátem HTTPS. Požadavky přes HTTP přesměrujte na HTTPS ještě před autentizací.
3. Nastavte ochranu adresáře a ověřte ji nejprve na prázdném webu či balíčku s umělými snímky. Až poté nahrajte skutečné snímky.
4. Pro každého příjemce založte vlastní uživatelský účet se silným, unikátním heslem. Odkaz a přístupové údaje předejte bezpečným způsobem.

V příkladech používáme doménu `viewer.example.org`, adresář `/balicek/` a smyšlené uživatelské jméno `uzivatel1`. Nahraďte je nastavením svého serveru.

## Apache 2.4 a sdílený webhosting

### Vytvoření souboru s uživateli

Pokud máte přístup k nástroji `htpasswd`, vytvořte soubor s uživatelskými jmény a hashovanými hesly v adresáři mimo veřejnou složku webu (DocumentRoot). Přístup k němu má mít pouze správce a webový server. Příklad cesty je `/srv/private-auth/dicom.htpasswd`.

```bash
htpasswd -cB /srv/private-auth/dicom.htpasswd uzivatel1
htpasswd -B /srv/private-auth/dicom.htpasswd uzivatel2
```

Příkaz se na heslo zeptá. Přepínač `-c` použijte pouze při vytvoření souboru, protože při opakovaném spuštění přepíše i existující účty. Dalšího uživatele přidáte bez něj. Přepínač `-B` zvolí bcrypt. Soubor s hesly nikdy nekopírujte do balíčku ani do Git repozitáře.

Změna hesla a odstranění přístupu:

```bash
htpasswd -B /srv/private-auth/dicom.htpasswd uzivatel1
htpasswd -D /srv/private-auth/dicom.htpasswd uzivatel2
```

### Nastavení `.htaccess`

Přímo vedle `index.html` soukromého balíčku vytvořte soubor `.htaccess` s tímto obsahem:

```apache
AuthType Basic
AuthName "Soukrome snimky"
AuthBasicProvider file
AuthUserFile /srv/private-auth/dicom.htpasswd
Require valid-user
```

`AuthUserFile` musí ukazovat na skutečnou absolutní cestu na serveru. Ochrana platí pro tento adresář i jeho podadresáře. Zkontrolujte, že ji další konfigurační soubor v podadresáři nezruší. Při přístupu bez platných přihlašovacích údajů má Apache vrátit `401 Unauthorized`.

Pokud spravujete konfiguraci Apache, povolte tato pravidla pro adresář s balíčkem a vypněte výpis obsahu adresáře. Například v konfiguraci konkrétního HTTPS virtuálního serveru:

```apache
<Directory /var/www/html/balicek>
    AllowOverride AuthConfig
    Options -Indexes
    Header always set Cache-Control "no-store"
</Directory>
```

Tento příklad předpokládá dostupné moduly `mod_auth_basic`, `mod_authn_file`, `mod_authz_user` a `mod_headers`. Pokud nemáte možnost měnit konfiguraci Apache, hledejte v administraci hostingu funkci pro ochranu adresáře heslem. Poskytovatel hostingu často umí vytvořit soubor s uživateli a odpovídající pravidla za vás. Poté stále ověřte přímé adresy snímků podle postupu níže.

Podrobnosti v dokumentaci [Apache pro autentizaci](https://httpd.apache.org/docs/2.4/howto/auth.html), [htpasswd](https://httpd.apache.org/docs/2.4/programs/htpasswd.html) a [AuthUserFile](https://httpd.apache.org/docs/2.4/mod/mod_authn_file.html).

## Nginx

Nginx nepoužívá `.htaccess`. Pravidla se zadávají v konfiguraci serveru. Vytvořte soubor s uživateli pomocí `htpasswd` stejně jako v předchozí kapitole. Poté v HTTPS virtuálním serveru nastavte pravidla pro URL balíčku. Příklad předpokládá, že je balíček umístěn pod jeho již nastaveným kořenovým adresářem webu:

```nginx
location ^~ /balicek/ {
    auth_basic "Soukrome snimky";
    auth_basic_user_file /srv/private-auth/dicom.htpasswd;
    autoindex off;
    add_header Cache-Control "no-store" always;
}
```

Přístup k serverové konfiguraci a souboru s hesly omezte na správce a potřebné procesy. Zkontrolujte, že soubory nemají ještě jinou veřejnou URL, například prostřednictvím `alias` nebo jiného virtuálního serveru. Po změně ověřte konfiguraci a obnovte ji:

```bash
sudo nginx -t
sudo nginx -s reload
```

Další podrobnosti obsahuje [dokumentace modulu auth_basic](https://nginx.org/en/docs/http/ngx_http_auth_basic_module.html) a [nastavení HTTP hlaviček](https://nginx.org/en/docs/http/ngx_http_headers_module.html).

## Kontrola funkčnosti před sdílením

Otevřete nové anonymní okno prohlížeče, aby se nepoužilo předchozí přihlášení. Bez hesla nesmíte být schopni zobrazit aplikaci ani žádný soubor se snímky. Přímou adresu snímku najdete v `dataset/manifest.json`.

Stejnou kontrolu můžete provést v terminálu. Tyto příkazy zkoušejí návštěvu bez přihlášení. Místo ukázkové domény a názvu snímku použijte hodnoty vlastního balíčku:

```bash
base=https://viewer.example.org/balicek
curl -sS -o /dev/null -w '%{http_code}\n' "$base/"
curl -sS -o /dev/null -w '%{http_code}\n' "$base/index.html"
curl -sS -o /dev/null -w '%{http_code}\n' "$base/dataset/manifest.json"
curl -sS -o /dev/null -w '%{http_code}\n' "$base/dataset/000001.dcm"
```

Všechny čtyři adresy mají bez autentizace vrátit `401`, případně `403`, pokud přístup blokuje další pravidlo. Pokud některá vrátí `200` nebo `206`, je obsah přístupný bez ověření. Upravte nastavení serveru před sdílením. Obdobně vyzkoušejte přímou adresu souboru v `assets/`.

Ověřte přihlášení správným heslem a zobrazení snímku v aplikaci. Následující příkaz si heslo vyžádá interaktivně, takže ho nemusíte zapisovat do příkazového řádku:

```bash
curl --user uzivatel1 -sS -o /dev/null -w '%{http_code}\n' "$base/dataset/manifest.json"
```

Při správných údajích očekávejte `200`. Zkuste i nesprávné heslo a účet, kterému jste odebrali přístup. Otevřete stejnou adresu přes HTTP a ověřte, že vás server přesměruje na HTTPS bez předchozí výzvy k zadání hesla. Zkontrolujte také hlavičku `Cache-Control: no-store`, pokud jste ji nakonfigurovali, a ujistěte se, že soubor s hashovanými hesly nemá veřejnou URL.

## Další způsoby řízení přístupu

Pokud používáte VPN nebo reverzní proxy s přihlášením přes OIDC či SSO, můžete celý adresář balíčku zpřístupnit jen přihlášeným členům vybrané skupiny. Ochrana musí platit pro všechny soubory a musí být vyloučena přímá cesta k serveru, která by proxy obešla. Vlastní aplikační backend má smysl například při správě účtů a oprávnění k jednotlivým studiím. Pro jednoduchý statický balíček postačuje správně nakonfigurovaná autentizace na webovém serveru přes HTTPS.

Přístup můžete na serveru kdykoli odebrat. Příjemce, který už snímky zobrazil, si však může ponechat jejich kopii mimo aplikaci. Ochrana serveru nemůže již stažená data smazat z cizího zařízení. Místní spouštěč je určen pouze pro vlastní počítač a nasazení na veřejně dostupný server vyžaduje samostatnou ochranu. Snímky s osobními údaji neukládejte na veřejný web GitHub Pages.
