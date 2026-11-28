# Spec: Cloud storage on Supabase

Status: ready-for-agent

Decisions: ADR 0005 (relational Postgres on Supabase) and the updates to ADR 0001, 0003 and 0004. Schema diagram, architecture and build order: `docs/PLAN-cloud-storage.md`. Tickets: `issues/01` to `issues/11`. Terms follow `GLOSSARY.md`.

## Problem Statement

Each device keeps its own maps. A map I edit on my Mac is not on my iPad or in the browser on another computer, so I copy Data files around by hand or work from an old version. AI only works on a device where I pasted a key into its keychain, and changing provider or key means doing it again on every device. The maps describe how my organisation works (Departments, Members, Sheets, Flows, Tickets), so wherever they live online must be private to me. I also plan to build a handover / manual-process export and reports later, so I want the data in a well-designed relational schema, not an opaque blob.

## Solution

My maps live online in Supabase Postgres, in relational tables, and I can open and edit the same maps from the web, the Mac app and later the Windows and iPad apps. Every device keeps a local copy, so the app opens and saves offline and pushes my changes when it is back online. If another device saved first, the app tells me and lets me choose what to keep; nothing is merged behind my back. I sign in with an emailed code and a code from my authenticator app, and only my login can read my maps. AI works on every device through one server function; I set or change the Claude or DeepSeek key once in AI settings and it is stored encrypted, never shown again. The web build is the same static app as today, served from Vercel.

## User Stories

### Signing in

1. As the map owner, I want to sign in with my email and a 6-digit code sent to it, so that I don't need a password.
2. As the map owner, I want to type the code rather than follow a link, so that signing in works the same in a browser, on the Mac, on Windows and on the iPad.
3. As the map owner, I want a second step with a code from my authenticator app, so that someone with access to my email still cannot open my maps.
4. As the map owner, I want to link my authenticator app the first time by scanning a QR code (or typing a key), so that setup takes a minute.
5. As the map owner, I want each device to stay signed in until I sign out, so that I only enter codes on a new device.
6. As the map owner, I want to sign out of a device, so that a shared or lost device no longer reaches my maps.
7. As the map owner, I want an unknown email to get the same message as mine, so that nobody can probe which emails have accounts.
8. As the map owner, I want nobody else to be able to create an account, so that strangers cannot use my project or my AI balance.
9. As the map owner, I want to be told how to reset my authenticator if I lose my phone, so that I am not locked out for good.
10. As the map owner, I want the app to still open my local maps when I am signed out, so that I can work without signing in.

### Opening and saving maps

11. As the map owner, I want the map list to show both cloud maps and local-only maps, marked as such, so that I know which ones are on every device.
12. As the map owner, I want opening a map to pull the newest version from the cloud, so that I continue where I left off on another device.
13. As the map owner, I want saving to behave exactly as today (Snapshot first, the last 20 kept, refused if the map changed since I loaded it), so that nothing I rely on changes.
14. As the map owner, I want every save written to my device first and then sent to the cloud, so that a slow or broken connection never loses my work.
15. As the map owner, I want to edit and save with no internet, so that I can work on a plane or in a room without Wi-Fi.
16. As the map owner, I want a map with unsent changes marked "not synced", so that I know another device does not have them yet.
17. As the map owner, I want unsent changes pushed automatically when I am back online, so that I don't have to remember.
18. As the map owner, I want a clear "waking the database…" message when the free project was paused, so that I wait instead of thinking it broke.
19. As the map owner, I want Snapshots kept in the cloud too, so that I can restore an older version from any device.
20. As the map owner, I want restoring a Snapshot to be undoable, so that a wrong restore costs nothing.
21. As the map owner, I want Open and Download of a Data file to keep working, so that I can always take a map out as a file.

### Two devices, one map

