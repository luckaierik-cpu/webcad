# PLAN – webová 2D CAD aplikácia (pracovný názov „WebCAD“)

Stav: **schválené 2026-12-20**. Implementácia prebieha po milníkoch.

---

## 1. Ciele a rozsah

| Milník | Obsah | Kritérium hotovosti |
|---|---|---|
| M1 – základ | nekonečná plocha, zoom/pan (myš + dotyk), mriežka, príkazový riadok SK/EN, súradnice abs/rel/polár, ÚSEČKA, LOMENÁ, OBDĹŽNIK, KRUŽNICA, OBLÚK, osnap (koncový bod, stred úsečky, stred kružnice, priesečník, kolmica), ORTO, undo/redo, PWA | build + testy zelené |
| M2 – úpravy | výber (klik, okno, prekríženie), ZMAZAT, POSUN, KOPIA, OTOC, ZRKADLI, ODSAD, ORIEZNI, PREDLZ, ZAOBLI, vrstvy (farba, viditeľnosť, zámok) | build + testy zelené |
| M3 – kóty a súbory | kóty lineárna/zarovnaná/polomer/priemer, JSON uložiť/otvoriť, autosave do localStorage, DXF R12 export/import | scenár z „Hotovo znamená“ prejde |

**V rozsahu od 2026-12-22:** príprava dielov pre CNC frézku Heidenhain TNC 640 (2,5D) – spevnenie importu DXF, výber kontúr a CAM s výstupom Klartext. Fázy F1a–F4 a akceptačné kritériá sú v `docs/BACKLOG.md`, rozhodnutia v kap. 9.2.

Mimo rozsahu: 3D extrúzia (replicad), STL/STEP (len návrh, kap. 9.1), ISO G-kód a iné riadiace systémy.

Výslovne **nepridávam** (nebolo požadované): prichytenie na mriežku (SNAP/F9), typy čiar, hrúbky čiar, bloky, šrafy, tlač. Ak ich chceš, povedz.

**Text ako samostatná entita je povolený a patrí do rozsahu** (rozhodnutie používateľa 2026-12-21, potvrdené 2026-12-22; úloha TEXT v `docs/BACKLOG.md`).

---

## 2. Kľúčové rozhodnutia

### 2.1 Vykresľovanie: **Canvas 2D** (nie Three.js)

Dôvody:
1. **Hrúbka čiar** – WebGL (a teda Three.js `LineBasicMaterial`) kreslí čiary na väčšine platforiem vždy 1 px; hrubšie čiary (výber, zvýraznenie, kóty) vyžadujú `Line2`/vlastné shadery. Canvas 2D má `lineWidth` natívne.
2. **Text** – kóty potrebujú text; v Canvas 2D je to `fillText`, v Three.js treba SDF fonty alebo textúry.
3. **Presnosť** – transformáciu svet→obrazovka počítam sám v JS (double). Do Canvasu idú už malé obrazovkové súradnice, takže ani pri súradniciach 10⁶ mm nevzniká chvenie, ktoré pri WebGL spôsobuje float32 v GPU.
4. **Jednoduchosť a veľkosť** – žiadna závislosť, menší bundle, rýchlejší štart PWA na mobile.
5. **Výkon** – pre desiatky tisíc entít postačuje (prekresľuje sa len pri zmene, „dirty flag“ + `requestAnimationFrame`, orezanie podľa bounding boxu).

Cena / riziko: pri veľmi veľkých výkresoch (≫ 50 000 entít) bude Canvas 2D pomalší než WebGL. Riešenie, ak nastane: priestorový index + cache vrstiev do offscreen canvasu. Renderer je za rozhraním `Renderer`, takže výmena je lokálna.
3D (neskôr) dostane **samostatný** Three.js pohľad, nie výmenu 2D renderera.

### 2.2 UI: React 19 len na panely

- Canvas, gestá a nástroje žijú **mimo Reactu** (žiadny re-render pri pohybe myši).
- React kreslí: príkazový riadok + história, panel nástrojov, stavový riadok (súradnice, ORTO, OSNAP), panel vrstiev, mobilnú klávesnicu.
- Stav pre React cez vlastný malý observable store + `useSyncExternalStore` → **žiadny Redux/Zustand**.

### 2.3 Knižnice

| Knižnica | Účel | Prečo |
|---|---|---|
| vite 8, typescript (strict) | build | požiadavka |
| react, react-dom, @vitejs/plugin-react | panely | povolené, malý rozsah použitia |
| vite-plugin-pwa (Workbox) | manifest + service worker | štandardné, generuje precache zoznam z buildu; ručný SW by sa ľahko rozišiel s hashovanými súbormi |
| vitest | unit testy geometrie, parsera, príkazov, DXF | požiadavka, zdieľa Vite konfiguráciu |
| @playwright/test **1.63.x** | E2E | požiadavka; verzia zladená s predinštalovaným Chromiom v prostredí |

**Vlastný kód** (zámerne bez knižníc): geometria, DXF writer/reader (R12 je jednoduchý formát dvojíc „kód/hodnota“; existujúce JS knižnice väčšinou píšu R2000+ a nemám nad výstupom kontrolu), parser príkazového riadku.

Verzie overím pri inštalácii (TypeScript 7 / Vite 8 sú nové – ak `vite-plugin-pwa` nebude kompatibilný, použijem poslednú kompatibilnú kombináciu a napíšem to).

---

## 3. Architektúra

```
          ┌──────────── UI (React panely) ─────────────┐
          │ CommandLine  Toolbar  StatusBar  Layers  Keypad
          └───────▲───────────────────────────┬────────┘
                  │ store (observable)        │ text príkazu / súradnice
┌─────────────────┴───────────┐     ┌─────────▼──────────┐
│ Render (Canvas2D)           │     │ Input              │
│  camera, grid, entities,    │◄────│  pointer/touch/    │
│  overlays (preview, snap)   │     │  wheel, parser     │
└─────────────▲───────────────┘     └─────────┬──────────┘
              │ číta                           │ udalosti (bod, text, Esc, Enter)
┌─────────────┴───────────────┐     ┌─────────▼──────────┐
│ Model: Document             │◄────│ Tools (interaktívne│
│  entities, layers           │ exe │  príkazy CIARA…)   │
│  UndoStack + DocCommands    │     │  + Snap engine     │
└─────────────▲───────────────┘     └─────────┬──────────┘
              │                                │ volá
              └──────── Geometry (čisté funkcie, bez stavu) ◄┘
```

Pravidlo závislostí (vynútené testom, ktorý kontroluje importy):
`geometry` → nič; `model` → `geometry`; `commands` → `model`, `geometry`; `tools`/`snap` → `commands`, `model`, `geometry`; `cam` (od F3) → `model`, `geometry`; `tools` a `io` smú navyše používať `cam`; `render`, `input`, `ui` → čokoľvek nad nimi. **`geometry`, `model` ani `cam` nesmú importovať DOM, Canvas, React.**

CAM (od F3): dáta (polotovar, nástroje, operácie) sú v `model/cam.ts` a menia sa len cez `DocCommand`; výpočty a kontroly sú čisté funkcie v `src/cam`; zápis `.H` a čítanie TOOL.T sú v `src/io/klartext`. Test architektúry sa rozšíri pri vzniku vrstvy.

### 3.1 Geometrický model (`src/geometry`, `src/model`)

- Súradnice v **mm**, typ `number` (IEEE-754 double). Os Y smeruje **hore** (CAD konvencia), preklopenie rieši iba kamera.
- Uhly interne v **radiánoch**, v UI a DXF v stupňoch (proti smeru hodín od +X).
- Entity sú **nemenné (immutable)** dátové objekty s `id`, `layerId`:
  - `Line {p1, p2}`
  - `Circle {center, r}`
  - `Arc {center, r, start, end}` – vždy CCW (ako DXF)
  - `Polyline {vertices: {x, y, bulge}[], closed}` – oblúkové segmenty cez bulge = tan(θ/4) (ako DXF); **obdĺžnik = uzavretá polyline** (ako v AutoCADe), čo umožní ZAOBLI všetky rohy naraz
  - `Dimension` (M3) – `linear | aligned | radius | diameter`, definičné body + odsadenie; geometria kóty (čiary, šípky, text) sa **odvodzuje** čistou funkciou, neukladá sa
- Čisté funkcie s unit testami: vektorová matematika, bbox, transformácie (posun, rotácia, zrkadlenie), vzdialenosť bod–entita, **priesečníky** (úsečka/úsečka, úsečka/kružnica, kružnica/kružnica, s oblúkmi a segmentmi polyline), **kolmica** (päta kolmice na úsečku/kružnicu/oblúk), **dotyčnica** (z bodu ku kružnici; spoločné dotyčnice dvoch kružníc – pre ZAOBLI), **offset**, **trim**, **extend**, **fillet**.
- Tolerancie v jednom súbore `geometry/tolerance.ts`: `EPS_LEN = 1e-9 mm` (algebra), `EPS_POINT = 1e-6 mm` (zhoda bodov), `EPS_ANGLE = 1e-12 rad`. Testy pokrývajú aj hraničné prípady (rovnobežné, dotyk, nulová dĺžka).

