# MAČACÍ RAJ

Ukážkový e-shop vytvorený iba v HTML5, CSS3 a čistom JavaScripte. Nepotrebuje npm ani internetové pripojenie; na načítanie produktových údajov používa lokálny webový server.

## Spustenie

Spusť lokálny webový server v priečinku projektu, napríklad príkazom `python -m http.server 8000`, a otvor `http://localhost:8000`. Stránky sa prepínajú cez odkazy v tvare `/#/category/dry`. Server je potrebný na načítanie katalógu zložení zo samostatného súboru `zlozenie.json`.

## Úprava produktov

Katalóg je v súbore `products.js` a načítava sa klasickým `<script>` tagom. Obsahuje 250 hlavných produktov a 220 skúšobných balení. Pri úprave zachovaj formát poľa `window.MACACI_PRODUCTS`. Overené zloženia a technické parametre sú v `zlozenie.json` a prepojené s katalógom podľa ID; skúšobné balenia odkazujú na pôvodný produkt cez `parentId`.

Všetky produktové ilustrácie sa načítavajú výhradne z `assets/Macaci_raj_foto_produktov/images/`. Mapovanie podľa ID je uvedené v `assets/Macaci_raj_dizajn/prepojenie_fotografii.csv`. Skúšobné balenia používajú ilustráciu svojho pôvodného produktu. Ilustrácie sa zobrazujú pomocou `object-fit: contain` bez orezania.

Súbor `update_catalog.py` obnoví `products.js` a mapovanie fotografií z aktualizovaných súborov Excel a PDF. Vyžaduje Python knižnice `openpyxl` a `pypdf`. Skript `validate_compositions.py` skontroluje všetkých 470 ID v katalógu a PDF, ich párovanie, skúšobné balenia, technické parametre a chýbajúce zloženia; spustíš ho príkazom `python validate_compositions.py`.

## Funkcie a režim

- kategórie, vyhľadávanie, filtre podľa značky, balenia a ceny a zoradenie,
- v kategórii Skúšobné balenia filter podľa Suchého krmiva, Mokré krmivo a Maškŕt; funguje spolu s ostatnými filtrami,
- detail produktu, košík s množstvami a výpočtom súčtu,
- pokus o uloženie košíka do `localStorage` (niektoré prehliadače ho pre `file://` môžu obmedziť),
- testovacie kontaktné a objednávkové formuláre; neposielajú údaje na server a neuskutočňujú platby.

Katalóg a zloženia sa načítavajú z miestnych súborov `products.js` a `zlozenie.json`; cesta k JSON sa odvodzuje od umiestnenia `app.js`, takže funguje aj pri nasadení projektu do podpriečinka na GitHub Pages. Aplikácia nepoužíva externé fonty, frameworky ani externé obrázky. Na načítanie JSON treba stránku otvoriť cez HTTP(S), napríklad lokálnym serverom vyššie; pri `file://` prehliadače zvyčajne blokujú `fetch`.