22. As the map owner, I want to be told "Changed on another device" when my save would overwrite a newer cloud version, so that I never lose the other edit silently.
23. As the map owner, I want to see when the other save happened, so that I can judge which version matters.
24. As the map owner, I want an "Open theirs" choice, so that I can drop my edit and take the newer version.
25. As the map owner, I want a "Keep mine" choice that first takes a Snapshot of theirs, so that I can overwrite and still get theirs back.
26. As the map owner, I want a "Save mine as a copy" choice, so that I can keep both and compare.
27. As the map owner, I want my device copy and the cloud to be equal after any of these choices, so that the next save starts clean.

### Moving existing maps up

28. As the map owner, I want an "Upload to cloud" action on a local-only map, so that I choose which maps go online.
29. As the map owner, I want nothing uploaded automatically, so that a test or scratch map never leaves my device by accident.
30. As the map owner, I want the upload checked by reading the map back and comparing it, so that I know nothing was lost on the way.
31. As the map owner, I want to see exactly which Entries differ if the check fails, and my local copy left untouched, so that I can fix it safely.
32. As the map owner, I want uploading the same map again to be safe, so that a failed or repeated upload never makes duplicates.
33. As the map owner, I want my existing maps (demo, finance, work) to upload with their ids unchanged, so that Links, Tickets and Flow steps still point at the right Cards.

### The data in the database

34. As the map owner, I want every kind of Entry stored in its own table (Departments, Members, Functions, Cards, Links, Flows, steps, notes, Flow connections, Tickets, time logs), so that I can query and export it with plain SQL later.
35. As the map owner, I want the database to refuse broken references (a Link to a Card that does not exist, a Function in the wrong Department), so that bad data cannot creep in from any device.
36. As the map owner, I want a map loaded from the cloud to be identical to the Data file I saved, so that moving to the cloud changes nothing about my maps.
37. As the map owner, I want removed Entries kept and restorable as today, so that Removed still works.
38. As the map owner, I want a Member to have a name, a Department and an optional role and email, so that I can record people without being forced to store emails.
39. As the map owner, I want Sheet owners and Flow Teams to stay free text, so that I can type a name that is not a Member or Department.
40. As the map owner, I want a Ticket to target a Card or a Department (or keep its text when it points at nothing), so that Tickets behave as today.
41. As a future report or export, I want to read one map's Departments, Sheets, Flows and Tickets with joins, so that a handover document can be built from one query.

### AI on every device

42. As the map owner, I want AI to work in the browser as well as in the apps, so that I can generate and edit Flows anywhere.
43. As the map owner, I want to choose Claude or DeepSeek in AI settings, so that I can use the provider I pay for.
44. As the map owner, I want to paste a new key, or replace one, from AI settings in any device, so that I never need a terminal to change keys.
45. As the map owner, I want one saved key per provider, so that switching between Claude and DeepSeek is just a choice in a list.
46. As the map owner, I want to delete a key I no longer use, so that it stops costing risk.
47. As the map owner, I want a key never shown again after I save it, only its last 4 characters, so that nobody looking at my screen or my page can copy it.
48. As the map owner, I want a key changed on one device to be used on all devices at once, so that I set it once.
49. As the map owner, I want a Test button, so that I know the key works before I rely on it.
50. As the map owner, I want the AI panel to keep naming the provider before anything is sent, so that I know my text leaves for that company.
51. As the map owner, I want the AI server function to never read my map tables, so that only what I send for that request goes to the provider.
52. As the map owner, I want AI to be off when I am signed out, so that a signed-out device cannot spend my balance.
53. As the map owner, I want AI requests capped in size and limited to listed models, so that a mistake or leak cannot run up a large bill.
54. As the map owner on a Mac, I want the Mac app to use the same cloud key as every other device, so that there is no separate keychain key to maintain.

### Privacy and safety

55. As the map owner, I want everything sent over HTTPS and stored encrypted on disk, so that data is protected in transit and at rest.
56. As the map owner, I want AI keys encrypted again in a vault that the page can never read, so that the most sensitive secret has the strongest protection.
57. As the map owner, I want every table locked to my login and to a completed two-factor sign-in, so that the public key in the web page opens nothing.
58. As the map owner, I want the web page to refuse scripts from anywhere but its own address, so that an injected script cannot steal my session.
59. As the map owner, I want the build to fail if an admin key is ever committed or bundled, so that a slip cannot leak full database access.
60. As the map owner, I want the build to fail if a new table is added without access rules, so that the most common database mistake cannot ship.