### 3.2 Command pattern a undo/redo (`src/commands`)

Dve úrovne „príkazov“ – aby sa nemiešali pojmy:
1. **Interaktívny nástroj (Tool)** – to, čo používateľ volá v príkazovom riadku (CIARA, POSUN…). Zbiera vstupy.
2. **DocCommand** – atómová, vratná zmena dokumentu: `{ label, do(doc), undo(doc) }`. Jediná cesta, ako meniť dokument.

Implementácie: `AddEntities`, `RemoveEntities`, `ReplaceEntities` (pred/po snímky – keďže entity sú immutable, je to lacné a robustné), `AddLayer`, `UpdateLayer`, `Composite` (napr. ORIEZNI = nahradenie 1 entity 2 novými).
`UndoStack` s limitom (napr. 200 krokov). Lomená čiara: počas kreslenia funguje voľba „Späť“ (posledný bod), po ukončení je celá čiara 1 krok undo – ako v AutoCADe.

### 3.3 Nástroje ako async funkcie (`src/tools`)

Nástroj je `async function` s promptmi v štýle AutoCAD-u – číta sa ako scenár a dá sa testovať bez UI (podsunú sa vstupy):

```ts
async function lineTool(ctx: ToolContext) {
  let p1 = await ctx.getPoint({ prompt: sk.line.first });
  for (;;) {
    const p2 = await ctx.getPoint({ prompt: sk.line.next, base: p1,
      preview: (c) => [line(p1, c)], options: ['undo'] });
    ctx.execute(new AddEntities([line(p1, p2)]));
    p1 = p2;
  }
}
```
Esc → `ctx` vyhodí `CancelError`, Enter na prázdnom vstupe → ukončenie. Pri `getPoint` sa automaticky uplatní ORTO, osnap a „base“ pre relatívne súradnice.

### 3.4 Príkazový riadok a vstup súradníc (`src/input/parse.ts`)

- Absolútne `10,20`, relatívne `@10,5`, polárne `@50<30` (a absolútne polárne `50<30`).
- **Desatinná bodka** (`12.5,3`) – čiarka je oddeľovač súradníc, rovnako ako v AutoCADe. (V kótach sa zobrazí desatinná čiarka podľa STN – viď otázky.)
- Samotné číslo pri známom smere = „priame zadanie vzdialenosti“ v smere kurzora (napr. pri ORTO). Je to štandard AutoCAD-u; potrebné pre pohodlné kreslenie na mobile.
- Aliasy: porovnávanie bez diakritiky a bez ohľadu na veľkosť písmen (`ČIARA` = `ciara` = `LINE` = `L`). Enter/medzerník na prázdnom riadku zopakuje posledný príkaz.
- Voľby v hranatých zátvorkách (`[Späť/Zavrieť]`) sú klikateľné – na mobile kľúčové.

Návrh aliasov (potvrď/uprav):

| Funkcia | SK | EN | Skratka |
|---|---|---|---|
| Úsečka | CIARA | LINE | L |
| Lomená čiara | LOMENA | PLINE | PL |
| Obdĺžnik | OBDLZNIK | RECTANG | REC |
| Kružnica | KRUZNICA | CIRCLE | C |
| Oblúk | OBLUK | ARC | A |
| Zmazať | ZMAZAT | ERASE | E |
| Posun | POSUN | MOVE | M |
| Kópia | KOPIA | COPY | CO |
| Otočiť | OTOC | ROTATE | RO |
| Zrkadliť | ZRKADLI | MIRROR | MI |
| Odsadiť | ODSAD | OFFSET | O |
| Orezať | ORIEZNI | TRIM | TR |
| Predĺžiť | PREDLZ | EXTEND | EX |
| Zaobliť | ZAOBLI | FILLET | F |
| Kóta lineárna | KOTALIN | DIMLINEAR | DLI |
| Kóta zarovnaná | KOTAZAR | DIMALIGNED | DAL |
| Kóta polomer | KOTAPOL | DIMRADIUS | DRA |
| Kóta priemer | KOTAPRIEM | DIMDIAMETER | DDI |
| Vrstvy | VRSTVA | LAYER | LA |
| Späť / Znovu | SPAT / ZNOVU | UNDO / REDO | U / Ctrl+Y |
| Zoom | ZOOM (Rozsah, Okno) | ZOOM | Z |
| Orto / Osnap | ORTO / UCHOP | ORTHO / OSNAP | F8 / F3 |
| Súbory | ULOZ, OTVOR, DXFEXPORT, DXFIMPORT, NOVY | SAVE, OPEN, DXFOUT, DXFIN, NEW | – |

Rozsah volieb kreslenia (minimálny, AutoCAD-kompatibilný): KRUŽNICA – stred + polomer / `P` priemer; OBLÚK – 3 body a voľba Začiatok‑Stred‑Koniec; OBDĹŽNIK – 2 rohy (`@100,50`); LOMENÁ – úsečkové segmenty, `Z`avrieť, `S`päť.

### 3.5 Prichytávanie (`src/snap`)

- Režimy: Koncový bod, Stred úsečky (aj stred segmentu polyline/oblúka), Stred kružnice/oblúka, Priesečník, Kolmica (voči bázovému bodu aktuálneho promptu).
- Priorita pri zhode: koncový bod > priesečník > stred > kolmica > voľný bod; v rámci typu najbližší.
- **Doplnené 2026-12-21 (požiadavka používateľa):** Kvadrant (0°/90°/180°/270° kružnice a oblúka, aj oblúkového segmentu lomenej), Dotyčnica (z bázového bodu promptu ku kružnici/oblúku) a Najbližší bod (na úsečke, kružnici, oblúku). Najbližší bod je predvolene **vypnutý** (ako v AutoCADe) – inak by chytal každý bod pri čiare a prebíjal ORTO; zapína sa v menu ▾ pri UCHOP. Priorita: koncový bod > priesečník > stred úsečky > {kvadrant, dotyčnica, stred ťuknutý priamo – vyhrá bližší} > kolmica > najbližší bod > stred cez obvod kružnice. Značky: kosoštvorec, kruh s dotyčnicou, presýpacie hodiny.
- Clona (aperture) v **obrazovkových px**: myš 10 px, dotyk 24 px (prst je nepresný).
- Značky v štýle AutoCAD-u (štvorec, trojuholník, kruh, krížik, symbol kolmice) + tooltip po slovensky.
- ORTO: bod sa premietne na vodorovnú/zvislú os cez bázový bod; zadané súradnice ORTO neovplyvní (ako v AutoCADe).
- Výkon: kandidáti sa hľadajú len v entitách, ktorých bbox pretína clonu; priesečníky len medzi týmito entitami.

### 3.6 Kamera, zoom, pan, mriežka (`src/render`)

- `Camera {cx, cy, scale}` (px/mm), `worldToScreen`/`screenToWorld` – čisté funkcie, testované.
- Myš: koliesko = zoom okolo kurzora, stredné tlačidlo (ťahanie) = pan, dvojklik stredným = Zoom Rozsah.
- Dotyk (Pointer Events): **dva prsty** = súčasne pinch-zoom okolo stredu prstov + pan; `touch-action: none` na canvase.
- Mriežka adaptívna: krok 1‑2‑5 × 10ⁿ mm tak, aby bol ≥ ~12 px; každá 10. čiara výraznejšia; os X/Y zvýraznená.
- High-DPI: canvas sa škáluje podľa `devicePixelRatio`.

### 3.7 Mobilné ovládanie (najväčšie UX riziko)

> **Aktualizácia 2026-12-20:** primárny vstup je S Pen s hoverom (viď kap. 8, bod 5). Nižšie opísaný režim pre prst/pasívne pero je záložný režim v nastaveniach.

Na dotyku neexistuje „hover“, takže nie je čo prichytiť pred kliknutím. Návrh:
- **Jeden prst – ťahanie počas promptu na bod:** zobrazí sa nitkový kríž **posunutý ~60 px nad prst** (prst ho nezakrýva) s osnap značkou; **zdvihnutie prsta = potvrdenie bodu**. Krátky ťuk = bod priamo na mieste ťuku (so snapom).
- **Jeden prst – ťahanie mimo príkazu:** výberové okno (zľava = okno, sprava = prekríženie) – M2.
- **Dva prsty:** zoom + pan (požiadavka).
- **Vlastná kompaktná klávesnica** (číslice, `.`, `,`, `@`, `<`, `-`, ⌫, Enter, Esc, + tlačidlá volieb). Dôvod: numerická klávesnica Androidu nemá `@` ani `<` a plná klávesnica zakryje polovicu výkresu. Systémovú klávesnicu bude možné vyvolať tiež (na písanie názvov príkazov).
- Panel nástrojov s ikonami + slovenskými popiskami, tlačidlá Späť/Znovu stále viditeľné, veľkosť cieľov ≥ 44 px.

### 3.8 Výber a úpravy (M2)

