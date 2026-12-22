# Proxy Manager

A local-first teacher substitution planner for JIDSC and NDMSC. Runs entirely in the browser with no backend or external services.

**Live:** https://nightwatchman17.github.io/proxy-management/

## Development

```bash
npm install
npm run dev
```

## Scripts

- `npm test` — run scheduling rule tests
- `npm run build` — create production build
- `npm run import:excel` — regenerate seed data from `Teachers list.xlsx`

## Notes

- Data is stored in browser `localStorage` (`smart-proxy-manager:v1`).
- Use **Reset** in the app to restore the bundled seed data.
- Deploys to GitHub Pages from `main` via GitHub Actions.
