# Pillar

Pillar is een kantoorpakket met tien apps onder één dak, zonder account. Pillar draait in de browser zonder installatie, en is er als [app voor Windows](#pillar-voor-windows) die je bestanden op je eigen schijf opslaat, met elke app als eigen snelkoppeling in het startmenu.

**Downloaden voor Windows:** [nieuwste release](../../releases/latest) → `Pillar-Setup-<versie>.exe`

**Demo in de browser:** https://benjaminnieuwenhuijzen.github.io/ProjectPillar/ (bereikbaar zodra GitHub Pages aanstaat, zie [Demo publiceren](#demo-publiceren))

| App | Waarvoor | Wat kan het |
| --- | --- | --- |
| **Pillar Write** | Documenten | Echte pagina's (A4, A5, A3, Letter; staand of liggend; eigen marges) die op het scherm net zo breken als in de afdruk en de pdf, kop- en voetteksten met paginanummer, datum en titel, pagina-einden, inhoudsopgave met paginanummers, voetnoten, stijlen (Titel, Ondertitel, Kop 1–4, Citaat, Codeblok), alinea-opmaak, opmaak kopiëren, opmerkingen met antwoorden, tabellen, afbeeldingen, zoeken en vervangen |
| **Pillar Sheets** | Spreadsheets | Ruim 150 functies met Nederlandse én Engelse namen (`SOMMEN.ALS`, `ALS.VOORWAARDEN`, `X.ZOEKEN`, `TEKST`, datum-, tijd- en financiële functies), grafieken (kolom, staaf, lijn, vlak, cirkel, ring, spreiding), samengevoegde cellen, celranden, voorwaardelijke opmaak met kleurenschalen en gegevensbalken, titels blokkeren, tekstterugloop, zoeken en vervangen, gegevensvalidatie met keuzelijsten, automatisch filter, meerdere bladen |
| **Pillar Slides** | Presentaties | Thema's en indelingen, tekst, 19 vormen en pijllijnen, afbeeldingen (bijsnijden, schaduw, doorzichtigheid), tabellen en grafieken, dia-overgangen en animaties per element, diasorteerder, verborgen dia's, dianummers en voettekst, presenteren met sprekersweergave (volgende dia, notities, klok), laserpointer en zwart scherm |
| **Pillar Notes** | Notitieblokken | Secties met een eigen kleur en pagina's daarbinnen, afvinklijsten, koppen, lijsten, tabellen, afbeeldingen en koppelingen, zoeken door het hele notitieblok, pagina's dupliceren en verplaatsen |
| **Pillar Agenda** | Agenda, taken en contacten | Maand- en weekweergave, afspraken met categorie, plaats en notities, hele dagen en meerdaagse afspraken, herhalingen, slepen naar een andere dag, takenlijst met datum en prioriteit, adresboek met verjaardagen in de agenda, Nederlandse feestdagen |
| **Pillar Base** | Databases | Meerdere tabellen, velden met een type (tekst, getal, bedrag, datum, vinkje, keuzelijst, koppeling, verwijzing naar een andere tabel), bewerken in het raster of in een formulier, sorteren, filteren en zoeken, somregel, plakken uit een spreadsheet |
| **Pillar Draw** | Diagrammen en posters | Vormen, tekstvakken en afbeeldingen, lijnen en pijlen die aan vormen vastzitten en meebewegen, uitlijnen en verdelen, meerdere pagina's met een eigen formaat, export als PNG en SVG |
| **Pillar Project** | Projectplanning | Takenlijst met Gantt-diagram, samenvattingstaken en mijlpalen, koppelingen (EB/BB/EE/BE) met vertraging, automatisch plannen op werkdagen met Nederlandse feestdagen en eigen vrije dagen, kritiek pad, basislijn, middelen met weekbelasting, bord- en kalenderweergave, het diagram als PNG, SVG of liggende pdf |
| **Pillar Forms** | Formulieren, enquêtes en quizzen | 14 vraagtypen (keuze, schaal, sterren, rangschikken, raster, …), secties, validatie en vertakking; invullen in de app of in kioskmodus; delen als één los HTML-bestand dat in elke browser werkt en een antwoordbestand of e-mail teruggeeft; antwoorden als samenvatting met grafieken, per inzending of als tabel, met filter en quizscores |
| **Pillar Mail** | E-mail (alleen in de Windows-app) | Je eigen account via IMAP en SMTP, meerdere accounts met kant-en-klare instellingen voor onder meer Gmail, iCloud, Yahoo, Ziggo, KPN en XS4ALL, mappen, gesprekken, zoeken, bijlagen, concepten en handtekeningen, adressen uit Pillar Agenda, melding bij nieuwe post en een lokale kopie om zonder verbinding te lezen |

Elke app met documenten heeft sjablonen en slaat automatisch op.

## Bestanden

Het eigen bestandstype van Pillar is `.pillar`: één bestand per document, voor alle apps. Daarnaast leest en schrijft Pillar de bestanden van andere programma's. Zo'n bestand **importeer** je: Pillar maakt er een nieuw Pillar-document van en laat het oorspronkelijke bestand ongemoeid. Terug naar het andere formaat gaat met **Bestand → Exporteren**.

| Soort | Openen (importeren) | Exporteren |
| --- | --- | --- |
| Documenten | `.docx` `.docm` `.dotx` `.odt` `.rtf` `.txt` `.md` `.html`, en van oudere Word-versies `.doc` `.dot` | `.docx` `.odt` `.rtf` `.txt` `.md` `.html` `.pdf` |
| Spreadsheets | `.xlsx` `.xlsm` `.xltx` `.ods` `.csv` `.tsv`, en van oudere Excel-versies `.xls` | `.xlsx` `.ods` `.csv` `.tsv` `.pdf` |
| Presentaties | `.pptx` `.ppsx` `.potx` `.odp`, en van oudere PowerPoint-versies `.ppt` `.pps` | `.pptx` `.odp` `.pdf` |
| Agenda en contacten | `.ics` `.vcf` | `.ics` `.vcf` |
| Planning | Microsoft Project XML (`.xml`), `.csv` | Microsoft Project XML, `.csv`, PNG, SVG, pdf |
| Overig | `.json` `.xml`, afbeeldingen (`.png` `.jpg` `.gif` `.webp` `.bmp` `.svg`), e-mailberichten (`.eml`, in Mail), antwoorden op een formulier (`.pillarantwoord`, in Forms) | `.json`, PNG en SVG uit Draw en Sheets-grafieken |

Drie dingen gelden in elke app:

- **Bestand → Importeren uit ander bestand…** opent een bestand van een ander programma in de app waar je in zit. Een Excel-bestand kun je dus ook in Base openen als tabel, of een Word-document in Notes.
- **Bestand → Exporteren als ander bestandstype…** laat alle formaten zien waarin het document kan worden weggeschreven.
- **Bestand → Openen in andere app…** zet het document om naar een andere Pillar-app: een tabel uit Base wordt een spreadsheet, een spreadsheet een document, een document een presentatie.

Op de startpagina kun je een bestand ook gewoon in het venster loslaten.

## Hoe het werkt

- Pillar is een statische site: gewone HTML, CSS en JavaScript, zonder bouwstap en zonder externe bibliotheken in de pagina's. Ook de Office-bestanden leest en schrijft Pillar met eigen code.
- In de browser worden bestanden bewaard in de opslag van je browser (`localStorage`). Ze verlaten je apparaat niet, maar staan dus ook alleen in die ene browser. Gebruik **Bestand → Downloaden als Pillar-bestand** om een bestand te bewaren of naar een ander apparaat mee te nemen.
- De Windows-app toont dezelfde pagina's in een eigen venster en kan daarnaast lezen en schrijven op je schijf. Alleen Pillar Mail gebruikt het netwerk, en alleen om met jouw mailserver te praten.

## Pillar voor Windows

### Downloaden en installeren

1. Ga naar de [nieuwste release](../../releases/latest) en download `Pillar-Setup-<versie>.exe`.
2. Start het bestand. De app is niet digitaal ondertekend; Windows toont daarom de melding "Uw pc wordt beschermd". Kies **Meer informatie → Toch uitvoeren**.
3. Pillar installeert zich voor jouw gebruiker; beheerdersrechten zijn niet nodig.

Na de installatie vind je in het startmenu:

- **Pillar**: de startpagina met alle apps en je recente bestanden;
- **Pillar Write**, **Pillar Sheets**, **Pillar Slides**, **Pillar Notes**, **Pillar Agenda**, **Pillar Base**, **Pillar Draw**, **Pillar Project**, **Pillar Forms** en **Pillar Mail**: elke app met een eigen pictogram, die je los aan de taakbalk kunt vastmaken.

In de Verkenner opent een dubbelklik op een `.pillar`-bestand het in de juiste app. Bij Office-, OpenDocument- en tekstbestanden staat Pillar onder **Openen met**; je standaardprogramma voor die bestanden verandert niet.

In dezelfde release staat ook `Pillar-<versie>-draagbaar.exe`: die start Pillar zonder te installeren, bijvoorbeeld vanaf een usb-stick (zonder snelkoppelingen en bestandskoppelingen).

Verwijderen gaat via **Instellingen → Apps**; de snelkoppelingen en koppelingen verdwijnen dan weer.

### Werken met bestanden

- **Opslaan (Ctrl+S)** vraagt de eerste keer waar het bestand moet komen en slaat het op als `.pillar`-bestand. Daarna schrijft Pillar elke wijziging vanzelf naar dat bestand; in de balk bovenin staat waar het is opgeslagen.
- **Opslaan als… (Ctrl+Shift+S)** maakt een kopie onder een andere naam of op een andere plek en werkt daarin verder.
- **Openen… (Ctrl+O)** opent een `.pillar`-bestand of een bestand van een ander programma.
- **Exporteren** vraagt telkens waar het bestand moet komen.
- Is een bestand buiten Pillar veranderd (bijvoorbeeld via OneDrive of een collega), dan opent Pillar de versie van schijf. Had je zelf ook nog wijzigingen die niet in het bestand stonden, dan vind je die apart terug bij je recente bestanden. Verandert het bestand terwijl je het open hebt, dan overschrijft Pillar het niet vanzelf maar vraagt wat je wilt: jouw versie opslaan, een kopie maken of de versie van schijf laden.
- Bestanden die je nog niet hebt opgeslagen, bewaart Pillar zelf in `%APPDATA%\Pillar`, zodat er niets verloren gaat als je het venster sluit.

### Pillar Mail

Mail werkt met elk account dat IMAP en SMTP aanbiedt. Bij Gmail, iCloud en Yahoo heb je een app-wachtwoord nodig; het accountvenster legt uit hoe. Wachtwoorden worden versleuteld bewaard met de gegevensbeveiliging van Windows, en afbeeldingen van internet laden pas als jij dat wilt. Outlook.com, Hotmail en Microsoft 365 werken niet, omdat Microsoft daar alleen aanmelden via OAuth toestaat.

### Zelf bouwen

```bash
npm install
```

```bash
npm start
```

`npm start` opent de app vanuit de broncode; `npm start -- --app=sheets` start direct in één app. De installer en de draagbare versie bouw je op Windows met:

```bash
npm run dist
```

De bestanden komen in de map `dist/`. GitHub bouwt de app bij elke wijziging opnieuw, installeert de installer op een Windows-machine, test de geïnstalleerde app en verwijdert haar weer ([Actions → Windows-app](../../actions/workflows/windows-app.yml)).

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

Het rekenwerk van elke app en alle bestandsformaten hebben eigen tests; de formaten worden getest met echte bestanden uit Word, Excel, PowerPoint en LibreOffice:

```bash
npm test
```

Een tweede set start de echte app en controleert elke app, het openen en omzetten van bestanden en wat er op schijf komt te staan. Mail wordt getest tegen een nagebootste mailserver:

```bash
npm run test:desktop
```

Op Linux zonder beeldscherm zet je daar `xvfb-run -a` voor.

## Opbouw

```
index.html        startpagina met de apps en recente bestanden
<app>.html        een pagina per app: write, sheets, slides, notes, agenda, base, draw, project, forms, mail
css/              stijlen (pillar.css is gedeeld)
js/core.js        gedeelde kern: opslag, menu's, dialogen, bestanden
js/<app>.js       de app zelf
js/formula.js, sheetops.js, chart.js     rekenwerk en grafieken van Sheets
js/pages.js       pagina-indeling van Write
js/deck.js        vormen, grafieken en animaties van Slides
js/calendar.js    rekenwerk van Agenda: datums, herhalingen, feestdagen, iCalendar en vCard
js/table.js       rekenwerk van Base: veldtypen, sorteren, filteren en CSV
js/geometry.js    rekenwerk van Draw: vormen, verbindingslijnen, uitlijnen en tekstafbreking
js/schedule.js    rekenwerk van Project: plannen, kritiek pad, Microsoft Project XML
js/survey.js      rekenwerk van Forms: vragen, validatie, antwoorden en het invulbestand
js/mailutil.js    hulpfuncties van Mail
js/formats.js     register van bestandsformaten; laadt de omzetters pas als ze nodig zijn
js/neutral*.js    de tussenvorm waarmee elke app naar elke andere app kan omzetten
js/fmt-*.js       een bestand per formaat of familie (docx, odt, xlsx, ods, pptx, odp, tekst, md, rtf, oude Office-bestanden, …)
js/zip.js, xml.js, ole.js   zip-, XML- en OLE-lezers waar de formaten op steunen
desktop/          de Windows-app: main.js (vensters en bestanden), mail.js (IMAP en SMTP), preload.js (brug naar de pagina's), lib.js (hulpfuncties)
build/            pictogrammen en de aanvulling op de installer (snelkoppelingen en "Openen met")
tests/            tests per module, per formaat en van de app als geheel
.github/          workflow die de Windows-app test, bouwt, installeert en uitbrengt
```

## Bekende beperkingen

- Geen samenwerking of synchronisatie: in de browser staat alles lokaal in die ene browser, in de Windows-app in bestanden op je eigen schijf.
- De Windows-app is niet digitaal ondertekend en werkt zichzelf niet bij; een nieuwe versie installeer je over de oude heen.
- Office-bestanden worden omgezet, niet bewerkt: wat Pillar niet kent (macro's, draaitabellen, SmartArt, ingesloten objecten, bijgehouden wijzigingen) gaat bij het importeren verloren. Het oorspronkelijke bestand blijft daarom altijd onaangetast.
- Oude binaire Office-bestanden (`.doc`, `.xls`, `.ppt`) kunnen alleen worden gelezen, en dan vooral de tekst en tabellen: van `.xls` komen de uitkomsten mee en niet de formules, van `.doc` en `.ppt` geen afbeeldingen.
- Pdf-bestanden kunnen niet worden geïmporteerd; exporteren naar pdf kan wel.
- Bestanden met een wachtwoord kan Pillar niet openen.
- Write: voetnoten staan aan het eind van het document en tekstkolommen ontbreken.
- Mail: geen Outlook.com, Hotmail of Microsoft 365 (geen OAuth), en zoeken gaat per map.
- Project: plant in hele werkdagen, zonder uren en zonder automatisch nivelleren; `.mpp`-bestanden worden niet gelezen (Microsoft Project XML wel).
- Gemaakt voor desktopbrowsers; op een telefoon werkt het, maar het is er niet voor ontworpen.