- Klik/ťuk = entita najbližšia v clone; Shift+klik (desktop) / prepínač „Odobrať“ (mobil) = odobratie.
- Okno zľava doprava (plná modrá) = entity úplne vnútri; sprava doľava (prerušovaná zelená) = entity pretínajúce okno alebo vnútri (ako AutoCAD).
- Podporovaný predvýber aj výber vo vnútri príkazu („Vyberte objekty:“).
- ODSAD: úsečka, kružnica, oblúk, polyline (vrátane oblúkových segmentov; rohy spájané predĺžením/orezaním susedných segmentov). Viď riziká.
- ORIEZNI/PREDLZ: režim „všetko sú hrany“ (rýchly ako v novom AutoCADe) – ťukne sa na časť, ktorá sa má odstrániť/predĺžiť; úsečka, oblúk, kružnica (→ oblúk), polyline (rozdelenie / predĺženie koncového segmentu).
- ZAOBLI: polomer `R`, dve úsečky / dva segmenty polyline / úsečka‑oblúk, a voľba **`P` Lomená čiara = zaobliť všetky rohy polyline** (presne to treba na obdĺžnik R5). R=0 = ostrý roh (orezanie/predĺženie).
- Vrstvy: pridať, premenovať, aktuálna, farba, viditeľná, zamknutá (zamknutú nemožno vybrať/upraviť, kreslí sa stlmene). Vrstva „0“ je nezmazateľná.
- **Farby vrstiev = paleta ACI (AutoCAD Color Index 1–255)**. Dôvod: DXF R12 nepozná RGB („true color“ prišiel v R2004); voľba z ACI zaručí, že farba po exporte a reimporte sedí.

### 3.9 Kóty (M3)

- Lineárna (vodorovná/zvislá podľa smeru ťahania, voľby `H`/`V`), zarovnaná, polomer (`R5`), priemer (`Ø10`).
- Jeden pevný kótovací štýl (ISO‑25: výška textu 2,5 mm, šípky 2,5 mm, presah 1,25 mm, odsadenie 0,625 mm); text = nameraná hodnota, max. 2 desatinné miesta bez koncových núl. Upraviteľný štýl nie je v rozsahu.
- Kóty sú **neasociatívne** (po posunutí obrysu sa neaktualizujú) – asociativita nebola požadovaná a výrazne by zvýšila zložitosť.

### 3.10 Súbory (M3)

- **Projekt JSON**: `{ format: "webcad", version: 2, units: "mm", layers, entities, cam, view }`, s migráciami podľa `version`. Validácia pri otvorení. **Verzia 2 (F3)** pridala `cam`: verziu softvéru TNC, polotovar, nulový bod, bezpečnú výšku, nástroje a operácie. Projekt verzie 1 sa otvorí bez zmeny výkresu, CAM dáta sú prázdne. Hodnota, ktorú používateľ nezadal, je `null` alebo chýba – aplikácia nič nedopĺňa. Staršia aplikácia súbor verzie 2 odmietne s hlásením, že je z novšej verzie.
- **Autosave**: localStorage, debounce ~1 s po každej zmene; pri štarte ponuka „Obnoviť neuložený výkres?“. Limit ~5 MB – pri prekročení upozornenie (nie tichá strata).
- Uloženie/otvorenie: na Android Chrome nie je File System Access API → stiahnutie súboru (`<a download>`) a `<input type="file">`; na desktop Chrome sa použije `showSaveFilePicker`, ak je k dispozícii.
- **DXF export R12 (AC1009)**: sekcie HEADER (`$ACADVER AC1009`, `$EXTMIN/MAX`), TABLES (LTYPE CONTINUOUS, LAYER s ACI a znamienkom pre vypnutú vrstvu, STYLE STANDARD), BLOCKS, ENTITIES. Mapovanie: LINE, CIRCLE, ARC, polyline → `POLYLINE/VERTEX/SEQEND` s bulge (R12 nemá LWPOLYLINE), kóta → `DIMENSION` + anonymný blok `*Dn` s vykreslenou geometriou (tak to R12 vyžaduje; čítačky, ktoré DIMENSION nepodporujú, aspoň zobrazia blok).
- **DXF import**: čítanie R12 aj novších ASCII DXF (LINE, CIRCLE, ARC, LWPOLYLINE, POLYLINE 2D, TEXT, DIMENSION podporovaných typov, tabuľka LAYER). Nepodporované entity sa preskočia a používateľ dostane súhrn („Preskočené: 3× MTEXT, 1× HATCH“). **Rozšírenie:** prepočet jednotiek na mm a úplné hlásenie preskočených entít (F1a); INSERT, SPLINE, ELLIPSE, MTEXT a duplicity (F1b, čaká na reálne DXF).
- Overenie: v prostredí automaticky (1) round-trip testy export→import, (2) validácia `ezdxf` (Python, audit), (3) ak sa dá nainštalovať, otvorenie v **LibreCAD** cez príkazový riadok (`librecad dxf2png`) a kontrola vyrenderovaného obrázka. **Finálne overenie v „inom CAD programe“ na tvojej strane** – v kontajneri nemám AutoCAD.

### 3.11 PWA

- `vite-plugin-pwa`: manifest (názov, ikony 192/512 + maskable, `display: standalone`, orientácia ľubovoľná), precache všetkých assetov → plne offline.
- Aktualizácia: pri novej verzii lišta „Je dostupná nová verzia – Obnoviť“ (prompt, nie tichý reload uprostred kreslenia).
- **PWA na Androide vyžaduje HTTPS** → potrebujem hosting (viď otázka 1).

---

## 4. Štruktúra priečinkov

```
/ (koreň repozitára)
├─ PLAN.md, CLAUDE.md, README.md
├─ index.html
├─ package.json, tsconfig.json, vite.config.ts, playwright.config.ts
├─ public/icons/                 ikony PWA
├─ src/
│  ├─ main.tsx                   štart aplikácie
│  ├─ app/                       zloženie: store, AppController (prepája vrstvy)
│  ├─ geometry/                  ČISTÉ funkcie + *.test.ts vedľa nich
│  │  ├─ vec.ts, tolerance.ts, bbox.ts, transform.ts, angle.ts
│  │  ├─ intersect.ts, perpendicular.ts, tangent.ts, distance.ts
│  │  ├─ bulge.ts, offset.ts, trim.ts, extend.ts, fillet.ts
│  │  └─ dimension.ts            odvodená geometria kót (M3)
│  ├─ model/                     entity, Layer, Document, id generátor
│  ├─ cam/                       (od F3) čistá CAM logika: operácie, kontroly
│  ├─ commands/                  DocCommand, UndoStack, Add/Remove/Replace/Layer
│  ├─ tools/                     interaktívne príkazy (line.ts, pline.ts, …) + registry.ts (aliasy)
│  ├─ snap/                      osnap engine, ortho
│  ├─ input/                     parse.ts (súradnice), pointer.ts (myš/dotyk/gestá), keyboard.ts
│  ├─ render/                    camera.ts, grid.ts, canvasRenderer.ts, overlays.ts, aci.ts
│  ├─ io/
│  │  ├─ project.ts, autosave.ts
│  │  ├─ dxf/ writer.ts, reader.ts, tokens.ts
│  │  └─ klartext/               (od F3) zápis .H, čítanie TOOL.T
│  ├─ ui/                        React: CommandLine, Toolbar, StatusBar, LayersPanel, Keypad
│  ├─ i18n/sk.ts                 VŠETKY texty UI na jednom mieste
│  └─ architecture.test.ts       kontrola pravidiel importov
├─ e2e/                          Playwright: desktop + mobil (Pixel 7, dotyk)
└─ scripts/verify-dxf.py         ezdxf audit (voliteľne LibreCAD render)
```

---

## 5. Testovanie

- **Vitest (unit)**: celá `geometry/` (cieľ: každá verejná funkcia má testy vrátane hraničných prípadov), parser súradníc, aliasy, UndoStack, nástroje cez podsunuté vstupy (napr. „REC, 0,0, @100,50“ → uzavretá polyline 100×50), DXF writer (snapshot + round-trip), JSON migrácie.
- **Playwright (E2E)**, projekty `desktop-chromium` a `mobile` (emulácia Pixel 7, `hasTouch`):
  - M1: načítanie, nakreslenie obdĺžnika cez príkazový riadok, undo/redo, zoom kolieskom, pan.
  - M2: výber oknom/prekrížením (myš aj ťahanie perom), ZMAZAT, POSUN, ORIEZNI, ZAOBLI R5 polyline, panel vrstiev.
  - M3: kóta, export DXF (zachytenie stiahnutia + kontrola obsahu), uloženie/otvorenie JSON, obnova z autosave.
  - Pinch: Playwright nemá API na viac prstov → syntetické `PointerEvent`y / CDP `Input.dispatchTouchEvent`. Je to emulácia, nie reálne zariadenie.