### The web build

61. As the map owner, I want to open the app at a web address in any modern browser, so that I can use it on a computer where I cannot install anything.
62. As the map owner, I want the web build to stay the same static app the desktop and iPad apps bundle, so that one build works everywhere and offline.
63. As the map owner, I want reloading any page of the web app to work, so that a deep link never shows a not-found page.

## Implementation Decisions

- **Database**: Supabase Postgres with a relational schema of 17 tables: maps, departments, members, functions, cards, card docs, links, flows, flow steps, step arrows (triggers and backs), flow notes, flow links, tickets, ticket logs, removals, snapshots, AI settings. Column-level shape is in the plan's ER diagram and is settled against the Data file format in ticket 01.
- **Keys**: every Entry table is keyed by map id plus the app's own text id. The app's ids are kept, so the same seed on import never collides across maps and no id translation is needed. References inside a map are composite foreign keys.
- **Modelling choices**: Sheets and Apps share one Cards table, told apart by kind, with a check that Apps have no Department, Function or file type. Removed is an ordered log table (kind, label, removed-at, optional Flow); a removed Entry stays a row in its own table with a nullable removal reference to that log (bundled Links and Flow connections share it), and live means no reference; restoring clears it. Sheet owner and step Team stay text, with an optional owner Member reference. A Ticket targets a Card or a Department (at most one) or keeps its raw text. Short ordered text lists (Department description lines, Sheet details, Flow teams and unreadable lines) are Postgres text arrays. Map-wide fields (title, schema version, next ticket id, ticket extras, meta) are columns on maps; extras and meta are JSON because nothing queries them. Member email stays optional in the app and in the database.
- **Constraints mirror `validate()`**: Function belongs to its Card's Department; Links have a valid start and end; Flow connections never join a Flow to itself; free-canvas steps have a position and size; documentation links and Member names are not empty.
- **No catch-all column**: a Data file field without a column fails the round trip. New fields mean a schema migration alongside a schema-version step.
- **Whole-map contract is unchanged**: the app still loads and saves one whole map. Two Postgres functions do the work: load map (rebuild the Data file and its Base hash from the tables) and save map (check the Base hash, take a Snapshot, write every table, in one transaction). Both run with the caller's rights so row-level security applies inside them. Snapshots are one JSON copy of the whole map, newest 20 kept.
- **A new Platform**: the cloud Platform implements the existing Platform interface (storage: list maps, load, save, create, Snapshots, restore; ai: status, test, send). Its storage wraps the device's existing storage (browser storage or Map folder) as the local copy: save writes locally, then pushes; an unpushed save is marked not synced and retried on reconnect; load pulls the newer cloud version. No view changes how it calls storage. List maps gains a marker for cloud and local-only maps and for not-synced maps. Upload to cloud is a new storage action.
- **Conflicts**: a push refused on the Base hash surfaces to the UI as a conflict carrying the other save's time. The UI offers open theirs, keep mine (forced save after a Snapshot of theirs) or save as a copy. No automatic merge.
- **Sign-in**: Supabase Auth with email one-time codes (typed, no redirect or deep link) followed by an authenticator-app (TOTP) step. Public sign-up is off; the owner's account is created in the dashboard. Every row-level security policy and the AI function require the two-factor assurance level.
- **AI**: two Supabase Edge Functions. AI settings stores one key per provider in Supabase Vault (write-only; only the last 4 characters come back) and the active provider and model in the AI settings table. The AI function checks the owner's two-factor session, allows only listed models, caps tokens and request size, adds the key, calls the provider and returns only the answer. It never reads map tables. Providers are Claude and DeepSeek, defaults deepseek-flash and claude-sonnet-5-5, defined once in a shared provider file. Prompt building and answer checks stay in JavaScript as today. Every platform uses this function; the Mac keychain AI path and its native commands are removed, and signed out means AI is off.
- **Server code** runs only as Supabase Edge Functions. Vercel serves static files only and never talks to Supabase; the build carries the Supabase URL and public key.
- **Web build** stays a static SPA (Vite + React), the same build Tauri bundles. Deployed to Vercel with a strict Content-Security-Policy (scripts from its own origin, connections only to the Supabase project) and an SPA fallback to the index page.
- **Security model**: HTTPS, Supabase disk encryption and row-level security on every table; Vault only for AI keys; no end-to-end or column encryption. The service-role key never leaves Supabase.
- **Schema lives in the repo** as Supabase migrations; tests and e2e run against a local Supabase in Docker and never touch the hosted project.

