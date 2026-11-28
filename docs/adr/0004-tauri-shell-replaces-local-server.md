---
status: accepted
---

# Tauri is the native shell, and it replaces the local server

The app runs on macOS, Windows and iPadOS as a Tauri v2 app, and on the web as a plain static build of the same React UI. `server.py` goes away. Its jobs (listing maps, saving with the Base hash check, taking Snapshots, calling AI with a secret key) move into Tauri's Rust core, which the page reaches through in-process commands instead of HTTP. iPadOS cannot run Python and suspends background processes, so a localhost server was never an option there. Tauri uses the system web view instead of bundling a browser, so installers stay a few MB.

All storage goes through one whole-map seam (`listMaps`, `load` → data + Base hash, `save` refused on a changed hash, `listSnapshots`, `restore`). It has two adapters: a Map folder on disk (native) and browser storage (web). Each device has its own Map folder; nothing syncs between devices yet.

## Considered Options

- **Electron**: mature on desktop, but bundles Chromium (large, memory-hungry) and has no iPad target. Rejected because the app should stay lightweight.
- **Capacitor for iPad, Tauri for desktop**: a more mature iOS file story, but two native shells to maintain. Rejected because one codebase was the goal.
- **PWA only**: nothing to install, but Safari and iPadOS cannot open a real folder or keep a key in the keychain. Rejected for the native targets; the web build is still the same app.
- **Keep `server.py` beside a shell**: no rewrite, but impossible on iPad and a fourth storage path to maintain.

## Consequences

- The native jobs are written in Rust, and each platform has its own build setup (Xcode for iPad, the Windows toolchain). Going back to Electron or Capacitor means rewriting that part; the React UI is shared and survives.
- On iPad the Map folder is the app's own Documents folder (visible in the Files app). On desktop the user picks any folder; on the Mac the existing `data/` folder can be chosen as is.
- AI prompt-building and answer checks live in JavaScript, shared by every platform. Rust only adds the key and sends the request to an allow-listed provider. AI is off on the web (see ADR 0003).
- The web build uses no host-specific features, so any static host (Vercel, Cloudflare Pages, self-hosted) can serve it.
- A future database or server (Supabase, self-hosted Postgres, Cloudflare D1 + a Worker) plugs in as one more storage adapter: one row per map holding the document and its hash. AI may then move behind that server, which would turn it on for the web. Offline use would make the Map folder a local cache that is sent up on reconnect, and the Base hash keeps refusing stale saves. If everything goes online, Tauri may become optional, and dropping it then is cheap.

## Update: database chosen (see ADR 0005)

The database is Supabase Postgres with a relational schema, not one row per map. The Map folder and browser storage become the local copy, and AI moved behind a Supabase Edge Function for every platform.