- **CAM (od F3):** generovaný `.H` skontroluje simulátor z `Programovanie-cnc/tnc640-klartext` (kópia v testoch s uvedeným commitom, nie závislosť aplikácie); kontúry sa porovnajú s výkresom na ±0,001 mm. Prvý test na stroji: ukážková doska 200 × 100.
- `npm test` = Vitest + E2E rozloženie ribbonu (projekt `layout`) + E2E „ukážkový dielec“ (Playwright projekt `sample`, ~25 s; beží po každej zmene aj v CI). `npm run test:unit` = len Vitest; `npm run test:e2e` = všetky Playwright projekty (po každom milníku).
- **Ukážkový dielec** (`e2e/sample-part.spec.ts`, rozhodnutie používateľa 2026-12-20): na emulovanom telefóne 412 × 915 nakreslí výhradne cez UI (pero = body a uchopenie ťuknutím, prsty = zoom/posun, vlastná klávesnica = súradnice) dosku 200 × 100 s rohmi R10, otvory 4× Ø12 a Ø40, drážku 60 × 10 s osou 15 mm pod hornou hranou (ZAOBLI rovnobežných úsečiek) a 6 kót vo vrstvách OBRYS/OTVORY/KOTY. Overí model (±0,001 mm), uloží projekt, exportuje DXF, znova ho importuje a porovná, DXF nezávisle overí `scripts/check-sample-part.py` (Python ezdxf, vlastné očakávané hodnoty) a otvorí ukážku z menu. Výkres je zabalený v aplikácii ako „Otvoriť ukážku“ (menu ⋯, funguje offline); `UPDATE_SAMPLE=1 npm test` ho pregeneruje spolu so snímkami v `docs/test-screens/`. CI navyše inštaluje Chromium pre Playwright a Python balík ezdxf (len vývojové nástroje, nie závislosť aplikácie).

---

## 6. Riziká

| # | Riziko | Dopad | Opatrenie |
|---|---|---|---|
| 1 | Presnosť dotyku, chýba hover | vysoký – hlavný scenár je mobil | posunutý kríž nad prstom, väčšia clona snapu, súradnice z klávesnice, test na reálnom zariadení po M1 |
| 2 | Offset polyline s oblúkmi (degenerované segmenty, samopretínanie) | stredný | lokálne riešenie rohov + vyradenie segmentov so zápornou dĺžkou/polomerom; **globálne odstránenie samopretnutí v M2 nebude** (odhad: pokryje bežné obrysy, nie zložité tvary) |
| 3 | Kompatibilita DXF R12 kót medzi programami | stredný | DIMENSION + anonymný blok; ak cieľový program kóty zobrazí zle, voľba „exportovať kóty ako čiary a text“ |
| 4 | DXF R12 nemá jednotky ani RGB | nízky | výkres je v mm (cieľový program treba mať v mm); farby len ACI |
| 5 | Numerické tolerancie (priesečník pri dotyku, trim na koncovom bode) | stredný | centralizované EPS, testy hraničných prípadov |
| 6 | Klávesnica Androidu (`@`, `<`, zakrytie plochy) | stredný | vlastná klávesnica |
| 7 | Service worker podrží starú verziu | nízky | prompt na aktualizáciu, verzia v stavovom riadku |
| 8 | Limit localStorage (~5 MB) | nízky | upozornenie; neskôr IndexedDB |
| 9 | Neviem otvoriť DXF v AutoCADe v kontajneri | stredný | ezdxf + LibreCAD automaticky, finálne overenie ty |
| 10 | Nové hlavné verzie (TS 7, Vite 8) – nekompatibilné pluginy | nízky | pri inštalácii overím, prípadne o verziu nižšie |
| 11 | Kontajner je dočasný – necommitnutá/nepushnutá práca sa stratí | vysoký | push na GitHub po každom milníku (viď otázka 1) |
| 12 | Chyba v generovanom `.H` = kolízia na stroji | vysoký | kontroly blokujúce export, simulátor v testoch, test programu na TNC 640 pred prvým rezom |
| 13 | Neznáma verzia softvéru TNC (Q438 v cykle 24) | vysoký | povinné nastavenie bez predvolenej hodnoty; bez neho je export blokovaný |
| 14 | Výkres sa zmení po vytvorení operácie | vysoký | dotknutá operácia sa označí za neplatnú a blokuje export |
| 15 | Chýba originálny `.H` zo stroja (Deska_zebra.H je prepis z PDF) | stredný | nebrať ako záväzný vzor; formát overiť na origináli od používateľa |

---

## 7. Postup po milníkoch

Každý milník: implementácia → `npm run build` + `npm test` + `npm run test:e2e` → oprava chýb → git commit → (push + nasadenie) → návod na test na mobile.

Odhad rozsahu: M1 najväčší (infraštruktúra), M2 geometricky najnáročnejší (offset/trim/fillet), M3 hlavne DXF.

---

## 8. Rozhodnutia (odpovede na otázky, 2026-12-20)

1. **Repozitár a hosting:** nový GitHub repozitár `webcad`, nasadenie na **GitHub Pages** (`luckaierik-cpu.github.io/webcad`) cez GitHub Actions.
2. **CAD program na overenie DXF:** **AutoCAD** (overuje používateľ). V kontajneri automaticky ezdxf audit + LibreCAD render; DXF R12 bude cielene odladený na AutoCAD (správne TABLES, DIMENSION s anonymným blokom `*D`, `$DIMSTYLE`).
3. **Desatinný oddeľovač:** v kótach čiarka podľa STN (`Ø12,5`), v príkazovom riadku bodka.
4. **Aliasy:** podľa tabuľky v 3.4.
5. **Mobilné ovládanie – cieľové zariadenie: Samsung Galaxy S26 Ultra so S Pen** (aktívne pero, hover áno, Bluetooth nie):
   - Prvý krok M1 je diagnostická stránka `/pen-test/` (pointerType, pressure, tilt, buttons/button, hover, log 20 udalostí, kopírovanie výsledkov). **Finálne mapovanie ovládania sa nastaví až podľa výsledkov z telefónu.**
   - **Hover pera je primárny spôsob náhľadu osnapu** – optimalizovať na plynulosť (značka bez oneskorenia, aktualizácia UI max. raz za snímku).
   - **Bočné tlačidlo pera nie je povinné** (systém ho môže zachytiť pre Air Command). Enter, Esc a kontextové menu sú vždy dostupné ako tlačidlá na obrazovke; tlačidlo pera je len skratka navyše.
   - **Tlak pera sa ignoruje**; `pressure > 0` = „dotyk“.
   - Režim pasívne pero/prst (posunutý kríž nad prstom, kap. 3.7) zostáva len ako **záloha v nastaveniach**.
   - Rozloženie primárne **na výšku pre šírku ~412 CSS px**, na šírku sekundárne.
6. **CAM:** cieľový riadiaci systém je **Heidenhain TNC 640 Klartext**; CAM fáza nadviaže na aplikáciu v repozitári `luckaierik-cpu/Programovanie-cnc`, priečinok `tnc640-klartext/` (pôvodný repozitár `tnc640-klartext` je len presmerovanie).

---

## 8a. Mapovanie ovládania (FINÁLNE)

**Stav (2026-12-22):** používateľ overil pero na telefóne (S26 Ultra), funguje; mapovanie v tabuľke nižšie je **finálne**.

Spracovanie vstupu je samostatný modul `src/input/`:
- `mapping.ts` – **jediná konfiguračná tabuľka** gesto → akcia (`POINTER_MAPPING` pre režimy `pen` a `finger`, `KEY_MAPPING`, konštanty: posun kríža, tolerancia ťuku, clona snapu),
- `gestures.ts` – čisté rozpoznávanie gest (testované bez prehliadača), `keys.ts` – čisté mapovanie kláves,
- `dom.ts` – jediné miesto, ktoré počúva pointer/wheel/keyboard udalosti DOM,
- zvyšok aplikácie dostáva iba `InputAction` (`aim`, `pick`, `leave`, `pan`, `zoom`, `zoomExtents`, `command`, `typeChar`); vynucuje test architektúry.

| Gesto | Režim „Aktívne pero“ (predvolený) | Režim „Prst / pasívne pero“ (záloha v ⚙) |
|---|---|---|
| Hover pera | kurzor + náhľad osnapu (ak zariadenie hover posiela) | rovnako |
| Pero dotyk / ťahanie | kurzor + náhľad osnapu (funguje aj bez hoveru) | rovnako |
| Pero zdvihnutie | **zadanie bodu** | rovnako |
| Bočné tlačidlo pera | **ignorované** | ignorované |
| 1 prst ťuk | nič | zadanie bodu |
| 1 prst ťahanie | **posun (pan)** | kríž 60 px nad prstom, zdvihnutie = bod |
| 2 prsty | **zoom + posun** | zoom + posun |
| Dlaň / prst počas dotyku perom | ignorované (odmietnutie dlane) | ignorované |
| Myš | pohyb = kurzor, ľavé = bod, stredné ťahanie = pan, 2× stredné = zoom rozsah, koliesko = zoom | rovnako |
| Klávesnica | F8 ORTO, F3 UCHOP, Ctrl+Z/Ctrl+Y, Enter/medzerník, Esc, písanie → príkazový riadok | rovnako |

- Tlak pera sa ignoruje, `pressure > 0` / primárne tlačidlo = „dotyk“.
- Enter, Esc a kontextové menu (⋯) sú **vždy na obrazovke**; bočné tlačidlo pera sa nepoužíva.
- Clona snapu: myš 10 px, pero 12 px, prst 24 px.
- Náhľad osnapu sa počíta raz za snímku pre poslednú polohu kurzora (bez oneskorenia, bez zbytočnej práce pri vysokej frekvencii hoveru).

---

## 8b. M2 – spresnenia pri implementácii (2026-12-20)

