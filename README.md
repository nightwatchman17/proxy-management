# Smart Teacher Proxy Management System

Local-first proxy/substitution manager for JIDSC and NDMSC. No backend, database, API keys or internet connection required.

**Live app:** https://nightwatchman17.github.io/proxy-management/

## Run

```bash
npm install
npm run dev
```

Other scripts: `npm test` · `npm run build` · `npm run preview` · `npm run import:excel`

## Storage

All data is saved in the browser's `localStorage` (`smart-proxy-manager:v1`) and seeded from `Teachers list.xlsx`. Use **Reset** in the header to restore the seed. Clearing site data removes local changes.

## Proxy rules

Hard constraints:
- Absent or inactive teachers are never assigned.
- Max **5** classes per teacher per day (regular + proxy).
- No overlapping actual time intervals (period labels are display-only).
- **One proxy per class per date** — a class is covered once, then skipped.
- No eligible candidate → `UNASSIGNED`.

Soft priorities: same subject → lower workload → fewer proxies that day → deterministic name/id tie-break.

## Deploy

Push to `main`. The GitHub Actions workflow runs tests, builds `client/dist/` and deploys to GitHub Pages.
