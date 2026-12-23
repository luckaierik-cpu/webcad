# BACKLOG

Úlohy v poradí, v akom sa robia. Pravidlá práce: `CLAUDE.md` (sekcia „Workflow“).

## F0 – Základné príkazy
- [x] **MIERKA (SCALE)** – základný bod + faktor, aj cez referenčnú dĺžku. Hraničné prípady: faktor 0 alebo záporný.
- [x] **POLE (ARRAY)** – obdĺžnikové (riadky, stĺpce, rozostup) a kruhové (počet, uhol, stred). Hraničný prípad: počet 1.
- [x] **ROZLOZ (EXPLODE)** lomenej čiary alebo obdĺžnika na úsečky a oblúky a **SPOJ (JOIN)** naopak. Hraničný prípad: spojenie nenadväzujúcich úsečiek.
- [x] **TEXT (DT)** – bod vloženia, výška v mm, uhol, jeden riadok obsahu (na telefóne systémová klávesnica); neskoršia úprava; všetky úpravy a Späť/Znovu, po zrkadlení čitateľný; staré projekty sa dajú otvoriť; DXF export aj import s diakritikou (overené cez ezdxf); reťazenie kontúr text ignoruje.
- [x] **Mapovanie pera** – overené používateľom na telefóne, funguje; súčasné mapovanie je finálne (2026-12-22, PLAN.md, kap. 8a).

## Roadmapa: príprava dielov pre Heidenhain TNC 640 (2,5D)

Schválené používateľom 2026-12-22. Fázy idú za sebou: F1a → F2 → F3 → F4; F1b a F5 nič neblokujú. Náročnosť: S = 1 commit, M = 2–4, L = 5 a viac.

### F1a – DXF: jednotky a hlásenia · S
- [x] **Prepočet jednotiek** – `$INSUNITS` (palce, cm, m…) prepočítať na mm; výkres bez jednotiek = mm.
- [x] **Hlásenie preskočených entít** – každá entita je buď importovaná, alebo vypísaná s typom a počtom.

Hotovo, keď: výkres v palcoch má po importe správne rozmery v mm a súčet importovaných a vypísaných entít sedí s obsahom súboru.

### F1b – DXF: ďalšie entity · M – ČAKÁ na reálne DXF od používateľa
Neblokuje F2 ani F3.
- [ ] **INSERT** – bloky rozložiť na entity.
- [ ] **SPLINE, ELLIPSE** – náhrada oblúkmi a úsečkami v zadanej tolerancii.
- [ ] **MTEXT** – viacriadkový text (jednoriadkový TEXT sa importuje od úlohy TEXT).
- [ ] **Duplicitné čiary** – nájsť a ohlásiť.

Hotovo, keď: dodané DXF sedia s kontrolou cez ezdxf na ±0,01 mm. Riziko: SPLINE dá stovky krátkych úsečiek → trhaný posuv na stroji.

### F2 – Výber kontúr · L (po SPOJ a F1a)
- [x] **Reťazenie** – čistá funkcia `geometry/chain.ts` s nastaviteľnou toleranciou medzery (spoločná so SPOJ; hotové s úlohou ROZLOZ/SPOJ).
- [x] **SPOJ – voľba „Tolerancia“** – nastaviteľná najväčšia medzera medzi koncami, ktorá sa ešte spojí.
- [x] **Rozbor kontúr** – smer, plocha, vnorenie obrys / kapsa / ostrov.
- [x] **KONTURA (CONTOUR)** – ťuknutie na hranu vyberie celú slučku; pri vetvení sa opýta.
- [x] **Diery** (DIERY / HOLES) – kružnice zoskupené podľa priemeru.
- [x] **Kontrola** (KONTROLA / CHECK) – medzery a samopretnutia s vyznačením miesta na výkrese.

Hotovo, keď: v ukážkovom dielci nájde 1 obrys, 4× Ø12, Ø40 a drážku; medzeru 0,005 mm spojí, 0,5 mm ohlási a ukáže. Riziko: takmer dotýkajúce sa čiary z cudzích DXF.