Správanie, ktoré PLAN.md neurčoval presne; zvolené podľa AutoCAD-u, prípadne ako vedomé obmedzenie:

- **Výber:** ťuk/klik = objekt v clone; ťuk do prázdna = 1. roh okna, ďalší ťuk = 2. roh. **Ťahanie perom** (mimo promptu na bod) = okno od miesta dotyku. Myš: klik–klik (ako v AutoCADe). Záložný režim prst: ťahanie = okno s krížom 60 px nad prstom. Smer: zľava doprava = okno (plná modrá, úplne vnútri), sprava doľava = prekríženie (prerušovaná zelená, vnútri alebo dotyk). Kružnica, ktorá okno celé obopína bez dotyku, sa prekrížením nevyberie (ako v AutoCADe).
- **Odobratie z výberu:** Shift+klik (desktop) a prepínač **„Odobrať“** v riadku volieb (dotyk); vypne sa po skončení príkazu alebo zrušení výberu. Esc zruší rozpracované okno, potom príkaz, potom výber. Kláves **Delete** zmaže výber (v príkazovom riadku len keď je prázdny).
- **Predvýber** sa použije hneď pri „Vyberte objekty:“; po skončení príkazu sa výber zruší.
- **ORIEZNI (rýchly režim):** reznou hranou sú všetky viditeľné objekty (aj na zamknutej vrstve). Dotyčnica sa počíta ako rez. Rez v koncovom bode samotného objektu sa ignoruje. Objekt, ktorý nepretína nič, sa **zmaže** (správanie AutoCAD-u v rýchlom režime). Kružnicu/uzavretú polyline s jediným rezom orezať nemožno (hlásenie).
- **PREDLZ:** predlžuje sa koniec bližší k ťuknutiu k najbližšej hranici; hranica, ktorej sa koniec už dotýka, sa preskočí. Kružnicu a uzavretú polyline predĺžiť nemožno.
- **ODSAD:** výsledok na vrstve zdrojového objektu; vzdialenosť sa pamätá. Vnútorné odsadenie oblúka/kružnice s polomerom ≤ vzdialenosti → hlásenie, nič sa nepridá. Polyline, ktorej odsadenie by sa prevrátilo alebo samo pretlo, **vráti hlásenie namiesto chybnej geometrie** (riziko 2: samopretnutia sa neodstraňujú).
- **ZAOBLI:** podporované úsečka–úsečka, úsečka–oblúk, oblúk–oblúk, dva susedné segmenty jednej polyline a voľba `P` (všetky rohy polyline). Rovnobežné úsečky → polkružnica s priemerom = vzdialenosť, na konci prvej úsečky bližšie k ťuknutiu (polomer sa ignoruje, ako v AutoCADe). Kolineárne → hlásenie. R0 → ostrý roh. **Nepodporované (hlásenie):** kružnica, úsečka + segment inej polyline, nesusedné segmenty. Pri `P` sa dotyčnicové prechody úsečka–oblúk (už zaoblené rohy) ignorujú a zaoblia sa zvyšné ostré rohy; ostrý roh pri oblúkovom segmente sa preskočí a spočíta. Ak nie je čo zaobliť (polomer 0, všetky rohy zaoblené, krátke segmenty), vypíše sa to. Oblúk zaoblenia ide na vrstvu objektov, ak je spoločná, inak na aktuálnu.
- **Voľby ZAOBLI:** `Polomer` má skratku **R**, `Lomená čiara` skratku **P** (podľa 3.8; prvé písmená by kolidovali).
- **Vrstvy:** názov max. 31 znakov, unikátny bez ohľadu na veľkosť písmen; vrstvu „0“ nemožno premenovať ani zmazať; zmazať možno len prázdnu, neaktuálnu vrstvu. Nová vrstva nie je automaticky aktuálna. Všetky zmeny vrstiev (aj aktuálna vrstva) sú krokom Späť/Znovu. Objekty na zamknutej vrstve sa kreslia stlmene, nedajú sa vybrať ani upraviť, ale slúžia na uchopenie a ako hrany.
- **Návrh (neimplementované, nie je v PLAN.md):** presun objektov do inej vrstvy (vlastnosti objektu), uzly (grips).

## 8c. M3 – spresnenia pri implementácii (2026-12-20)

- **Kóty – model:** `DimensionShape` ukladá len definičné body (`p1`, `p2`, `loc`, `rotation`); čiary, šípky a text odvodzuje čistá funkcia `geometry/dimension.ts`. Kóta je entita ako ostatné (výber, POSUN/KOPIA/OTOC/ZRKADLI, vrstvy, Späť), ale **nie je** cieľom ani hranou ORIEZNI/PREDLZ/ODSAD/ZAOBLI a **nie je** cieľom uchopenia (jej body sú odvodené).
- **Kóty – správanie:** KOTALIN určí vodorovnú/zvislú podľa polohy kurzora (nad/pod = vodorovná, vľavo/vpravo = zvislá), voľby `H`/`V` smer zafixujú. **Výber objektu (2026-12-21):** Enter v prvej výzve („…alebo <vybrať objekt>“) → ťuk na úsečku alebo priamy segment lomenej čiary → jej koncové body sú počiatky pomocných čiar, nasleduje umiestnenie (ako v AutoCADe). Oblúk/kružnica pri KOTALIN zatiaľ nie (hlásenie); Esc ruší príkaz. KOTAPOL/KOTAPRIEM berú kružnicu, oblúk **aj oblúkový segment lomenej čiary** (napr. zaoblený roh obdĺžnika R5); bod mimo oblúka sa pritiahne k bližšiemu koncu. Nulová hodnota → hlásenie. Kóta ide do aktuálnej vrstvy.
- **Kóty – štýl ISO-25:** text nad kótovacou čiarou, zarovnaný s ňou, vždy čitateľný (zvislý zdola nahor). Šípky dnu, ak sa medzi pomocné čiary nezmestia (< 2× 2,5 mm), idú von. Text polomeru/priemeru vnútri alebo mimo podľa umiestnenia. **Obmedzenie:** široký text sa pri lineárnej kóte neposúva mimo pomocných čiar (môže presahovať).
- **Desatinná čiarka v DXF:** R12 nemá nastavenie oddeľovača (DIMDSEP je až od R2000), preto sa text kóty zapisuje explicitne (`1=12,5`, `R5`, `%%c20`). Dôsledok: v AutoCADe sa kóta po natiahnutí neprepočíta (je neasociatívna aj tu).
- **Otvoriť, Nový a Import DXF nahradia výkres jedným krokom Späť** (bez potvrdzovacieho dialógu, nič sa nestratí). Odchýlka od AutoCADu, ktorý otvára nové okno.
- **Autosave:** ukladá sa 1 s po zmene a pri skrytí/zatvorení stránky. Ponuka „Obnoviť neuložený výkres?“ sa zobrazí len pre výkres zmenený po poslednom uložení do súboru (alebo importovaný). Kým sa používateľ nerozhodne, autosave stojí (starý záznam sa neprepíše). Plné úložisko → hlásenie v histórii.
- **Súbory:** projekt `vykres.webcad.json` (meno sa pamätá podľa posledného uloženia/otvorenia). Android: stiahnutie do Stiahnutých súborov a výber súboru; desktop Chrome: dialóg uloženia. Import DXF nemá filter prípon (Android by .dxf mohol zašedniť); súbor, ktorý nie je platné UTF-8, sa číta ako Windows-1250.
- **DXF export:** názvy vrstiev sa upravia pre R12 (bez diakritiky, VEĽKÉ, `[A-Z0-9_$-]`, max. 31 znakov, jedinečné: „Kóty a texty“ → `KOTY_A_TEXTY`). Vypnutá vrstva = záporná farba, zamknutá = príznak 4. Bez handle-ov (R12 ich nevyžaduje).
- **DXF import:** farby a typy čiar jednotlivých entít sa neprenášajú (len farby vrstiev). Zamrznutá vrstva = skrytá. Entity z papierového priestoru, s nulovou dĺžkou alebo nakloneným OCS sa vynechajú a spočítajú. `$INSUNITS` ≠ mm → prepočet na mm (od 2026-12-22, kap. 8e). Bloky (INSERT), texty MTEXT, šrafy → „Preskočené: …“ (TEXT sa importuje od 2026-12-22, kap. 8e). Kóty sa prepočítajú z definičných bodov (explicitný text z iného programu sa ignoruje).
- **Toolbar:** tretí riadok „Kóty a súbory“ (9 tlačidiel). Portrét: plátno ~320 px na výšku (predtým ~370). **Landscape:** bočný panel zaberá celú výšku, toolbar (3 riadky) je len nad plátnom – plátno ~600×290 px na 915×412.
- **Overenie DXF v kontajneri:** round-trip testy, `ezdxf` audit (0 chýb), LibreCAD 2.2 (má len `dxf2pdf`, nie `dxf2png`; PDF → PNG cez pdftoppm) – `scripts/verify-dxf.py`. Pozor: LibreCAD kóty prepočítava sám z definičných bodov (anonymný blok ignoruje); AutoCAD zobrazuje blok.
- **Návrh (neimplementované):** úprava textu kóty, posun textu mimo pomocných čiar, import blokov (INSERT → rozloženie).

