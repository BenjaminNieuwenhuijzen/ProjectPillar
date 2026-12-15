# Pillar

Pillar is een kantoorsuite met zeven apps onder één dak, zonder account. Pillar draait in de browser zonder installatie, en is er ook als [app voor Windows](#pillar-voor-windows) die je bestanden gewoon op je eigen schijf opslaat.

**Demo:** https://benjaminnieuwenhuijzen.github.io/ProjectPillar/ (bereikbaar zodra GitHub Pages aanstaat, zie [Demo publiceren](#demo-publiceren))

| App | Waarvoor | Wat kan het in V1 |
| --- | --- | --- |
| **Pillar Write** | Documenten | Koppen en alineastijlen, lettertype en -grootte, kleur en markering, lijsten, uitlijning en regelafstand, koppelingen, afbeeldingen, tabellen, zoeken en vervangen, woordtelling, afdrukken of opslaan als pdf, export naar `.html`, `.doc` (te openen in Word) en `.txt` |
| **Pillar Sheets** | Spreadsheets | Formules met Nederlandse én Engelse functienamen (`SOM`, `ALS`, `VERT.ZOEKEN`, …), verwijzingen tussen bladen, getalnotaties (valuta, procent, datum), opmaak, doorvoeren met de vulgreep, kopiëren en plakken, rijen en kolommen invoegen of verwijderen, sorteren, meerdere bladen, CSV-import en -export |
| **Pillar Slides** | Presentaties | Dia-indelingen, tekstvakken, vormen en afbeeldingen, slepen en formaat wijzigen met hulplijnen, zes thema's, sprekersnotities, presentatiemodus op volledig scherm, afdrukken of opslaan als pdf |
| **Pillar Notes** | Notitieblokken | Secties met een eigen kleur en pagina's daarbinnen, afvinklijsten, koppen, lijsten, tabellen, afbeeldingen en koppelingen, zoeken door het hele notitieblok, pagina's dupliceren en verplaatsen, export van een pagina of het hele notitieblok als `.html` of `.txt`, afdrukken of opslaan als pdf |
| **Pillar Agenda** | Agenda, taken en contacten | Maand- en weekweergave, afspraken met categorie, plaats en notities, hele dagen en meerdaagse afspraken, herhalingen (dag, werkdag, week, om de week, maand, jaar), slepen naar een andere dag, takenlijst met datum en prioriteit, adresboek met verjaardagen in de agenda, Nederlandse feestdagen, import en export van iCalendar (`.ics`) en vCard (`.vcf`) |
| **Pillar Base** | Databases | Meerdere tabellen, velden met een type (tekst, lange tekst, getal, bedrag, datum, vinkje, keuzelijst, koppeling, verwijzing naar een andere tabel), bewerken in het raster of in een formulier, sorteren, filteren en zoeken, velden verbergen en verbreden, somregel, plakken uit een spreadsheet, ongedaan maken, import en export van CSV |
| **Pillar Draw** | Diagrammen en posters | Tien vormen, tekstvakken en afbeeldingen, lijnen en pijlen die aan vormen vastzitten en meebewegen (recht of haaks, met bijschrift), kleuren, lijnstijlen en tekstopmaak, uitlijnen en verdelen, naar voren en naar achteren, meerdere pagina’s met een eigen formaat (A4, A3, vierkant, breedbeeld of eigen maat), zoomen, ongedaan maken, export als PNG en SVG |

Elke app heeft sjablonen (brief, notulen, verslag, begroting, urenstaat, factuur, pitch, projectupdate, vergadernotities, projectnotities, agenda met feestdagen, werkweek, klanten en orders, inventaris, stroomschema, organogram, poster) en slaat automatisch op.

## Hoe het werkt

- Pillar is een statische site: gewone HTML, CSS en JavaScript, zonder bouwstap en zonder externe bibliotheken.
- In de browser worden bestanden bewaard in de opslag van je browser (`localStorage`). Ze verlaten je apparaat niet, maar staan dus ook alleen in die ene browser. Gebruik **Bestand → Downloaden als Pillar-bestand** om een bestand te bewaren of naar een ander apparaat mee te nemen.
- De Windows-app toont dezelfde pagina's in een eigen venster en kan daarnaast lezen en schrijven op je schijf.

## Pillar voor Windows

De Windows-app is dezelfde Pillar, met echte bestanden:

- **Opslaan (Ctrl+S)** vraagt de eerste keer waar het bestand moet komen en slaat het op als `.pillar`-bestand. Daarna schrijft Pillar elke wijziging vanzelf naar dat bestand; in de balk bovenin staat waar het is opgeslagen.
- **Opslaan als… (Ctrl+Shift+S)** maakt een kopie onder een andere naam of op een andere plek en werkt daarin verder.
- **Openen… (Ctrl+O)** opent een `.pillar`-bestand van je schijf. Na installatie kan dat ook door in de Verkenner op een `.pillar`-bestand te dubbelklikken.
- **Exporteren** naar `.html`, `.doc`, `.txt`, `.csv` en `.pdf` vraagt telkens waar het bestand moet komen.
- Is een bestand buiten Pillar veranderd (bijvoorbeeld via OneDrive of een collega), dan opent Pillar de versie van schijf. Had je zelf ook nog wijzigingen die niet in het bestand stonden, dan vind je die apart terug bij je recente bestanden. Verandert het bestand terwijl je het open hebt, dan overschrijft Pillar het niet vanzelf maar vraagt wat je wilt: jouw versie opslaan, een kopie maken of de versie van schijf laden.
- Bestanden die je nog niet hebt opgeslagen, bewaart Pillar zelf in `%APPDATA%\Pillar`, zodat er niets verloren gaat als je het venster sluit.

### Downloaden en installeren

Bij elke wijziging bouwt GitHub de app opnieuw. Ga naar [Actions → Windows-app](../../actions/workflows/windows-app.yml), open de nieuwste geslaagde run en download onderaan het artefact **Pillar-voor-Windows**. In het zipbestand zitten twee versies:

| Bestand | Waarvoor |
| --- | --- |
| `Pillar-Setup-<versie>.exe` | Installeert Pillar voor jouw gebruiker (geen beheerdersrechten nodig), met een snelkoppeling in het startmenu en de koppeling met `.pillar`-bestanden |
| `Pillar-<versie>-draagbaar.exe` | Start Pillar zonder te installeren, bijvoorbeeld vanaf een usb-stick |

De app is niet digitaal ondertekend. Windows toont daarom bij de eerste start de melding "Uw pc wordt beschermd"; kies **Meer informatie → Toch uitvoeren**.

### Zelf bouwen

```bash
npm install
```

```bash
npm start
```

`npm start` opent de app vanuit de broncode. De installer en de draagbare versie bouw je met:

```bash
npm run dist
```

De bestanden komen in de map `dist/`. De installer bouw je op Windows; de draagbare versie lukt ook op Linux.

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

De formule-engine van Sheets, het rekenwerk van Agenda, Base en Draw en de hulpfuncties van de Windows-app hebben eigen tests:

```bash
npm test
```

Een tweede set start de echte app en controleert wat er op schijf komt te staan (opslaan, automatisch bijwerken, heropenen, exporteren):

```bash
npm run test:desktop
```

Op Linux zonder beeldscherm zet je daar `xvfb-run -a` voor.

## Opbouw

```
index.html      startpagina met de apps en recente bestanden
write.html      Pillar Write
sheets.html     Pillar Sheets
slides.html     Pillar Slides
notes.html      Pillar Notes
agenda.html     Pillar Agenda
base.html       Pillar Base
draw.html       Pillar Draw
css/            stijlen (pillar.css is gedeeld)
js/core.js      gedeelde kern: opslag, menu's, dialogen, bestanden
js/formula.js   formule-engine van Sheets
js/calendar.js  rekenwerk van Agenda: datums, herhalingen, feestdagen, iCalendar en vCard
js/table.js     rekenwerk van Base: veldtypen, sorteren, filteren en CSV
js/geometry.js  rekenwerk van Draw: vormen, verbindingslijnen, uitlijnen en tekstafbreking
desktop/        de Windows-app: main.js (vensters en bestanden), preload.js (brug naar de pagina's), lib.js (hulpfuncties)
build/          pictogram voor de installer
tests/          tests voor de formule-engine, de agenda, de database en de Windows-app
.github/        workflow die de Windows-app test en bouwt
```

## Bekende beperkingen van V1

- Geen samenwerking of synchronisatie: in de browser staat alles lokaal in die ene browser, in de Windows-app in bestanden op je eigen schijf.
- De Windows-app is niet digitaal ondertekend en werkt zichzelf niet bij; een nieuwe versie installeer je over de oude heen.
- Bestanden van Microsoft Office (`.docx`, `.xlsx`, `.pptx`) kunnen nog niet worden geopend of opgeslagen.
- Sheets heeft nog geen grafieken, samengevoegde cellen of celranden.
- Write werkt met één doorlopende pagina; pagina-einden zie je pas bij het afdrukken.
- Gemaakt voor desktopbrowsers; op een telefoon werkt het, maar het is er niet voor ontworpen.
