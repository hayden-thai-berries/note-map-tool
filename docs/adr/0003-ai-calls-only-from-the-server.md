---
status: accepted
---

# AI calls are made by the server, with a key that never reaches the page

The page never talks to an AI provider. `server.py` reads the provider and key from `data/.ai.json`, makes the call, and gives the page only the validated result. The page learns only whether AI is on and the provider's name. The provider is chosen in that file: Claude or DeepSeek, and only that one is ever called.

## Considered Options

- **Call the provider from the page with a key typed into the app**: the key would live in browser storage and in every page script, and a copy of the page could send it anywhere. Rejected.
- **Environment variable instead of a file**: keeps the key out of `data/`, but is awkward for a double-click launcher and cannot name a provider or model. Rejected for now; the file is gitignored and dot-files in `data/` are never served.

## Consequences

- Text you write leaves the computer for a third party. The panel says so, naming the provider, before anything is sent. DeepSeek's servers are outside this machine and organisation, so the same care applies to what you put in a brief.
- Only brief, draft, descriptions, the current flow and sheet and app names are sent. Emails, tickets, time logs and other maps never are.
- Tests use a fake provider, so they need no key and no network.

## Update: native apps (see ADR 0004)

`server.py` is replaced by Tauri's Rust core. The key now lives in the OS keychain (macOS, Windows, iPadOS) instead of `data/.ai.json`, which is imported once and then deleted. Rust adds the key and sends the request to the configured provider only; the page still never sees the key. Building the prompt and checking the answer moved to JavaScript. The web build has no AI until a server-side function (for example on a future database host) holds the key.

## Update: cloud key behind a Supabase Edge Function (see ADR 0005)

Every platform, the Mac included, calls AI through one Supabase Edge Function, `ai`. The keychain is no longer used for AI and its code is removed; signed out means AI is off everywhere. Keys are set and changed in AI settings: the page sends a key once to the `ai-settings` function, which stores it encrypted in Supabase Vault, one key per provider (Claude or DeepSeek), write-only, shown only by its last 4 characters. The active provider and model live in the `ai_settings` table. `ai` accepts only the owner's two-factor session, allows only listed models with a token cap, adds the key and returns only the answer. It never reads the map tables; it forwards only what the page sends (brief, draft, descriptions, the current flow, Card names). One `ai-providers.json` holds base URLs, header style and allowed models. Keep the provider balance small (DeepSeek is prepaid).

## Update: key on the device again (see ADR 0006)

The Supabase update above is superseded. With no server, the key stays on the device: in Tauri, in the macOS Keychain or Windows Credential Manager (the Rust core adds it and calls the provider, as in phase 1); in the web build, in browser storage for `http://localhost:4173`, and the page calls the provider directly (DeepSeek allows that origin). The key is never written to `sheets-map.db`. Prompt building and answer checks stay in JavaScript, and the size cap and model list still apply.
