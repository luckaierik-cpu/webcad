# CLAUDE.md – WebCAD project rules

Web 2D CAD application in AutoCAD style for mobile (Android, touch) and PC. Detailed design: `PLAN.md`.

## Language
- **This file (CLAUDE.md) is written in English** – it is for the assistant.
- **Replies to the user: always in Slovak**, unless the user asks for another language.
- **UI exclusively in Slovak** (with diacritics). All UI texts live in `src/i18n/sk.ts` – no UI strings hard-coded in components or tools. Slovak command names and terms (e.g. MIERKA, POSUN, „ukážkový dielec“) stay Slovak.
- **Code, identifiers, comments, commit messages: English.**
- Documents for the user (PLAN.md, docs/BACKLOG.md, guides): Slovak.

## Commands
- `npm run dev` – development server
- `npm run build` – typecheck (`tsc --noEmit`) + production build; must pass with no TS errors or warnings
- `npm test` – Vitest (unit) + E2E ribbon layout at 360/384/412 px in portrait and landscape (`e2e/ribbon.spec.ts`, project `layout`) + E2E test „ukážkový dielec“ (sample part; `e2e/sample-part.spec.ts`, Playwright project `sample`, DXF checked by `scripts/check-sample-part.py` via Python ezdxf); run after every change. Unit only: `npm run test:unit`. Update the sample in the menu and the screenshots in `docs/test-screens/`: `UPDATE_SAMPLE=1 npm test`
- `npm run test:e2e` – Playwright (desktop + mobile emulation); run before every task commit
- Run Playwright with `--trace off` (trace only when debugging a failed test)

## Architecture (do not change without approval)
- Layers and dependency direction: `util` (no dependencies) → `geometry` → `model` → `cam`/`commands` → `tools`/`snap`/`io` → `render`/`input`/`ui`/`app`. `cam` and `commands` do not import each other; `snap` does not import `cam`.
- `src/cam` (since phase F3 of `docs/BACKLOG.md`) holds pure CAM logic without DOM/React; CAM data types live in `src/model/cam.ts`, the Klartext writer and TOOL.T reader in `src/io/klartext`. Extend `src/architecture.test.ts` when the layer is created.
- `src/io` (file formats JSON/DXF, autosave) is a pure layer: strings in/out; storage (localStorage) and files are provided by `app`/`ui`.
- `src/geometry` and `src/model` **must not** import DOM, Canvas, React or anything from higher layers. Enforced by `src/architecture.test.ts`.
- Geometry = **pure functions** (no side effects, no mutation of inputs). Every new public function in `geometry/` has a unit test including edge cases (parallel, touching, zero length, angle across 0/2π).
- Entities are **immutable**. The document changes **only** through a `DocCommand` executed via `UndoStack` – never directly from UI/tool.
- Interactive commands (CIARA, POSUN…) are async functions in `src/tools` using `ToolContext` (`getPoint`, `getDistance`; since M2 `getSelection`). Options are returned as a `{ type: "option" }` result.
- The renderer only reads the model; it never changes it.
- React only for panels. Cursor movement, gestures and canvas drawing stay outside React state.
- **Input only through `src/input/`.** Only `src/input/dom.ts` listens to pointer/wheel/keyboard events; mapping of gestures to actions lives solely in the table `src/input/mapping.ts`. The rest of the app consumes only `InputAction`. Enforced by `src/architecture.test.ts`.

## Geometry conventions
- Units **mm**, `number` (double). Y axis up; flipping only in the camera.
- Angles internally **radians**, in UI and DXF **degrees**, positive counter-clockwise from +X.
- `Arc` is always CCW (`start` → `end`). Arc segments of polylines via `bulge = tan(θ/4)`.
- Tolerances only from `src/geometry/tolerance.ts` – no magic `1e-6` in code.
- Command-line input: decimal **point**, comma separates coordinates.

## CAM rules (Heidenhain TNC 640, since phase F3)
- Output is Klartext `.H` only (ASCII, CRLF); no ISO G-code. Radius compensation is done by the control (`RL`/`RR`).
- The TNC software version is a required setting **without a default**; `.H` export stays blocked until it is set.
- TOOL.T is **read-only**: import only, never write or export it.
- `Deska_zebra.H` in the `Programovanie-cnc` repo is a transcript from a PDF, not a machine original – not a binding format reference.

## Quality
- TypeScript `strict`, no `any` (exception only with a comment explaining why), no `// @ts-ignore`.
- No new dependencies without justification in PLAN.md.
- UI layout is computed from the current window size (`src/ui/ribbonLayout.ts`), not from a fixed device width.
- Dimensions are drawn on screen in screen px (`SCREEN_DIM_PX`), in DXF in mm (`DIM_STYLE`).
- Touch targets ≥ 44 px; snap aperture in screen px (mouse 10, pen 12, touch 24 – `APERTURE_PX` in `src/input/mapping.ts`).
- Layer colors only from the ACI palette (DXF R12 compatibility).
- DXF export must stay ASCII R12 (AC1009): POLYLINE/VERTEX/SEQEND (not LWPOLYLINE), DIMENSION with an anonymous block.

## Workflow
- Work **one task at a time**, in the order of `docs/BACKLOG.md` (skip tasks marked ČAKÁ).
- **Do not invent requirements.** What is not in PLAN.md or the backlog is not added; ask when unclear. Ideas may only be proposed.
- **Test first, then the fix/implementation.** The test also covers edge cases.
- Every new command has a **Slovak and an English alias**, a button on the **correct ribbon tab**, and works with **Späť/Znovu** (undo/redo).
- **Do not change existing commands.**
- Test the layout at widths **360, 384 and 412 px**.
- **One task = one commit**, made only when build + unit + e2e tests are green, so the app works after every commit.
- Commits: small, English messages in the form `area: what changed` (e.g. `geometry: add arc-arc intersection`).
- After every finished task: push the working branch, **merge into `main` and push `main`**; never leave finished work only on a `claude/…` working branch.
- Then report to the user (in Slovak) and state in **one sentence** what to check on the phone.
- Report errors and deviations from the plan openly (what, why, what the impact is).