### F3 – CAM 2,5D pre TNC 640 · L (po F2)
- [x] **Základ** – vrstva `cam` a jej pravidlo v `src/architecture.test.ts`; projekt JSON verzia 2 s migráciou z verzie 1.
- [ ] **Verzia softvéru TNC** – nastavenie **bez predvolenej hodnoty** (hotové aj s blokovaním exportu, karta CNC → Príprava; otvorené ostáva Q438 pri kapsách); kým nie je zadaná, **export `.H` je blokovaný** a hlásenie povie prečo. Podľa verzie sa rozhodne o parametri Q438 v cykle 24. (Verziu overí používateľ na stroji.)
- [ ] **Nástroje** – vlastný zoznam (T, R, S, F) (hotové, karta CNC → Nástroje) a import TOOL.T **len na čítanie; žiadny export TOOL.T**.
- [x] **Operácie** – polotovar, nulový bod, zoznam operácií, karta CNC v ribbone.
- [x] **Generátor Klartextu** – `.H`, ASCII, CRLF.
- [x] **Diery** (VRTANIE / DRILL) – cykly 240, 200, 201, 207 z dier vybraných príkazom DIERY; polohy v spoločnom LBL.
- [ ] **Kapsy s ostrovmi** – SL cykly 14, 20, 22, 23, 24; 21 len pre nástroj, ktorý nereže stredom.
- [ ] **Vonkajší obrys** – `APPR/DEP LCT` + `RL/RR`, vrstvy cez `CALL LBL … REP`, prídavok cez `DR`.
- [x] **Kontroly pred exportom** (EXPORTH / NCOUT; zatiaľ pre vŕtanie, kapsy a obrys pridajú svoje) – chýbajúci nástroj, posuv alebo bezpečná výška export zablokujú; zmena výkresu zneplatní dotknutú operáciu.

Hotovo, keď: **ukážková doska 200 × 100** dá `.H` bez chýb v simulátore z `Programovanie-cnc/tnc640-klartext`, kontúry sedia na ±0,001 mm a **test programu na TNC 640 používateľa prejde**. Až potom skúšobný rez. Riziko: chyba v programe = kolízia.

Overiť v manuáli alebo na stroji:
- [ ] od ktorej verzie softvéru patrí Q438 do cyklu 24 (podľa programu BOGIE_PODEST23 od 34059x-17),
- [ ] zápis polomeru `R5` alebo `R+5` v APPR/DEP,
- [x] správanie pri kladnej hĺbke Q201 – manuál cyklov 34059x-18, s. 122 a 135: riadiaci systém obráti predpolohovanie a ide **rýchloposuvom pod povrch**; aplikácia preto kladnú hĺbku nepovolí,
- [ ] zápis súboru `.H` presne tak, ako ho ukladá stroj (medzery, zarovnanie, jazyk komentárov) – generátor sa drží príkladov v manuáli 34059x-18, originál zo stroja chýba,
- [ ] či stroj prijme program s parametrami podľa zvolenej verzie: 240 má Q342 a Q253 od -16, 200 má Q395 od -04 (manuály -10 a -03 sa nenašli, verzie medzi nimi sú odvodené zo susedných),
- [ ] cyklus 240 s Q343=0 a Q344=+0: podľa manuálu Q344 vtedy neplatí, ale manuál zároveň píše „priemer alebo hĺbka = 0 → cyklus sa nevykoná“,
- [ ] M13 a M9 na stroji používateľa a poloha výmeny nástroja (pred `TOOL CALL` program ide len na bezpečnú výšku Z, bez M91),
- [ ] T-ANGLE a LU v TOOL.T stroja (potrebné pre Q395=1, Q342 > 0 a kontrolu dĺžky), voľba 207 môže byť skrytá parametrom stroja 128903,
- [ ] tolerancia koncového bodu oblúka pri zaokrúhlení a znamienko R v `CR` nad 180°.

**Pozor na vzor:** `tests/golden/Deska_zebra.H` v repozitári `Programovanie-cnc` je **prepis z PDF, nie originál zo stroja** (overené 2026-12-22 v `tests/golden/README.md`; medzery sú doplnené podľa zvyklosti). **Nie je záväzný vzor** zápisu. Formát sa overí na originálnom `.H` zo stroja, keď ho používateľ dodá.

### F4 – CAM, druhá vlna · M–L (po teste F3 na stroji)
- [ ] Rozpoznanie tvarov pre cykly 251, 252, 253.
- [ ] Otvorená kontúra – cykly 25 + 270.
- [ ] Čelo 233, hlboké vŕtanie 205.
- [ ] Viac kusov cez posun nulového bodu.
- [ ] Náhľad dráhy v 2D.

Hotovo, keď: druhý, zložitejší dielec z praxe prejde testom programu na stroji.

### F5 – 3D (neskôr) · L (po F2)
- [ ] Extrúzia a STL – len návrh, nerobiť (PLAN.md, kap. 9.1).
