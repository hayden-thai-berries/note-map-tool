# Plan: Cross-platform app (macOS, Windows, Web, iPadOS)

Status: phase 1 (tickets 01 to 09) built on `feat/cross-platform-phase-1`; phase 2 (tickets 10 to 12) not started. Work is tracked as tickets 01 to 12 in `.scratch/cross-platform/issues/` (spec: `.scratch/cross-platform/spec.md`): phase 1 is macOS + Web (01 to 09), phase 2 is touch, Windows and iPad (10 to 12). The tickets supersede the step numbering below. Decisions are in [ADR 0004](adr/0004-tauri-shell-replaces-local-server.md) and the update to [ADR 0003](adr/0003-ai-calls-only-from-the-server.md). Terms follow `GLOSSARY.md` (Map folder, Data file, Snapshot, Base hash).

> **Storage superseded (2026-12-07):** maps now live in one SQLite file in a Data folder on every platform; see [ADR 0006](adr/0006-local-sqlite-in-a-data-folder.md) and `docs/PLAN-local-sqlite.md`. The Map folder and browser storage below are history.

## Goal

One React codebase that runs as:

1. A Tauri v2 app on macOS, Windows and iPadOS, saving to a Map folder on the device.
2. A static web build, saving to browser storage, with Open / Download for Data files.

Offline everywhere, one person, no local server. A database (Supabase, Postgres, Cloudflare) can be added later as one more storage adapter.

## Rules that apply to every step

- **The app keeps working after every step.** `server.py` stays until step 6.
- **All storage goes through the seam**: `listMaps`, `load` → `{data, baseHash}`, `save(map, data, baseHash)` (refused on a changed hash), `listSnapshots`, `restore`. No view calls `fetch` or `invoke` for storage directly.
- **The AI key never reaches the page.** Only Rust (native) holds it; the web has no AI.
- **Snapshots stay in `.history/<map>.json/`**, newest 20.
- `npm run verify` and `npm run e2e` pass before every commit. Conventional Commits. One feature branch per step, pushed to origin; never merged into `main` without asking.

## Facts the plan rests on

- Storage calls today: `app/src/lib/store.js` (`fetch` to `/maps`, `/data`, `/api/maps`, `/api/data`, `PUT` with Base hash).
- AI calls today: `app/src/lib/ai.js` → `server.py` → `ai.py` (provider, key from `data/.ai.json`) and `ai_flow.py` (prompt from map context, answer checks: `build_user_message`, `parse_answer`, `current_flow`).
- Tests: `scripts/test-*.mjs` (node), `scripts/test_*.py` (server and AI), `scripts/e2e-*.mjs` (against `server.py` on port 8000).

## Build order

```mermaid
flowchart LR
  S1[1 Storage seam<br/>+ browser adapter] --> S3[3 Tauri macOS]
  S2[2 AI logic to JS] --> S3
  S3 --> S4[4 Windows]
  S3 --> S5[5 iPad + touch]
  S4 --> S6[6 Remove server.py<br/>and legacy]
  S5 --> S6
```

Steps 1 and 2 are independent and can be done in either order.

## How each step is run with AI

One Claude Code session per step, so earlier context is not paid for again.

```mermaid
flowchart TD
  A[New session<br/>/model for the step] --> B[Paste the step's start prompt]
  B --> C[Claude reads this plan,<br/>the ADRs and the files listed]
  C --> D[Plan in a few lines,<br/>you approve]
  D --> E[Build: small commits<br/>on the step's branch]
  E --> F{verify + e2e pass?}
  F -- yes --> G[Push branch,<br/>you test locally]
  F -- no, same error twice --> H["Switch to Opus<br/>fix, then switch back"]
  H --> E
  F -- no --> E
  G --> I{Works for you?}
  I -- yes --> J[Mark step done here,<br/>next session]
  I -- no --> E
```

| Step | Model | Branch | Estimate |
|---|---|---|---|
| 1 Storage seam + browser adapter | Sonnet 5.5 | `feat/storage-seam` | $4–8 |
| 2 AI logic to JS | Sonnet 5.5 | `feat/ai-logic-js` | $2–5 |
| 3 Tauri macOS | Sonnet 5.5, Opus when stuck | `feat/tauri-macos` | $8–15 |
| 4 Windows | Sonnet 5.5 | `feat/tauri-windows` | $3–8 |
| 5 iPad + touch | Sonnet 5.5, Opus when stuck | `feat/tauri-ipad` | $8–18 |
| 6 Clean-up | Haiku 5.5 | `chore/remove-server` | under $1 |