## 8d. Ribbon a čitateľné kóty (rozhodnutie používateľa 2026-12-20)

- **Príčina:** telefón používateľa má šírku 384 CSS px (nie 412) → pravý stĺpec 3-riadkového panela bol orezaný (Znovu, Zaobliť, DXF ↑). Kóty mali text 2,5 mm → pri zobrazení celého dielca ~4 px (nečitateľné), šípky ~4 px.
- **Ribbon v štýle AutoCAD:** riadok kariet **Kresliť | Upraviť | Kóty | Súbor | CNC** (CNC od F3) + pevné tlačidlá Späť, Znovu, Vrstvy, Rozsah (zobrazia sa, koľko sa zmestí, zľava; menu ⋯ ich má vždy). Pod ním **jeden riadok** tlačidiel aktívnej karty (každé ≥ 44 px); čo sa nezmestí, je za tlačidlom ⋯ na konci riadku (vyskakovací panel; na šírku má toľko stĺpcov, aby nebol vyšší než okno). Karta sa prepne podľa spusteného príkazu (tlačidlo, alias v príkazovom riadku, Enter-opakovanie, okamžité príkazy ako DXFEXPORT); ručne zvolená karta platí do ďalšieho príkazu.
- **Výpočet z veľkosti okna:** `planRibbon` (`src/ui/ribbonLayout.ts`) z aktuálnej šírky (na výšku) alebo výšky (na šírku), meranej ResizeObserverom; žiadna pevná šírka zariadenia. Príklad karty Upraviť (od KONTROLA 17 nástrojov): 412 px → 8 + ⋯, 384 px → 7 + ⋯, 360 px → 7 + ⋯ (predtým 9 nástrojov: 412 px → 9). Piata karta CNC zabrala miesto pevným tlačidlám: na výšku sa zmestia 3 pri 412 a 384 px (Späť, Znovu, Vrstvy) a 2 pri 360 px; zvyšok je v menu ⋯.
- **Na šírku (telefón, výška ≤ 600 px):** ribbon je zvislá lišta vľavo – stĺpec kariet + pevných tlačidiel a stĺpec nástrojov aktívnej karty; príkazový panel a klávesnica vpravo. Menu ⋯ sa na šírku otvára cez celé okno v dvoch stĺpcoch; ťuknutie mimo menu ho zavrie.
- **Klávesnica:** prepínač ⌨ v stavovom riadku ju skryje, plátno sa zväčší; Esc a Enter ostanú pri príkazovom riadku (44 px).
- **Kóty:** na obrazovke text 13 px, šípka 9 px, odsadenia pomocných čiar 2/4 px, medzera textu 3 px – rovnaké pri každom zoome (`screenDimStyle`). DXF, výber a rozsah ostávajú v mm (ISO-25: 2,5 mm). Desatinná čiarka podľa STN bez zmeny. **Dôsledok:** pri silnom oddialení sa texty kót môžu prekrývať (sú väčšie ako v mm mierke výkresu).
- **Testy (`npm test`):** `e2e/ribbon.spec.ts` – žiadne tlačidlo orezané ani menšie ako 44 px pri 360/384/412 px na výšku aj na šírku, každý príkaz dosiahnuteľný (riadok, ⋯ alebo menu), prepínanie karty príkazom, skrytie klávesnice; ukážkový dielec overuje, že každá kóta má na plátne viditeľný text so správnou hodnotou (≥ 11 px, pixely farby vrstvy) a šípky.

## 8e. Úlohy z backlogu (`docs/BACKLOG.md`)

- **MIERKA / SCALE / SC (2026-12-21):** výber → základný bod → faktor (číslo, alebo bod: faktor = vzdialenosť od základného bodu) alebo voľba **Referencia (R)**: referenčná dĺžka (číslo alebo dva body, Enter = 1) → nová dĺžka (číslo alebo bod od základného bodu); faktor = nová / referenčná. Faktor ≤ 0 → hlásenie „Mierka musí byť kladné číslo väčšie ako 0.“ a výzva ostáva; referenčná/nová dĺžka ≤ 0 → „Zadajte kladnú vzdialenosť.“. Enter pri faktore ukončí príkaz bez zmeny. Objekty si ponechajú identitu a vrstvu, celá zmena je jeden krok Späť. Kóty: zmenia sa definičné body (nameraná hodnota sa prepočíta), veľkosť textu ostáva podľa štýlu. Tlačidlo je na karte **Upraviť** na konci (existujúce tlačidlá sa neposunuli). **Dôsledok:** pri 412 px sa už nezmestí všetkých 10 nástrojov – zobrazí sa 8 a **Zaobliť a Mierka sú za ⋯** (predtým bolo Zaobliť priamo v riadku).
- **POLE / ARRAY / AR (2026-12-22):** výber → typ **Obdĺžnikové (O, aj R; Enter = predvolené)** alebo **Kruhové (K, aj P)**. Tlačidlo je na karte **Upraviť** na konci (na telefóne za ⋯).
  - *Obdĺžnikové:* počet riadkov <1> → počet stĺpcov <1> → rozostup riadkov → rozostup stĺpcov (číslo alebo dva body; záporný = nadol/doľava). Na rozostup sa pýta len pri počte > 1. Rozostup 0 → hlásenie a výzva ostáva; Enter pri rozostupe ukončí príkaz bez zmeny.
  - *Kruhové:* stred → počet prvkov **vrátane pôvodného** → uhol vyplnenia <360> (záporný = v smere hodín; možno aj ukázať bodom, s náhľadom). Pri ±360° sa kruh delí rovnomerne na počet prvkov, pri menšom uhle leží posledný prvok presne na zadanom uhle. Uhol 0 alebo viac ako 360° → hlásenie a výzva ostáva. Kópie sa **otáčajú** okolo stredu (predvolené správanie AutoCAD-u; voľba „neotáčať“ nie je).
  - *Počet 1* (kruhové 1, obdĺžnikové 1 × 1) → hlásenie „Pole má len 1 prvok – výkres sa nezmenil.“, bez kroku Späť. Počet 0, záporný alebo desatinný → hlásenie a výzva ostáva.
  - Celé pole je jeden krok Späť; kópie sú samostatné objekty (neasociatívne) vo vrstve svojej predlohy. Limit **10 000 objektov** v jednom poli (ochrana telefónu pred preklepom v počte).
  - `ToolContext` má novú výzvu `getNumber` (číslo, ktoré nie je dĺžka – ťuknutie do plátna sa pri nej ignoruje).
- **ROZLOZ / EXPLODE / X (2026-12-22):** výber → lomené čiary a obdĺžniky sa nahradia úsečkami a oblúkmi v tej istej vrstve, jeden krok Späť. Ostatné objekty (aj kóty) ostanú bez zmeny a vypíše sa ich počet.
- **SPOJ / JOIN / J (2026-12-22):** výber úsečiek, oblúkov a otvorených lomených čiar → nadväzujúce sa spoja do lomenej čiary (uzavretá slučka → uzavretá lomená čiara); na poradí výberu ani smere objektov nezáleží, naraz môže vzniknúť viac lomených čiar. Identitu, vrstvu a smer určuje prvý vybraný objekt každej reťaze. Celé spojenie je jeden krok Späť. Tlačidlá oboch príkazov sú na karte **Upraviť** na konci (na telefóne za ⋯).
  - Konce sa musia zhodovať (`EPS_POINT` = 0,000001 mm, ako JOIN v AutoCADe), ak voľba Tolerancia nepovie inak. Čo nenadväzuje, ostane a vypíše sa. Kružnice, uzavreté lomené čiary a kóty sa preskočia.
  - Vetvenie (viac ako dva konce v jednom bode) sa neháda: v tom bode sa nespája a vypíše sa hlásenie. Úsečky v jednej priamke ostanú samostatnými segmentmi lomenej čiary (nezlúčia sa do jednej).
  - **Reťazenie** `geometry/chain.ts`: `chainShapes(tvary, tolerancia)` vráti reťaze (poradie, smer, uzavretosť) a body vetvenia, `chainToPolyline` z reťaze spraví lomenú čiaru. Vzdialenosť koncov ≤ tolerancia = spojené, medzera sa uzavrie v jej strede. Tretí koniec v tolerancii = vetvenie. Presne zhodné body sa párujú prvé, preto segmenty kratšie než tolerancia (napr. z náhrady SPLINE) neskončia ako falošné vetvenie. Dve totožné úsečky nie sú slučka. Oblúk nad 270° sa pri prevode rozdelí na dva segmenty (bulge by rástol nad všetky medze).
