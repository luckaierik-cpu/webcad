# CLAUDE.md – pravidlá projektu WebCAD

Webová 2D CAD aplikácia v štýle AutoCAD-u pre mobil (Android, dotyk) aj PC. Detailný návrh: `PLAN.md`.

## Jazyk
- **UI výhradne po slovensky** (s diakritikou). Všetky texty UI sú v `src/i18n/sk.ts` – žiadne reťazce UI natvrdo v komponentoch či nástrojoch.
- **Kód, identifikátory, komentáre, commit správy: anglicky.**
- Dokumenty pre používateľa (PLAN.md, návody, odpovede): slovensky.

## Príkazy
- `npm run dev` – vývojový server
- `npm run build` – typecheck (`tsc --noEmit`) + produkčný build; musí prejsť bez chýb aj varovaní TS
- `npm test` – Vitest (unit) + E2E rozloženie ribbonu pri 360/384/412 px na výšku aj na šírku (`e2e/ribbon.spec.ts`, projekt `layout`) + E2E test „ukážkový dielec“ (`e2e/sample-part.spec.ts`, Playwright projekt `sample`, DXF overuje `scripts/check-sample-part.py` cez Python ezdxf); spúšťať po každej zmene. Len unit: `npm run test:unit`. Aktualizácia ukážky v menu a snímok v `docs/test-screens/`: `UPDATE_SAMPLE=1 npm test`
- `npm run test:e2e` – Playwright (desktop + mobilná emulácia); spúšťať pred každým commitom milníka
- Playwright spúšťať s `--trace off` (trace len pri ladení zlyhaného testu)

## Architektúra (nemeniť bez súhlasu)
- Vrstvy a smer závislostí: `util` (bez závislostí) → `geometry` → `model` → `commands` → `tools`/`snap`/`io` → `render`/`input`/`ui`/`app`.
- `src/io` (súborové formáty JSON/DXF, autosave) je čistá vrstva: reťazce dnu/von, úložisko (localStorage) a súbory dodáva `app`/`ui`.
- `src/geometry` a `src/model` **nesmú** importovať DOM, Canvas, React ani nič z vyšších vrstiev. Vynucuje `src/architecture.test.ts`.
- Geometria = **čisté funkcie** (bez vedľajších efektov, bez mutácie vstupov). Každá nová verejná funkcia v `geometry/` má unit test vrátane hraničných prípadov (rovnobežnosť, dotyk, nulová dĺžka, uhol cez 0/2π).
- Entity sú **immutable**. Dokument sa mení **iba** cez `DocCommand` vykonaný cez `UndoStack` – nikdy priamo z UI/nástroja.
- Interaktívne príkazy (CIARA, POSUN…) sú async funkcie v `src/tools` používajúce `ToolContext` (`getPoint`, `getDistance`; od M2 `getSelection`). Voľby sa vracajú ako výsledok `{ type: "option" }`.
- Renderer len číta model; nikdy ho nemení.
- React iba pre panely. Pohyb kurzora, gestá a kreslenie canvasu idú mimo React stavu.
- **Vstup iba cez `src/input/`.** Len `src/input/dom.ts` počúva pointer/wheel/keyboard udalosti; mapovanie gest na akcie je výhradne v tabuľke `src/input/mapping.ts`. Zvyšok aplikácie konzumuje len `InputAction`. Vynucuje `src/architecture.test.ts`.

## Konvencie geometrie
- Jednotky **mm**, `number` (double). Os Y hore; preklápanie len v kamere.
- Uhly interne **radiány**, v UI a DXF **stupne**, kladné proti smeru hodín od +X.
- `Arc` je vždy CCW (`start` → `end`). Oblúkové segmenty polyline cez `bulge = tan(θ/4)`.
- Tolerancie iba z `src/geometry/tolerance.ts` – žiadne magické `1e-6` v kóde.
- Vstup v príkazovom riadku: desatinná **bodka**, čiarka oddeľuje súradnice.

## Kvalita
- TypeScript `strict`, žiadne `any` (výnimka len s komentárom prečo), žiadne `// @ts-ignore`.
- Žiadne nové závislosti bez zdôvodnenia v PLAN.md.
- Rozloženie UI sa počíta z aktuálnej veľkosti okna (`src/ui/ribbonLayout.ts`), nie z pevnej šírky zariadenia.
- Kóty sa na obrazovke kreslia v obrazovkových px (`SCREEN_DIM_PX`), v DXF v mm (`DIM_STYLE`).
- Dotykové ciele ≥ 44 px; clona snapu v obrazovkových px (myš 10, pero 12, dotyk 24 – `APERTURE_PX` v `src/input/mapping.ts`).
- Farby vrstiev len z palety ACI (kompatibilita s DXF R12).
- DXF export musí zostať ASCII R12 (AC1009): POLYLINE/VERTEX/SEQEND (nie LWPOLYLINE), DIMENSION s anonymným blokom.

## Postup práce
- Pracuje sa **po jednej úlohe** (`docs/BACKLOG.md`). Po každej úlohe: build + unit + e2e testy zelené → **commit a push** → správa používateľovi s návodom na test na mobile.
- **Nevymýšľať požiadavky.** Čo nie je v PLAN.md, sa nepridáva; pri nejasnosti sa opýtať. Prípadné nápady len navrhnúť.
- Chyby a odchýlky od plánu hlásiť otvorene (čo, prečo, aký je dopad).
- Commity: malé, anglické správy v tvare `area: what changed` (napr. `geometry: add arc-arc intersection`).

## Pravidlá práce
- **Najprv test, potom oprava/implementácia.** Test pokrýva aj hraničné prípady.
- **Jedna úloha = jeden commit a push.**
- Po každej dokončenej úlohe zlúč prácu do `main` a pushni `main`; nikdy nenechávaj hotovú prácu len na pracovnej vetve `claude/…`.
- Po každom commite musí aplikácia fungovať (build + testy zelené).
- Každý nový príkaz má **slovenský aj anglický alias**, tlačidlo na **správnej karte** lišty (ribbonu) a funguje so **Späť/Znovu**.
- **Existujúce príkazy nemeniť.**
- Layout testovať pri šírkach **360, 384 a 412 px**.
- Po úlohe napísať **jednou vetou**, čo overiť na telefóne.
- Zoznam úloh: `docs/BACKLOG.md`.
