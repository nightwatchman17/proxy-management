# Smart Teacher Proxy Management System

A local-first proxy/substitution manager for JIDSC and NDMSC. No backend, no database, no API keys, and no runtime internet connection required.

**Live:** https://nightwatchman17.github.io/proxy-management/

## Quickstart

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

## Available scripts

- `npm test` — scheduling rule unit tests
- `npm run build` — static output in `client/dist/`
- `npm run preview` — preview the production build
- `npm run import:excel` — regenerate JSON from `Teachers list.xlsx`

## What is stored locally

Everything is saved in your browser's `localStorage` under `smart-proxy-manager:v1`:
- teachers
- routines
- absences
- proxy assignments
- imported time map + settings

The first load seeds from the bundled JSON generated from `Teachers list.xlsx`.
Use the **Reset** button in the header to restore the imported seed and delete local edits.

> Local data belongs to that browser/device. Clearing site data removes it.

## Features

- Teacher management: add, edit, search, activate/deactivate, multiple subjects
- Routine management: add, edit, delete, filter by day/version; actual start/end times
- Daily absence entry: select a date and click teacher cards to toggle absence
- Simultaneous proxy generation: one global pass for all absent teachers
- Review & overrides: Approve, Edit, Regenerate, Save all
- History: filter saved assignments by date
- Dashboard: daily summary and workload leaders

## Proxy rules

**Hard constraints (never violated):**
- Absent/inactive teachers are excluded
- Max 5 total classes per teacher per day (regular + proxy)
- No overlapping actual time intervals. Period labels are display-only.
- **No duplicate proxy assignment for the same class/date** — one proxy per class per date
- No eligible candidate → `UNASSIGNED`

**Soft priorities (in order):**
1. Same-subject qualification
2. Lower total daily workload
3. Fewer proxies already assigned that day
4. Deterministic name/id tie-break (prevents favoritism)

Processing is global: affected classes are sorted by constraint (fewest eligible candidates first, then earliest start), and load/occupied intervals are updated after every assignment.

Generated plans, saved plans, manual overrides and single-row regeneration all use the same `client/src/services/validation.js` rules.

## Excel import

`Teachers list.xlsx` is already imported. To regenerate after editing it:

```bash
npm install
npm run import:excel
```

After re-importing, click **Reset** in the app so the new seed replaces old localStorage data.

## GitHub Pages

The app is static and needs no server configuration.

1. Push to `main`.
2. The workflow `.github/workflows/deploy-pages.yml` runs tests, builds `client/dist/`, and deploys it.
3. Enable GitHub Pages with **GitHub Actions** as the source.

There is no `VITE_API_BASE`, no `.env`, and no backend deployment step.

## Tests

`npm test` covers:

- absent teacher exclusion
- 4+1 / 4+2 / 5+1 daily limit
- real interval overlap vs. same period label
- subject-match priority and lower-workload tie-break
- multiple simultaneous absences
- `UNASSIGNED` fallback
- invalid manual overrides
- **class-level dedupe: one proxy per class/date**