- **TEXT / DTEXT / DT a UPRAVTEXT / TEXTEDIT / DDEDIT / ED (2026-12-22):** bod vloženia → výška <posledná, na začiatku 2,5 mm> → uhol <posledný, na začiatku 0°> → jeden riadok obsahu. TEXT je na karte **Kresliť**, UPRAVTEXT na karte **Upraviť** (na konci). Čo zadanie neurčovalo, je podľa AutoCADu:
  - *Obsah:* na telefóne sa pri výzve na obsah otvorí systémová klávesnica a po potvrdení zavrie; medzerník píše medzeru (inde funguje ako Enter). Píšaný text vidno priamo vo výkrese. Prázdny obsah nič nevytvorí. Kódy AutoCADu `%%c` (Ø), `%%d` (°), `%%p` (±), `%%%` sa pri zadaní nahradia znakom. **Odchýlka:** po Enter príkaz skončí (AutoCAD pokračuje ďalším riadkom; zadanie hovorí o jednom riadku).
  - *Úprava:* UPRAVTEXT → ťuk na text → obsah je predvyplnený a označený; voľby **Výška** a **Uhol** menia aj tieto hodnoty; Enter potvrdí a pýta sa na ďalší text. Každý upravený text je jeden krok Späť.
  - *Zrkadlenie:* text ostane čitateľný (ako `MIRRTEXT` = 0): prenesie sa poloha rámčeka, písmená sa neobrátia. Mierka mení výšku.
  - *Rozmer rámčeka* (výber, rozsah, okno) sa počíta z tabuľky šírok písma Arial v `geometry/text.ts`, lebo vrstva geometrie nemá prístup k plátnu; plátno text do tejto šírky dorovná. Výška = výška veľkých písmen.
  - Text **nie je** cieľom uchopenia ani hranou ORIEZNI/PREDLZ/ODSAD/ZAOBLI a reťazenie (SPOJ) ho ignoruje. Ak je na tom istom mieste čiara aj text, ťuk vyberie čiaru.
  - *Projekt JSON:* ostáva verzia 1, pribudol len druh entity `text`; staré projekty sa otvoria bez zmeny. Staršia verzia aplikácie projekt s textom neotvorí.
  - *DXF export:* entita TEXT so štýlom `WEBCAD` (písmo `arial.ttf`, lebo `txt.shx` nemá slovenské znaky). Súbor ostáva ASCII: diakritika je `\U+XXXX`, Ø ° ± sú `%%c %%d %%p`. Overené `scripts/check-text.py` (ezdxf).
  - *DXF import:* TEXT vrátane zarovnania (prepočíta sa na ľavý dolný bod podľa šírky v aplikácii, preto sa zarovnané texty môžu mierne posunúť) a zrkadlených textov (importujú sa čitateľné). Písmo, sklon a šírkový faktor sa neprenášajú. MTEXT ostáva vo fáze F1b.
- **DXF import – jednotky (2026-12-22):** dĺžky sa pri čítaní vynásobia podľa `$INSUNITS` (tabuľka `src/io/dxf/units.ts`, všetky kódy 1–24), preto aj limit nulovej dĺžky platí v mm. Uhly a oblúkovosť lomených čiar sa nemenia, kóty ukážu mm. História vypíše jednotku a násobok. Chýbajúce jednotky, kód 0 a neplatná hodnota = mm bez hlásenia; neznámy kód = mm s hlásením.
  - **Riziko:** niektoré programy uložia výkres kreslený v mm s hlavičkou „palce“. Taký výkres sa zväčší 25,4×; pozná sa to podľa hlásenia a opraví ho MIERKA s faktorom 1/25.4 (= 0.0393700787). Hádanie podľa veľkosti dielca sa nerobí.
- **DXF import – hlásenie vynechaných entít (2026-12-22):** každá entita sekcie ENTITIES je importovaná alebo vypísaná s typom a počtom v jednej z troch skupín: preskočené (nepodporovaný typ, naklonená rovina, poškodené údaje), nulový rozmer alebo prázdny text, papierový priestor. Ak niečo chýba, posledný riadok uvedie súčet („Entity v súbore: 7 = importované 1 + vynechané 6.“). VERTEX a SEQEND patria k lomenej čiare a ATTRIB k bloku, samostatne sa počítajú len osirelé. Obsah blokov a ďalších rozvrhnutí (sekcia BLOCKS) sa nepočíta – v súbore nie sú entitami výkresu.
- **SPOJ – voľba Tolerancia (T, 2026-12-22):** pri výbere objektov; najväčšia medzera medzi koncami v mm, ktorá sa ešte spojí (v AutoCADe „fuzz distance“ príkazu PEDIT). Predvolená 0 = konce sa musia dotýkať, teda doterajšie správanie. Medzera sa uzavrie v jej strede. Zadaná hodnota sa pamätá do zatvorenia aplikácie a pri hodnote > 0 ju SPOJ vždy vypíše. Záporná → hlásenie a výzva ostáva. Už vybrané objekty ostanú vybrané. Ak sa objekty vyberú **pred** spustením príkazu, SPOJ prebehne hneď s naposledy zadanou toleranciou (tak ako ostatné príkazy úprav).
- **Rozbor kontúr (2026-12-22):** čisté funkcie v `geometry/contour.ts`, bez tlačidla – používajú ich KONTURA, DIERY a KONTROLA a neskôr CAM. `findContours` nájde uzavreté kontúry (kružnice, uzavreté lomené čiary, uzavreté reťaze), `analyzeContours` určí plochu vrátane oblúkov, smer (+ = proti smeru hodín) a vnorenie: 0 = **obrys**, nepárne = **kapsa** (aj diera), párne = **ostrov**. Dotyk kontúr neprekáža. Pre kontúry, ktoré sa **križujú**, vnorenie nie je definované – ohlási ich KONTROLA.
- **KONTURA / CONTOUR (2026-12-22):** karta **Upraviť**. Ťuk na hranu vyberie celú slučku (kružnicu, uzavretú lomenú čiaru alebo nadväzujúce úsečky, oblúky a lomené čiary); ďalšie ťuky pridávajú ďalšie kontúry. Enter ukončí príkaz a **objekty ostanú vybrané** pre nasledujúci príkaz (SPOJ, POSUN, ZMAZAT…). AutoCAD taký príkaz nemá; najbližšie je výber `SELECTSIMILAR`/`BOUNDARY`, preto:
  - *Hlásenie:* rola (obrys / kapsa / ostrov podľa všetkých kontúr výkresu), plocha a počet objektov; smer len pri lomenej čiare – samostatné úsečky spoločný smer nemajú.
  - *Vetvenie:* príkaz zastane, miesto vyznačí krúžkom a čaká na ťuk na hranu, ktorou sa pokračuje; iné hrany sa vtedy nedajú ťuknúť. Enter slučku vynechá.
  - *Tolerancia (T):* predvolená **0,01 mm** (pre výkresy z iných programov), pamätá sa do zatvorenia aplikácie. Presne zhodné body majú prednosť pred blízkymi. Medzera sa len preklenie, výkres sa nemení – uzavrie ju SPOJ s toleranciou.
  - *Neuzavretá kontúra:* nič sa nevyberie, koniec sa vyznačí a hlásenie uvedie súradnice a vzdialenosť najbližšieho konca.
  - Čiara nakreslená dvakrát sa vyberie raz. Texty, kóty a objekty na zamknutých vrstvách sa neberú. Sledujú sa len koncové body: kríženie čiar alebo dotyk koncom do stredu inej čiary (T) kontúru nespojí.
- **DIERY / HOLES (2026-12-22):** karta **Upraviť**. Vypíše počty podľa priemeru („Diery: 5 (4× Ø12, 1× Ø40)“) a pre každý priemer ukáže tlačidlo; ťuk naň (alebo napísaný priemer) vyberie celú skupinu, **Všetky (V)** všetky. Enter ukončí príkaz a diery ostanú vybrané.
  - Diera = kružnica. Kružnica, ktorá obsahuje iné kontúry a sama v žiadnej neleží, je obrys okrúhleho dielca a neráta sa. Súosé kružnice (zahĺbenie) sú dve diery. Kruhový výstupok vo vnútri kapsy sa od diery z výkresu odlíšiť nedá – vypíše sa tiež.
  - Priemery s rozdielom do 0,001 mm (napr. po prepočte z palcov) sú jedna skupina. Kružnica nakreslená dvakrát sa ráta raz. Diery z dvoch oblúkov sa nerozpoznajú.
- **KONTROLA / CHECK (2026-12-22):** karta **Upraviť**. Prejde všetky čiary na viditeľných a odomknutých vrstvách, vypíše počet kontúr (obrysy, kapsy a diery, ostrovy) a každý problém vyznačí krúžkom na výkrese a vypíše so súradnicami (najviac 10, zvyšok ako počet). Výkres nemení. Hľadá:
  - **medzery** – dva voľné konce ďalej než tolerancia, najviac 1 mm od seba (s veľkosťou medzery); vzdialenejšie konce sú **voľné konce**,
  - **vetvenia** – v jednom bode sa stretávajú viac ako dva konce,
  - **pretnutia a dotyky** – kontúra sama so sebou alebo dve uzavreté kontúry navzájom. Kríženie s neuzavretou čiarou (napr. os) sa nehlási, ohlásia sa jej voľné konce,
  - **čiary na sebe** – duplicity a čiastočné prekrytie.
  - *Tolerancia (T)* je spoločná s príkazom KONTURA (predvolene 0,01 mm); po zmene sa kontrola zopakuje. Medzera 0,005 mm sa teda berie ako spojená, 0,5 mm sa ohlási a ukáže.
  - Kontúra prerušená medzerou alebo vetvením sa na pretnutia kontroluje len po jednotlivých častiach; po oprave treba kontrolu zopakovať.
  - Pomocné čiary a osi, ktoré nemajú prekážať, treba dať na skrytú alebo zamknutú vrstvu.
