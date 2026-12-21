# Implementation Plan — Frontend-Only Edition

## Current shape
```
proxy-management/
├─ package.json                 # root scripts: dev / build / test / import:excel
├─ README.md
├─ Teachers list.xlsx           # source workbook
├─ scripts/
│  └─ import-workbook.mjs       # Excel -> bundled JSON (build-time only)
├─ docs/PLAN.md
├─ .github/workflows/
│  └─ deploy-pages.yml          # builds client/dist and deploys to Pages
└─ client/
   ├─ index.html
   ├─ vite.config.js            # base './', no env, no proxy
   ├─ tailwind.config.js
   ├─ postcss.config.js
   └─ src/
      ├─ App.jsx
      ├─ index.css              # no external font/network imports
      ├─ data/                  # imported teachers/routines/timeMap JSON
      ├─ utils/time.js          # interval parsing/overlap
      ├─ services/
      │  ├─ proxyEngine.js      # PURE scheduling algorithm
      │  ├─ validation.js       # hard-constraint validation (single source of truth)
      │  └─ proxyEngine.test.js
      ├─ repositories/
      │  ├─ store.js            # localStorage read/write/reset
      │  └─ index.js            # storage adapter boundary used by all pages
      ├─ components/
      └─ pages/
```

## Design decisions
- **No server, no database, no network at runtime.** All state lives in browser localStorage.
- **Adapter boundary preserved.** Every page imports `repository` from
  `src/repositories/index.js`. A future API/Google Sheets adapter can replace that module
  without changing UI or rule logic.
- **Pure scheduling engine.** `proxyEngine.js` has no storage/UI imports and is unit-tested.
- **Shared validation.** Generated plans, saves, manual overrides and regeneration all call
  the same `validation.js` rules.
- **Actual intervals.** Every routine slot stores `startTime`/`endTime`; period numbers are
  display-only. Overlap is computed on minute intervals.
- **Global pass.** All affected classes for all absent teachers are gathered, sorted by
  constraint, then assigned while workload and occupied intervals update immediately.
- **Fair tie-break.** Same subject → lower daily load → fewer proxies today → name/id.
- **Daily limit.** Default 5 total classes (regular + proxy), matching the required
  4+1 / 4+2 / 5+1 test cases. Editable in `store.js` defaults if needed.

## Offline/GitHub Pages
- `npm run dev` starts Vite locally.
- `npm run build` produces `client/dist/`.
- `.nojekyll` is emitted so asset paths work on Pages.
- No `VITE_API_BASE`, no fetch, no Express, no Google Fonts CDN.

## Build sequence completed
1. Moved engine, validation, time utilities and tests into `client/src`.
2. Added localStorage store + repository adapter.
3. Rewired every page to the repository adapter.
4. Imported the real Excel workbook into bundled JSON.
5. Removed backend/env/deployment references.
6. Verified tests and production build.
