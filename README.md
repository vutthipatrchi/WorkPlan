# WorkPlan

Local day planner with a Vanilla TypeScript + Vite + Tailwind CSS frontend and a Node.js backend.

## Quick start (Windows)

Requires Node.js 22.13+ (or a newer supported release).

1. Run `npm install` once after downloading the source.
2. Run `npm run dev` to develop at http://127.0.0.1:4777.
3. For normal use: `npm run build`, then `npm start` or double-click `Start-BA-Dayplan.cmd`.

Stop the previous server before changing between development and normal use. Both modes use port 4777 so the existing browser data keeps its original origin. Use the same browser profile as before. Export a backup from the app before testing changes with important data.

## Claude summary (optional)

The Dashboard can ask Claude for a short summary of the unfinished projects. Copy `.env.example` to `.env`, put a Claude API key in it, and restart the app. The key stays on the server side and `.env` is ignored by Git. The user sees the exact text before it is sent, and names of the people involved are replaced by default. API use is billed separately from claude.ai plans. Everything else works without a key.

## Portfolio

The menu's Portfolio page drafts one page per chosen project for job interviews: role, before and after, problem, work, obstacles, and lessons. Edits are stored with the project (so they are in backups) without changing the project itself. The name and the choice of projects stay in the browser. Printing uses the browser's own PDF export; nothing is sent anywhere.

## Commands

| Command             | Purpose                                                      |
| ------------------- | ------------------------------------------------------------ |
| `npm run dev`       | Local backend with Vite middleware and automatic page reload |
| `npm run typecheck` | Strict TypeScript checks for all frontend modules            |
| `npm run build`     | Type-check and generate production files in dist/            |
| `npm start`         | Serve the production build at port 4777                      |
| `npm test`          | Build, backend tests, and simulated DOM integration tests    |
| `npm run format`    | Format frontend source and configuration                     |

## Structure

- `frontend/index.html`: page markup.
- `frontend/src/main.ts`: app composition and feature initialization.
- `frontend/src/features/`: planner, projects, dashboard, portfolio, email, and notification modules; views and feature CSS live alongside controllers.
- `frontend/src/components/`: reusable dialog and toast helpers.
- `frontend/src/services/`: typed storage boundary.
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

All frontend features are TypeScript ES modules checked in strict mode. There is no classic-script loader or window.workplanStorage bridge. Shared workspace data lives in one state module; event handlers update it and explicitly render affected views. Existing localStorage keys and backup JSON format are preserved. The backend serves the app to this computer only. Its one API route, `POST /api/summary`, passes text to Claude when the user asks for a summary; nothing else leaves the browser. Persisted data is validated before startup; invalid data is left untouched instead of being replaced with sample tasks.

Development unregisters this app's offline worker and clears only its caches, leaving localStorage unchanged. Production generates a versioned offline shell including all build assets. After a production update, close all WorkPlan tabs and reopen so a waiting worker can activate.

Tests use a simulated DOM and never contact Claude; real browser layout still needs manual verification. See [Thai usage guide](docs/README-TH.md) for the existing features and data handling.