- **Značky na výkrese (2026-12-22):** krúžky s pevnou veľkosťou na obrazovke, ktorými príkazy ukazujú miesto problému. Ak niektorá nie je vo výreze, zobrazí sa celý výkres. Ostanú aj po skončení príkazu; zmaže ich Esc, zmena výkresu alebo ďalší príkaz (okrem ZOOM). Neukladajú sa ani neexportujú.
- **Karta CNC (F3, 2026-12-23):** všetky zmeny idú cez Späť/Znovu a ukladajú sa do projektu. Nezadaná hodnota ostáva prázdna, nič sa nedopĺňa.
  - **PRIPRAVA / SETUP** – panel: verzia softvéru TNC (výber 34059x-01 až -11 a -16 až -18; číslovanie preskočilo z 11 na 16), nulový bod, polotovar, bezpečná výška Z.
  - **POLOTOVAR / STOCK** – dva rohy vo výkrese, potom Z vrchu a Z spodku od nulového bodu. Na výkrese čiarkovaný fialový obdĺžnik.
  - **NULOVYBOD / DATUM** – bod výkresu, ktorý bude X0 Y0 programu. Na výkrese fialový terčík s pevnou veľkosťou.
  - **NASTROJE / TOOLS** – zoznam nástrojov: T, R, S, F. Neplatná hodnota sa odmietne s dôvodom a pôvodná ostane; desatinná čiarka sa berie ako bodka. Zmazaním použitého nástroja ostane operácia bez nástroja.
  - **VRTANIE / DRILL** – z vybraných kružníc (najrýchlejšie DIERY, potom VRTANIE) a cyklu 240, 200, 201 alebo 207 vytvorí operáciu a otvorí zoznam. Súosé kružnice sú jedna poloha. Poradie dier = poradie výberu.
  - **OPERACIE / OPERATIONS** – zoznam v poradí obrábania; šípky menia poradie. Každá hodnota je prázdna, kým ju používateľ nezadá: nástroj, chladenie, parametre Q. Ponúkajú sa len parametre, ktoré zvolená verzia softvéru pozná. Kladnú alebo nulovú hĺbku panel odmietne.
  - **EXPORTH / NCOUT** (tlačidlo `.H ↓`) – uloží program `názov výkresu.H` (len znaky A–Z, a–z, 0–9, `_`, `-`). Export je zablokovaný a panel naraz vypíše všetky dôvody, ak:
    - chýba verzia softvéru TNC, nulový bod, polotovar, bezpečná výška Z alebo operácia,
    - operácii chýba nástroj, jeho číslo T, otáčky S, posuv F (pri 207 stúpanie Q239), chladenie, hĺbka alebo iný parameter cyklu, prípadne je hodnota mimo rozsahu z manuálu,
    - bezpečná výška nie je nad vrchom polotovaru alebo by nástroj medzi dierami išiel pod ním (Q203 + väčšia z Q200 a Q204),
    - operácia je neplatná.
  - **Neplatná operácia:** diera sa od vytvorenia operácie posunula, zmenila priemer alebo bola zmazaná. V Operáciách je na to upozornenie a tlačidlo „Prevziať diery z výkresu“; krok Späť operáciu znova splatní. Diera pridaná do výkresu neskôr operáciu nezneplatní – do operácie nepatrí.
  - **Upozornenie, ktoré treba potvrdiť:** Q203 + Q200 je pod vrchom polotovaru. Stroj tam ide rýchloposuvom, čo je v poriadku len vtedy, ak je materiál už vybratý.
  - Kým je panel otvorený, klávesnica aplikácie je skrytá (polia používajú systémovú).
  - Nový výkres, otvorenie projektu aj import DXF nahradia aj CNC dáta (krok Späť ich vráti).

---

## 9. 3D (neskôr, NEIMPLEMENTUJE sa) a CAM

### 9.1 3D: extrúzia cez replicad (OpenCascade) – len návrh

- **Rozpoznanie kontúr:** hotové z fázy F2 (`docs/BACKLOG.md`), spoločné s CAM.
- **Prevod:** polyline s bulge → replicad `draw()` s `lineTo` a oblúkmi cez tri body (stred oblúka segmentu sa dá vypočítať z bulge) → `sketchOnPlane('XY')` → `extrude(h)`, otvory cez `cut`.
- **Beh vo Web Workeri** (OpenCascade WASM má desiatky MB; nesmie blokovať UI), **lazy-load** až pri prvom použití 3D, nie v počiatočnom precache PWA (alebo voliteľné „stiahnuť 3D modul pre offline“).
- **Zobrazenie:** samostatný Three.js pohľad (perspektíva/orto, orbit), mesh z replicadu.
- **Export:** STL (`blobSTL`), STEP (`blobSTEP`) z replicadu.
- Riziká: pamäť a čas inicializácie WASM na slabších Androidoch; veľkosť stiahnutia.

### 9.2 CAM 2,5D pre Heidenhain TNC 640 (schválené 2026-12-22, implementácia vo fáze F3)

Úlohy, poradie a akceptačné kritériá sú v `docs/BACKLOG.md`. Rozhodnutia:

- **Výstup:** len dialóg Klartext (`.H`, ASCII, CRLF), nie ISO G-kód. Iný riadiaci systém sa neplánuje, preto sa rozhranie postprocesora nerobí.
- **Vstup:** kontúry a diery z fázy F2.
- **Korekcia polomeru v riadiacom systéme** (`RL`/`RR`): program obsahuje čistý obrys. Dôvod: opotrebenie alebo iný priemer sa opraví v tabuľke nástrojov bez nového exportu.
- **Vonkajší obrys:** `APPR/DEP LCT` + `RL/RR` v podprograme LBL, vrstvy cez `CALL LBL … REP`, prídavok cez `DR`.
- **Kapsy s ostrovmi:** SL cykly 14, 20, 22, 23, 24 (21 len pre nástroj, ktorý nereže stredom). **Diery:** 240, 200, 201, 207. OCM (271–274) nie – vyžaduje option 167.
- **Verzia softvéru TNC** je povinné nastavenie bez predvolenej hodnoty. Kým nie je zadaná, export `.H` je blokovaný. Rozhoduje o parametri Q438 v cykle 24.
- **Nástroje:** vlastný zoznam (T, R, S, F) a import TOOL.T len na čítanie. TOOL.T sa nikdy nezapisuje – prepísanie tabuľky na stroji môže spôsobiť kolíziu.
- **Obmedzenia SL** (manuál cyklov 34059x-18, 10/2023): cyklus 14 max. 12 podprogramov, SL cyklus max. 16 384 prvkov kontúry; v podprograme uzavretá kontúra bez nájazdu, osi Z, posuvu a M funkcií, prvý blok s X aj Y; kapsu alebo ostrov určuje smer + `RL`/`RR`. Cyklus 24: Q14 + polomer dokončovacej frézy < Q3 + polomer hrubovacej. Cyklus 22 s Q19 potrebuje ANGLE v tabuľke nástrojov. Po SL cykle vždy absolútna poloha X aj Y.
- **Program na vŕtanie (hotové 2026-12-23, `src/io/klartext/writer.ts`):** `BLK FORM`, pre každú operáciu `TOOL CALL` (len pri zmene nástroja), odjazd na bezpečnú výšku s M3 alebo M13, `CYCL DEF`, `CALL LBL`, odjazd (s M9). Polohy sú v podprogramoch za `M30`, každá s `M99`; operácie na tých istých dierach zdieľajú jeden LBL. Súradnice sú od nulového bodu, najviac 4 desatinné miesta. Poradie a názvy parametrov podľa manuálu cyklov 34059x-18.
  - Bez zadania používateľa sa píšu len dve hodnoty cyklu 240: `Q343=+0` (navŕtanie na zadanú hĺbku) a `Q344=+0` (priemer, ktorý vtedy neplatí). Q206 je posuv F nástroja. Generátor pri chýbajúcej hodnote skončí chybou, nič nedoplní.
  - Vreteno sa vždy roztáča doprava (M3/M13); ľavý závit určuje záporné stúpanie Q239.
- **Nezávislá kontrola:** `src/io/klartext/simulator.test.ts` spúšťa programy v simulátore z `Programovanie-cnc/tnc640-klartext` (nezmenená kópia v `scripts/tnc640-sim`, len pre testy – CI k druhému repozitáru nemá prístup). Overuje polohy ±0,001 mm, hĺbky, nástroj, nulový počet hlásení a že rýchloposuv neide pod povrch.
- **Čo prevziať z `Programovanie-cnc/tnc640-klartext`:** `src/cycles.js` – poradie, názvy a predvolené hodnoty Q parametrov (typovaná tabuľka len pre generované cykly); `src/engine.js` – simulátor ako nezávislá kontrola v testoch, nie súčasť aplikácie; `parseToolTable` ako predloha importu TOOL.T.
- **Vzorový program:** `tests/golden/Deska_zebra.H` je prepis z PDF, nie originál zo stroja – neberie sa ako záväzný vzor.
