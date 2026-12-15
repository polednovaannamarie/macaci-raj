# MAČACÍ RAJ

Ukážkový e-shop vytvorený iba v HTML5, CSS3 a čistom JavaScripte. Nepotrebuje npm, vývojový server ani internetové pripojenie.

## Spustenie

Otvor priečinok projektu vo svojom počítači a dvakrát klikni na `index.html`. Stránky sa prepínajú cez odkazy v tvare `index.html#/category/dry`, takže fungujú aj pri otvorení cez `file://`.

## Úprava produktov

Katalóg je v súbore `products.js` a načítava sa klasickým `<script>` tagom. Obsahuje 250 hlavných produktov a 220 skúšobných balení. Pri úprave zachovaj formát poľa `window.MACACI_PRODUCTS`.

Všetky produktové ilustrácie sa načítavajú výhradne z `assets/Macaci_raj_foto_produktov/images/`. Mapovanie podľa ID je uvedené v `assets/Macaci_raj_dizajn/prepojenie_fotografii.csv`. Skúšobné balenia používajú ilustráciu svojho pôvodného produktu. Ilustrácie sa zobrazujú pomocou `object-fit: contain` bez orezania.

Súbor `update_catalog.py` obnoví `products.js` a mapovanie fotografií z aktualizovaných súborov Excel a PDF. Vyžaduje Python knižnice `openpyxl` a `pypdf`.

## Funkcie a režim

- kategórie, vyhľadávanie, filtre podľa značky, balenia a ceny a zoradenie,
- v kategórii Skúšobné balenia filter podľa Suchého krmiva, Mokré krmivo a Maškŕt; funguje spolu s ostatnými filtrami,
- detail produktu, košík s množstvami a výpočtom súčtu,
- pokus o uloženie košíka do `localStorage` (niektoré prehliadače ho pre `file://` môžu obmedziť),
- testovacie kontaktné a objednávkové formuláre; neposielajú údaje na server a neuskutočňujú platby.

Produktové dáta sa načítavajú lokálne. Aplikácia nepoužíva `fetch`, moduly, externé fonty, frameworky ani externé obrázky.
