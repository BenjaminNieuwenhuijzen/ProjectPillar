# Pillar

Pillar is een kantoorsuite die volledig in de browser draait: drie apps onder één dak, zonder installatie en zonder account.

**Demo:** https://benjaminnieuwenhuijzen.github.io/ProjectPillar/ (bereikbaar zodra GitHub Pages aanstaat, zie [Demo publiceren](#demo-publiceren))

| App | Waarvoor | Wat kan het in V1 |
| --- | --- | --- |
| **Pillar Write** | Documenten | Koppen en alineastijlen, lettertype en -grootte, kleur en markering, lijsten, uitlijning en regelafstand, koppelingen, afbeeldingen, tabellen, zoeken en vervangen, woordtelling, afdrukken of opslaan als pdf, export naar `.html`, `.doc` (te openen in Word) en `.txt` |
| **Pillar Sheets** | Spreadsheets | Formules met Nederlandse én Engelse functienamen (`SOM`, `ALS`, `VERT.ZOEKEN`, …), verwijzingen tussen bladen, getalnotaties (valuta, procent, datum), opmaak, doorvoeren met de vulgreep, kopiëren en plakken, rijen en kolommen invoegen of verwijderen, sorteren, meerdere bladen, CSV-import en -export |
| **Pillar Slides** | Presentaties | Dia-indelingen, tekstvakken, vormen en afbeeldingen, slepen en formaat wijzigen met hulplijnen, zes thema's, sprekersnotities, presentatiemodus op volledig scherm, afdrukken of opslaan als pdf |

Elke app heeft sjablonen (brief, notulen, verslag, begroting, urenstaat, factuur, pitch, projectupdate) en slaat automatisch op.

## Hoe het werkt

- Pillar is een statische site: gewone HTML, CSS en JavaScript, zonder bouwstap en zonder externe bibliotheken.
- Bestanden worden bewaard in de opslag van je browser (`localStorage`). Ze verlaten je apparaat niet, maar staan dus ook alleen in die ene browser. Gebruik **Bestand → Downloaden als Pillar-bestand** om een bestand te bewaren of naar een ander apparaat mee te nemen.

## Demo publiceren

De demo draait op GitHub Pages. Dat zet je één keer aan in de repository:

1. Ga naar **Settings → Pages**.
2. Kies bij **Source** voor **Deploy from a branch**.
3. Kies de branch waarop Pillar staat en de map **/ (root)**, en klik op **Save**.

Na ongeveer een minuut staat de demo op het adres hierboven. Elke push naar die branch werkt de demo automatisch bij.

## Lokaal draaien

```bash
python3 -m http.server 8000
```

Open daarna http://localhost:8000 in je browser.

## Tests

De formule-engine van Sheets heeft eigen tests:

```bash
node --test tests/formula.test.js
```

## Opbouw

```
index.html      startpagina met de drie apps en recente bestanden
write.html      Pillar Write
sheets.html     Pillar Sheets
slides.html     Pillar Slides
css/            stijlen (pillar.css is gedeeld)
js/core.js      gedeelde kern: opslag, menu's, dialogen, bestanden
js/formula.js   formule-engine van Sheets
tests/          tests voor de formule-engine
```

## Bekende beperkingen van V1

- Geen samenwerking of synchronisatie: alles staat lokaal in één browser.
- Bestanden van Microsoft Office (`.docx`, `.xlsx`, `.pptx`) kunnen nog niet worden geopend of opgeslagen.
- Sheets heeft nog geen grafieken, samengevoegde cellen of celranden.
- Write werkt met één doorlopende pagina; pagina-einden zie je pas bij het afdrukken.
- Gemaakt voor desktopbrowsers; op een telefoon werkt het, maar het is er niet voor ontworpen.
