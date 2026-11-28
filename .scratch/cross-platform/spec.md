# Spec: Cross-platform app (macOS, Windows, Web, iPadOS)

Status: ready-for-agent

Decisions: ADR 0004 (Tauri shell replaces the local server), ADR 0003 and its update (AI key never reaches the page), ADR 0001 (one Data file per map). Build order and per-step prompts: `docs/PLAN-cross-platform.md`.

## Problem Statement

The Sheets Ecosystem Map only runs on a Mac, from a terminal-launched Python server on localhost, opened in a browser. I want to use it on my Mac at my desk, on a Windows PC, in a browser on any computer, and on my iPad in meetings. Today I can't: there is no Windows launcher, the iPad cannot run Python at all, and the web version only shows the demo because it has nowhere to save. Starting the app also means running a script, waiting for a build, and keeping a server alive. It should feel like a small app that opens and works.

## Solution

One app, built from the same code, that I install on macOS, Windows and iPadOS, and that also runs as a website. Each device keeps its own maps in its own Map folder: a folder I choose on Mac and Windows, the app's own folder on iPad (visible in the Files app), and the browser's own storage on the web. Everything works offline. Saving behaves exactly as today: a Snapshot before every save, the last 20 kept, and a save refused if the Data file changed since I loaded it. AI flow generation works in the installed apps with the key kept in the system keychain; the website has no AI. There is no server to start. On my Mac I point the app at my existing data folder and carry on where I left off. Later I may move my maps into a database (Supabase, self-hosted Postgres or Cloudflare) without the app changing shape.

## User Stories

### Opening the app

1. As the map owner, I want to open the app by double-clicking it on macOS, so that I don't need a terminal or a launcher script.
2. As the map owner, I want to install the app on Windows from one installer, so that I can use my maps on a Windows PC.
3. As the map owner, I want to install the app on my iPad, so that I can use my maps in meetings.
4. As the map owner, I want to open the app at a web address in any modern browser, so that I can use it on a computer where I can't install anything.
5. As the map owner, I want the installed app to be small and start quickly, so that it feels lightweight.
6. As the map owner, I want the app to open my last map when it starts, so that I can continue immediately.
7. As the map owner, I want the app to work with no internet connection, so that I can edit maps on a plane or in a room without Wi-Fi.

### Choosing the Map folder

8. As the map owner, I want to choose my Map folder the first time I open the desktop app, so that I decide where my Data files live.
9. As the map owner, I want to choose my existing data folder on my Mac as the Map folder, so that my current maps, Snapshots and history appear without converting anything.
10. As the map owner, I want the app to remember my Map folder, so that I am not asked again on every launch.
11. As the map owner, I want to change my Map folder later, so that I can move my maps somewhere else (for example a cloud-synced folder).
12. As the map owner, I want to see which Map folder the app is using, so that I know where my files are.
13. As an iPad user, I want my maps stored in the app's own folder that I can see in the Files app, so that I can copy them in and out.
14. As a web user, I want my maps kept in this browser's storage, so that they are still there when I come back.
15. As a web user, I want to be told that maps in the browser live only in this browser, so that I don't lose them by clearing site data.
16. As the map owner, I want an empty Map folder to offer "New map" and "Open a Data file", so that a new device is easy to start on.

### Maps and Data files

17. As the map owner, I want to see the list of maps in my Map folder, so that I can switch between them.
18. As the map owner, I want to create a new map on any platform, so that I can start a map wherever I am.
19. As the map owner, I want to open a Data file from anywhere on my device into the app, so that I can bring a map from another device.
20. As a web user, I want to open a Data file into browser storage, so that I can work on a map I brought on a USB stick or downloaded.
21. As a web user, I want to download a map as a Data file, so that I can keep a copy or move it to another device.
22. As the map owner, I want a Data file made on one platform to open unchanged on every other platform, so that moving between devices never loses anything.
23. As the map owner, I want the legacy import to keep working, so that old Markdown, flows and tickets files can still be brought in.
24. As the map owner, I want every Export (Markdown map, ticket report, flow document, images, Mermaid) to keep working on every platform, so that I can share maps from any device.

### Saving safely

25. As the map owner, I want Save to behave the same on every platform, so that I don't need to relearn it.
26. As the map owner, I want a Snapshot taken before every save, so that I can always get back an earlier state.
27. As the map owner, I want the newest 20 Snapshots of each map kept, so that history doesn't grow without limit.
28. As the map owner, I want to see a map's Snapshots and restore one, so that I can undo a mistake after saving.
29. As the map owner, I want a save refused when the Data file changed since I loaded it, so that I never overwrite changes made elsewhere (another window, another device through a synced folder).
30. As the map owner, I want Reload or Overwrite offered when a save is refused, with my edit kept in memory meanwhile, so that I choose what wins.
31. As the map owner, I want a modal's Save to write at once and inline edits to wait for the toolbar Save, as today, so that ADR 0002's behaviour is unchanged.
32. As the map owner, I want a save never to leave a half-written Data file, even if the app quits mid-save, so that my map is never corrupted.
33. As the map owner, I want the app to refuse map names that point outside the Map folder, so that nothing outside it can be read or overwritten.
34. As the map owner, I want the leave-page warning for unsaved changes to work in the installed apps too, so that closing the window doesn't lose work.
35. As a web user, I want Snapshots and the 20 limit in browser storage too, so that the web is as safe as the desktop.