Searching code, running tests and reading logs inside any step can go to a Haiku subagent.

## Step 1: Storage seam and browser storage adapter

**Start prompt:** "Do step 1 of `docs/PLAN-cross-platform.md`."

- Define the seam in `app/src/lib/storage/` with one interface and two adapters: `http` (today's `server.py` calls, moved out of `store.js`) and `browser` (IndexedDB: Data files, Snapshots, the same 20 limit, the same Base hash refusal).
- Pick the adapter at startup: `http` when `server.py` answers, otherwise `browser`.
- Web only: **Open** a `.json` Data file into browser storage, and **Download** one.
- Tests: one shared contract test run against both adapters (load/save, refusal on a changed hash, Snapshot pruning, restore). e2e suites run against `vite preview` with `browser`, as well as against `server.py`.

**Done when** the web build works with no server, and the old setup works unchanged.

## Step 2: AI logic to JavaScript

**Start prompt:** "Do step 2 of `docs/PLAN-cross-platform.md`."

- Port `ai_flow.py` (`map_context`, `build_user_message`, `parse_answer`, `current_flow`, the limits) to `app/src/lib/ai-flow-core.js`.
- `server.py` keeps only the provider call; it takes the built request from the page and returns the raw answer, and the page checks it.
- Port `scripts/test_ai_flow.py` cases to node tests, with the same fake provider.

**Done when** Generate and Ask AI behave exactly as before, and the Python flow tests are replaced by node tests.

## Step 3: Tauri on macOS

**Start prompt:** "Do step 3 of `docs/PLAN-cross-platform.md`."

- Add `src-tauri/` (Tauri v2). Rust commands mirror the seam: `list_maps`, `load_map`, `save_map` (Base hash check, Snapshot first, atomic write), `list_snapshots`, `restore_snapshot`. A `tauri` adapter calls them.
- Map folder chosen on first launch (folder picker, remembered). Your existing `data/` can be chosen as is.
- AI: key in the macOS keychain; command `ai_send(request)` adds the key and posts only to the allow-listed provider URL. `ai_status` returns on/off and provider name only. One-time import from `data/.ai.json`, then delete it.
- Rust tests: hash refusal, Snapshot pruning, path escape refused (names outside the Map folder), provider allow-list, key never in a response or error.

**Done when** the `.app` opens, edits and saves your real maps with no `server.py` running, and AI works.

## Step 4: Windows

**Start prompt:** "Do step 4 of `docs/PLAN-cross-platform.md`."

- Build on Windows (a Windows machine, or a GitHub Actions `windows-latest` job producing an `.msi`). Key in Windows Credential Manager through the same keychain crate.
- Check paths (`\`), long file names and WebView2 differences with the e2e suites.

**Done when** the installer runs on Windows and the step 3 checks pass there.

## Step 5: iPad and touch

**Start prompt:** "Do step 5 of `docs/PLAN-cross-platform.md`."

- `tauri ios init`; Map folder is the app's Documents folder (visible in Files, "On My iPad › Sheets Map"). Signing with your Apple Developer account; install by TestFlight or ad hoc.
- Touch pass over every view: tap targets at least 44 px, no hover-only controls, React Flow pan/zoom/drag and arrow drawing by touch, modals and keyboard shortcuts with a hardware keyboard.

**Done when** you can do a full edit session on the iPad (map, tickets, a flow with arrows) and save it.

## Step 6: Clean-up

**Start prompt:** "Do step 6 of `docs/PLAN-cross-platform.md`."

- Delete `server.py`, `ai.py`, `ai_flow.py`, `start.command`, the legacy page (`index.html`, `js/`, `css/`) and the Python tests. Remove the `http` adapter. Keep the legacy import and Export.
- Update `README.md` (how to run each platform) and `package.json` scripts.

**Done when** no Python is left, `verify` and `e2e` pass, and the README matches.

## Later (not in this plan)

- Deploy the web build to a static host (Vercel, Cloudflare Pages or self-hosted).
- A database adapter (Supabase, Postgres, Cloudflare) and login; AI behind a server function for the web.
