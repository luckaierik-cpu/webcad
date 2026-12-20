# WebCAD

Webová 2D CAD aplikácia v štýle AutoCAD-u pre mobil (Android, S Pen, dotyk) aj PC. UI je po slovensky.

- Návrh a rozhodnutia: [PLAN.md](PLAN.md)
- Pravidlá projektu: [CLAUDE.md](CLAUDE.md)
- Diagnostika pera: `/pen-test/`

## Vývoj

```bash
npm install
npm run dev        # vývojový server
npm test           # unit testy (Vitest)
npm run test:e2e   # E2E testy (Playwright, desktop + mobil)
npm run build      # typecheck + produkčný build
```

Nasadenie: push do `main` → GitHub Actions → GitHub Pages.