### AI

36. As the map owner, I want Generate from a Brief and Ask AI to work in the installed apps, so that I keep the AI flow features without a local server.
37. As the map owner, I want my AI key stored in the system keychain (macOS, Windows Credential Manager, iPadOS), so that it is protected by the operating system.
38. As the map owner, I want my existing AI settings imported into the keychain once and the old key file then deleted, so that the key isn't left lying in a file.
39. As the map owner, I want to set, change or remove the AI key and provider from AI settings, so that I can manage it without editing files.
40. As the map owner, I want the page never to see my AI key, so that no script in the page can leak it.
41. As the map owner, I want the app to call only the provider I configured (Claude or DeepSeek), so that my text goes nowhere else.
42. As the map owner, I want the panel to name the provider before anything is sent, as today, so that I know my text leaves the device.
43. As the map owner, I want the same text limits and answer checks on every platform, so that AI results are just as safe on iPad as on Mac.
44. As a web user, I want AI shown as unavailable with a short reason, so that I understand why the buttons are off.
45. As the map owner, I want "Test" in AI settings to make one tiny call, as today, so that I can check the key works.
46. As the map owner, I want AI errors to never contain my key, so that screenshots of errors are safe to share.

### iPad and touch

47. As an iPad user, I want to pan and zoom the map and flows with my fingers, so that the canvas feels natural.
48. As an iPad user, I want to drag steps, cards and shapes by touch, so that I can edit flows without a mouse.
49. As an iPad user, I want to draw an arrow by dragging from a step's dot with my finger, so that I can connect steps on the iPad.
50. As an iPad user, I want every button and handle large enough to tap, so that I don't hit the wrong one.
51. As an iPad user, I want nothing that only appears on hover, so that every control is reachable by touch.
52. As an iPad user, I want modals and the side panel to fit the screen in both orientations, so that I can edit in portrait or landscape.
53. As an iPad user with a keyboard, I want the same shortcuts as on the desktop (Save, Undo, Redo, Escape), so that I can work fast.
54. As an iPad user, I want the on-screen keyboard not to hide the field I am typing in, so that I can see what I type.
55. As an iPad user, I want the ticket board's drag between columns to work by touch, so that I can move tickets in a meeting.

### Web hosting

56. As the map owner, I want to try the web version on my own computer first, so that I can check it before putting it online.
57. As the map owner, I want the web version to be plain static files, so that I can host it on Vercel, Cloudflare Pages or my own server without changes.
58. As the map owner, I want the hosted site to hold none of my data, so that hosting it reveals nothing about my maps.

### Maintaining the project

59. As the developer, I want one codebase for all four platforms, so that a fix is made once.
60. As the developer, I want every view to reach storage and AI only through one Platform interface, so that adding a platform or a database touches one place.
61. As the developer, I want the app to keep working after each build step, so that I can stop at any point with a usable app.
62. As the developer, I want the Python server, its tests, the launcher script and the legacy page removed at the end, so that there is no fourth storage path to maintain.
63. As the developer, I want the README to explain how to run and build each platform, so that I can come back to it months later.
64. As the developer, I want to add a database adapter later (Supabase, Postgres, Cloudflare) without changing the views, so that moving off local files is cheap.

## Implementation Decisions

### Platform interface (the one seam)

