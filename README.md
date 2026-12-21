# WorkPlan

Local day planner with a Vanilla TypeScript + Vite + Tailwind CSS frontend and a Node.js backend.

## Quick start (Windows)

Requires Node.js 22.13+ (or a newer supported release).

1. Run `npm install` once after downloading the source.
2. Run `npm run dev` to develop at http://127.0.0.1:4777.
3. For normal use: `npm run build`, then `npm start` or double-click `Start-BA-Dayplan.cmd`.

Stop the previous server before changing between development and normal use. Both modes use port 4777 so the existing browser data and OAuth callback keep their original origin. Use the same browser profile as before. Export a backup from the app before testing changes with important data.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local backend with Vite middleware and automatic page reload |
| `npm run typecheck` | Strict TypeScript checks for all frontend modules |
| `npm run build` | Type-check and generate production files in dist/ |
| `npm start` | Serve the production build at port 4777 |
| `npm test` | Build, backend tests, and simulated DOM integration tests |
| `npm run format` | Format frontend source and configuration |

## Structure

- `frontend/index.html`: page markup.
- `frontend/src/main.ts`: app composition and feature initialization.
- `frontend/src/features/`: planner, projects, assistant, and email modules; views and feature CSS live alongside controllers.
- `frontend/src/components/`: reusable dialog and toast helpers.
- `frontend/src/services/`: typed API and storage boundaries.
- `frontend/src/state/workspace.ts`: shared workspace data and UI state.
- `frontend/src/types/` and `utils/`: domain models, constants, dates, DOM helpers, and validation.
- `frontend/src/styles/`: global styling and Tailwind entry.
- `frontend/public/` and `frontend/pwa/`: public assets and offline worker template.
- `backend/`, `tests/`, `scripts/windows/`, `docs/`: server, tests, Windows helpers, and guides.
- `dist/`: generated frontend; do not edit or commit.

See [project structure](docs/STRUCTURE.md) for the full tree and where to make changes.

## Styling

`frontend/src/styles/app.css` is the stylesheet entry. `base.css` holds the colour tokens, controls and dialogs; `shell.css` holds the top bar and page frames; each feature keeps its own CSS. All of it sits in the `app` cascade layer, below Tailwind utilities, and Preflight stays off. Two rules keep the interface consistent: blue marks what can be pressed, red marks what is blocked or late. See [structure guide](docs/STRUCTURE.md) for examples.

## Module architecture

All frontend features are TypeScript ES modules checked in strict mode. There is no classic-script loader or window.workplanStorage bridge. Shared workspace data lives in one state module; event handlers update it and explicitly render affected views. Existing localStorage keys, backup JSON format, and API routes are preserved. Persisted data is validated before startup; invalid data is left untouched instead of being replaced with sample tasks.

Development unregisters this app's offline worker and clears only its caches, leaving localStorage unchanged. Production generates a versioned offline shell including all build assets. After a production update, close all WorkPlan tabs and reopen so a waiting worker can activate.

Tests use simulated DOM and fake AI responses; real browser layout and real account sign-in still need manual verification. See [Thai usage guide](docs/README-TH.md) for the existing features and data handling.

## LINE inbox

Receive LINE group text, summarize daily at 17:00 Asia/Bangkok, and review drafts before adding tasks. See [Thai setup guide](docs/LINE-SETUP-TH.md) for Channel secret, HTTPS webhook, group opt-in, storage, and migration. LINE inbox data uses local SQLite; existing planner data remains in browser storage.