## Testing Decisions

- **One seam: the Platform contract.** Tests drive the Platform interface the app already uses and assert on what comes back, never on tables, SQL functions or Edge Function internals. A good test here would still pass if the schema were reorganised or the save function rewritten, as long as the behaviour holds.
- **Prior art**: the Platform contract test already runs the same cases against browser storage in Node and the native core in Rust. The cloud Platform joins that list against a local Supabase, so every existing case (create, list, load round trip, create never overwrites, stale Base hash refused and force overwrites, Snapshots kept to 20, restore undoable) runs on it unchanged.
- **New contract cases**, also at the Platform level:
  - Round trip: every existing Data file saved and loaded back is identical; a file with an invented field fails.
  - A save that fails halfway changes nothing, including Snapshots.
  - Offline: with the connection cut, save works on the local copy and the map is not synced; on reconnect it is pushed and another Platform instance sees it.
  - Upload to cloud: uploads, reads back equal, is safe to repeat, and reports differing Entries without touching the local copy.
  - Access: a Platform with no session, with another user's session, or with an email-code-only session lists no maps, loads nothing, cannot save, and gets AI refused.
  - AI: send goes through the AI function to a fake provider, returns only the answer, and the key appears in no result, error or AI settings response.
- **UI behaviour in the e2e suites** (prior art: the existing e2e harness and suites, which inject or use a real Platform in a browser): sign-in with both codes (reading the emailed code from the local mail catcher), the Changed on another device dialog with two browser contexts, the not-synced marker, AI settings showing only the last 4 characters, the Content-Security-Policy header on the deployed page.
- **Two standing checks outside the seam**, in `verify`: every table in the exposed schema has row-level security and at least one policy; no service-role key or JWT secret appears in the repo or the built app.
- **Test-only configuration**: the AI function's provider address can be pointed at the fake provider in the local Supabase only; in production only the shared provider file's addresses are allowed.
- **Rust tests** keep covering the Map folder storage; their AI cases are removed with the keychain path.

## Out of Scope

- Sharing maps with other people, roles and permissions, live co-editing, automatic merging.
- End-to-end or column-level encryption of map data.
- SSR, Vercel Functions and scheduled jobs (allowed later, provided they forward the user's token and never hold the service-role key or AI keys).
- The handover / manual-process export and cross-map reports themselves; the schema is designed for them.
- Two-factor on the owner's Supabase and Vercel dashboard accounts (the owner's choice).
- Migrating the old Mac keychain AI key; the owner pastes it once into AI settings.
- Windows and iPad packaging (tickets 11 and 12 of the cross-platform work); they get cloud storage through the same Platform once built.

## Further Notes

- The round trip in ticket 02 is the gate, like the legacy import check in `verify` today: nothing that depends on the cloud ships until it is exact.
- The free Supabase tier pauses after about a week unused; nothing is lost. The Vercel Hobby plan is for non-commercial use, so work use likely needs Pro.
- DeepSeek is prepaid: keep the balance small so a leaked session has a ceiling. Text sent to AI leaves for the provider's servers (ADR 0003).
- Owner-only steps: create the Supabase project, turn off sign-up and create the account, link the authenticator, paste the AI key, connect Vercel and set the two build variables.