- The app talks to its platform only through a **Platform** object with two parts, chosen once at startup:
  - **storage**: `listMaps()`, `load(map) → { data, baseHash }`, `save(map, data, baseHash)` (refused when the stored file's hash differs), `listSnapshots(map)`, `restore(map, snapshot)`, plus `createMap` and the Map folder choice where the platform supports it.
  - **ai**: `status() → { on, provider }` (never the key), `send(request) → raw answer`.
- The interface is **whole-map**, matching ADR 0001: a save writes the whole Data file. A future database stores one row per map holding the document and its hash.
- Implementations:
  - **http**: today's local server, kept until the last step so the app always works.
  - **browser**: browser storage for Data files and Snapshots, with the same Base hash refusal and 20-Snapshot limit. AI is off.
  - **native**: Tauri commands backed by the Map folder on disk and the system keychain.
- Startup picks native inside the Tauri shell, http when the local server answers, browser otherwise.
- No view calls the network or native commands for storage or AI directly.

### Native shell (ADR 0004)

- Tauri v2 for macOS, Windows and iPadOS. The UI is loaded from bundled files; there is no HTTP server, local or remote.
- The native core implements the storage commands: list, load, save (check Base hash, take a Snapshot, write atomically by writing a temporary file then renaming), list Snapshots, restore. Snapshots stay in the Map folder's history subfolder per map, newest 20, same naming as today so existing history keeps working.
- Map names are validated: plain names only, no path separators or parent references; anything resolving outside the Map folder is refused.
- Desktop: the Map folder is picked with the system folder picker on first launch and remembered. iPad: the Map folder is the app's Documents folder, exposed in the Files app.
- Dot-files in the Map folder are never listed or returned, as today.

### AI (ADR 0003 and its update)

- Prompt building (map context, user message, text limits) and answer checks (parsing, validating against the map's Sheets, current flow) move from the Python server to JavaScript, shared by every platform.
- The native core only adds the key and posts the built request to the configured provider's fixed base URL. Only Claude and DeepSeek are allowed; nothing else is ever called. The key lives in the system keychain and never appears in a command result, log or error.
- AI settings in the app can set or change the provider, key and optional model, test the key, and remove it. On first launch an existing AI config file is imported into the keychain, then deleted.
- What is sent is unchanged: brief, draft, descriptions, the current flow, and Sheet and App names. Emails, tickets, time logs and other maps never are.
- The web build reports AI as off.

### Web build

- A static build of the same app with no host-specific features. Tested locally with the build's preview server first; deployment host chosen later.
- Adds **Open Data file** (into browser storage) and **Download Data file**, and a notice that browser storage belongs to this browser only.

### Touch and iPad

- React Flow touch support is enabled for pan, zoom, drag and connecting handles.
- Tap targets at least 44 px; every hover-only control gets a visible or tap equivalent; modals and panels fit both orientations; focused fields stay visible above the on-screen keyboard.

### Removal (last step)

- Delete the Python server, its AI modules and tests, the launcher script, the legacy vanilla page and its styles and scripts, and the http Platform implementation. The legacy import and legacy Export stay.

### Glossary

- **Map folder** is defined in the glossary: where a device keeps its Data files and Snapshots, a chosen folder or the browser's own storage. Each device has one.
- **Platform** is the developer-facing name for the seam; it is not a domain term and stays out of the glossary.

## Testing Decisions

- A good test exercises behaviour through a public seam and survives a rewrite of what is behind it: it saves and loads through the Platform interface, or clicks through the UI, and never inspects internal state, file layouts other than those users rely on, or component internals.
- **Platform contract suite (new, the one new seam).** One shared set of cases run against every storage implementation available to node (browser storage under a test shim, and http while it exists):
  - save then load returns the same data and a new Base hash;
  - save with a stale Base hash is refused and the file is unchanged;
  - each save takes a Snapshot, and only the newest 20 are kept;
  - restore brings back the Snapshot's data and is itself undoable by Snapshot;
  - listMaps lists Data files only, never dot-files or Snapshots;
  - names with path separators or parent references are refused;
  - `ai.status` never contains the key.
- **Native core tests (Rust).** The same contract cases for the native storage commands against a temporary Map folder, plus: atomic write leaves the old file intact when interrupted, provider allow-list refuses any other URL, and the key never appears in a result or error.
- **UI end-to-end suites (existing seam).** The existing e2e suites (map edit, tickets, flows, AI with the fake provider, upgrade, from scratch) run against the static web build with browser storage, and against the local server until it is removed. Prior art: the shared e2e harness and the existing e2e scripts.
- **AI flow logic tests (existing seam).** The Python AI-flow test cases move into the existing node AI-flow tests, with the same fake provider and no network. Prior art: the existing node AI-flow test and the Python AI-flow test it replaces.
- **Data compatibility.** The existing verify script and round-trip tests keep proving that Data files and Exports are unchanged; add a case that a Data file saved by each implementation loads byte-for-byte in the others.
- Not tested separately: individual React components and individual native commands beyond the contract.
- Windows and iPad are checked by running the e2e suites and the Rust tests on those platforms (a Windows machine or CI job; the iPad simulator or device), plus a manual touch session on the iPad.

## Out of Scope

- Sync between devices of any kind, including a built-in sync service. Each device has its own Map folder; a cloud-synced folder chosen by the user is allowed but not managed by the app.
- A database or server backend (Supabase, Postgres, Cloudflare), login and accounts. The Platform interface is shaped so these can be added later.
- AI on the web.
- Deploying the web build to a host.
- Multiple people editing the same map.
- App Store, Microsoft Store and signed public releases; builds are for personal use (TestFlight or ad hoc on iPad).
- Android, Linux and iPhone layouts.
- Picking an arbitrary folder outside the app's Documents folder on iPad.
- Changes to the Data file schema.

## Further Notes

- Build order (each step leaves the app working): Platform seam and browser storage; AI logic to JavaScript; Tauri on macOS; Windows; iPad and touch; removal of the server and legacy page. Steps 1 and 2 are independent. See `docs/PLAN-cross-platform.md` for per-step prompts, model choices and branch names.
- An Apple Developer account (US$99/year) is needed for iPad builds that don't expire after seven days.
- Tauri's iOS support is newer than its desktop support; if it blocks progress on iPad, record the problem in a new ADR before changing the shell.
- Saves through a cloud-synced Map folder can be refused more often if another device saved first; that is the Base hash working as intended.
