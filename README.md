# WorkPlan

Local day planner with a Vanilla TypeScript + Vite frontend and a Node.js backend.

## Quick start (Windows)

Requires Node.js 22.12+ (or a newer supported release).

1. Run `npm install` once after downloading the source.
2. Run `npm run dev` to develop at http://127.0.0.1:4777.
3. For normal use: `npm run build`, then `npm start` or double-click `Start-BA-Dayplan.cmd`.

Stop the previous server before changing between development and normal use. Both modes use port 4777 so the existing browser data and OAuth callback keep their original origin. Use the same browser profile as before. Export a backup from the app before testing changes with important data.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local backend with Vite middleware and automatic page reload |
| `npm run typecheck` | Strict TypeScript checks for migrated modules |
| `npm run build` | Type-check and generate production files in dist/ |
| `npm start` | Serve the production build at port 4777 |
| `npm test` | Build, backend tests, and simulated DOM integration tests |
| `npm run format` | Format frontend source and configuration |

## Structure

- `frontend/index.html`: existing page markup.
- `frontend/src/main.ts`: typed app entry; loads existing features in order.
- `frontend/src/services/storage.ts`: compatible localStorage adapter.
- `frontend/src/pwa.ts`: install controls and service-worker lifecycle.
- `frontend/src/legacy/*.js`: existing planner, projects, email drafts, and assistant features.
- `frontend/public/`: icons and manifest copied into builds.
- `backend/`: local HTTP server, OAuth, and AI prompt handling.
- `tests/`: backend and frontend integration tests.
- `scripts/windows/`: Windows shortcut helper.
- `frontend/src/styles/`: stylesheets (dark.css is retained as an unused legacy theme).
- `frontend/pwa/`: service-worker template used during build.
- `docs/`: usage and project structure documentation.
- `dist/`: generated frontend; do not edit or commit.

See [project structure](docs/STRUCTURE.md) for where to make changes.

## Migration scope

This is the first incremental TypeScript migration, not a full rewrite. The four existing feature scripts still share classic-script globals and are not type-checked yet. Vite emits them as hashed assets; the typed entry loads them sequentially. The storage adapter deliberately treats legacy record arrays as unknown until domain validation is migrated. Existing import validators remain in the feature scripts.

Next migrate one feature at a time to ES modules with explicit Task/Project types, replacing the temporary window.workplanStorage bridge. Avoid importing the existing scripts directly as modules until their shared globals are removed.

Development unregisters this app's offline worker and clears only its caches, leaving localStorage unchanged. Production generates a versioned offline shell including all build assets. After a production update, close all WorkPlan tabs and reopen so a waiting worker can activate.

Tests use simulated DOM and fake AI responses; real browser layout and real account sign-in still need manual verification. See [Thai usage guide](docs/README-TH.md) for the existing features and data handling.
