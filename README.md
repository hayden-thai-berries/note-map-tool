# Sheets Ecosystem Map

A map of departments, Google Sheets, connected apps, the links between them, the tickets that change them and the business flows that use them.

![Sheets Ecosystem Map demo](docs/screenshot.png)

It runs as a **website on your own computer** (the main way to use it), a **macOS app** and a **Windows app**: the same React app everywhere. All your maps live in one SQLite file, `sheets-map.db`, in a **Data folder** you pick. There is no server, no sign-in and no sync. See `GLOSSARY.md` for the words used here and `docs/adr/0006-local-sqlite-in-a-data-folder.md` for why.

## Run the web version locally

You need Node and **Edge or Chrome** (Firefox and Safari cannot open a folder on disk, so the app tells you to switch).

    npm install
    npm --prefix app install
    npm run serve          # builds the app and serves it at http://localhost:4173

Open **http://localhost:4173**. The first time, choose your **Data folder**; the browser asks once to allow access. Your maps are in `sheets-map.db` in that folder, not in the browser, so clearing browsing data loses nothing.

- **Always use port 4173.** The browser remembers your Data folder per address, so a different port looks like an empty app (your file is safe; just choose the folder again). `npm run serve` refuses to start on any other port.
- **One editing tab.** A second tab opens read-only and takes over when the first one closes.
- **Backups**: the folder has `backups/`, with a copy of `sheets-map.db` taken on the first save of a session and then at most every 10 minutes, and always before a replace or Overwrite (newest 20 kept, plus `pre-migrate-…` and `pre-import-…` copies). **Snapshots…** in the gear menu restores one map from them; **Last backup** shows the newest.
- If the file changed outside this window (the other app, a copy), saving asks **Reload** or **Overwrite**.

### Move to another computer

Copy `sheets-map.db` to the other machine, then gear menu → **Open a copied database…**. This machine's maps are replaced, after a backup in `backups/pre-import-…`. There is no merging: work on one machine at a time. To share a single map, use **Download data file** / **Open a Data file** (a `.json` Data file).

### Bring in maps from before the Data folder

When the Data folder is empty, **Import existing maps** brings in maps from the browser's old storage and from `.json` Data files (for example `data/work.json`). The sources are only read; importing twice is safe.

For development: `npm --prefix app run dev` (port 5174).

## Build and install the macOS app

You need Rust (`brew install rust`) and Node.

    npm install
    npm run app            # builds src-tauri/target/release/bundle/macos/Sheets Map.app

Drag **Sheets Map.app** to Applications. The app is not signed, so the first time use right-click, then Open. `npm run app:dev` runs it with live reload.

### Choose a Data folder

On first launch the app asks for a **Data folder**, the same kind as the web version's: it holds `sheets-map.db` and `backups/`, and a file made by one opens in the other. The gear menu has **Change Data folder…**. If you choose your old `data/` folder, **Import existing maps** brings in its `.json` Data files. Backups, Reload / Overwrite and **Open a copied database…** work as on the web.

### AI settings

Gear menu, **AI settings…**: choose Claude or DeepSeek, paste your key, optionally a model, **Save**, then **Test connection**. The key is stored in the macOS Keychain (Windows Credential Manager on Windows) and never shown again; **Remove key** deletes it. If a `.ai.json` file exists in your Data folder (the old way), it is moved into the keychain and deleted the first time the app starts. On the web the key is kept in this browser for `localhost:4173` (shown only as its last 4 characters). The key is never written into `sheets-map.db`, so copying the file never copies it. The app only ever calls the chosen provider's own address. See `docs/AI.md`.

## Windows app

The Windows installer is built by GitHub Actions (workflow `windows`), not on a PC.

1. On GitHub open **Actions**, choose the latest green **windows** run, and download the artifact **sheets-map-windows-installer** (a zip holding `Sheets Map_..._x64-setup.exe`).
2. Unzip it and run the installer. It is not signed, so Windows SmartScreen shows "Windows protected your PC": click **More info**, then **Run anyway**.
3. On first launch choose a Data folder. The AI key is kept in Windows Credential Manager, never in the Data folder.

If work IT blocks installing unsigned apps, use the web build instead: `npm install`, `npm --prefix app install`, then `npm run serve` and open the address it prints. It needs only Node, keeps maps in the same kind of Data folder, and has AI too.

To build it yourself on Windows: `npm run app:win` (needs Rust and Node).

## Bring in an old map

**Import legacy map…** (left rail) takes the old files of one map: `name.md`, and optionally `name.flows.md` and `name.tickets.json`. The import checks that nothing is lost before it saves a new Data file. The old files are only read. The formats are described below.

## Tests

    npm run verify    # node tests, the records check, and the Rust tests (cargo test)
    npm run e2e       # builds the app, then drives it in Chrome against a throwaway sandbox

## Old file formats (for the legacy import)

### Markdown format

    # Map title

    ## Department name
    Lead: free text line (optional)
    > Section title (yellow card, repeat as needed)
      Optional note, indented two spaces
    - Sheet name | owner | high | https://link     (criticality: high, medium or low; link optional)
      Optional note, indented two spaces
    - Another sheet | owner | medium
    > Next section
    - Sheet in the next section | owner | low

    ## Apps
    - App name | what it does
      Optional note

    ## Links
    - Sheet A -> Sheet B | IMPORTRANGE
    - Sheet C -> Sheet D | manual copy               (a note containing "manual" is drawn dashed)

- A `>` line starts a section. The `-` lines under it belong to that section. A department can have as many sections as you like.
- An indented line under a section or an item is its note. Tap the card on the map to open a note card with the note, the owner, the sheet link and what it sends to or receives from. Cards with a note show a small "i".
- Names in Links must match a sheet or app name exactly (capitals ignored). A mismatch shows a warning under the map.

### Tickets

The Tickets tab shows tickets and projects as a Kanban board (To do, In progress, Blocked, Done) or as a table. Switch with Board / Table; the choice is remembered. Each ticket can be linked to a sheet, a connected app or a whole department, and is drawn as a chip in the map's colours (green sheet, purple app, yellow department).

- A summary at the top shows how many tickets are in each status, and one red line per blocked ticket. Click that line to open the ticket.
- IDs are date based: `T20261116.001` for a ticket and `P20261116.001` for a project (prefix, the date it was created, then a counter that restarts at 001 each day, separately for T and P). Tickets created before this change keep their old `T-1` style IDs, and those never change.
  - The ID follows the type: switch a ticket to a Project and `T20261116.001` becomes `P20261116.001` when you Save (the form says "ID will become …" first). The date stays; the number stays too unless it is already taken, then the next free number is used. Items in the project, and flow steps that name the ticket, are updated to the new ID. The old ID is kept as "formerly …", is searchable, and is never given to another ticket.
  - A project that still has items cannot be switched to another type until its items are moved out.
  - Check map: the gear beside the map title opens a menu with **Check map…** (and **AI settings…**). It lists tickets whose ID letter does not match their type (for example a Project still called `T…`), including ones in Removed, with a tick box for each. **Repair selected** is one change you can Undo and is only written when you press Save. The type is treated as correct; untick a row if the type is the mistake. The gear shows a red count when there is something to look at.
- Description: describe what the request is (what is being asked, and by whom) in the Description box under the title. It shows as a short preview on the board card and under the title in the table (hover for the full text), and the search box looks in it too. Notes is still there for anything else.
- Projects, change requests and features: Type can be Ticket, Project, Change request or Feature. IDs start with `T`, `P`, `C` or `F` (for example `C20261116.001`). Any item that is not a project has a "Part of project" dropdown to attach it to a project.
  - Open a project to see its items, and use "+ Change request", "+ Feature" or "+ Ticket" there to add one already attached. The project card and table row show "3 of 7 items done" and the hours logged on the project and its items. Rejected change requests are not counted.
  - A Change request also records who requested it and when, its impact (for example "adds about 6 h"), and a decision: Proposed, Approved or Rejected. The decision shows as a badge on the card. It is separate from the status, so a request can wait for approval while still To do.
  - Filter by type to see only change requests, and search also matches the requester, the impact and the project name.
  - Deleting a project (or changing it to another type) keeps its items, which then no longer belong to a project.
- Priority: every ticket and project has a priority, Urgent, High, Normal or Low. New items are Normal. Urgent, High and Low show as a small badge on the card and in the table, and Normal shows nothing. Lists are ordered with the most important first, and the Priority filter at the top narrows them to one level. Normal is not written to the file, so older tickets without a priority count as Normal.
- Press New ticket to add one. Click a card or row to edit it in the drawer beside the list. Set the status with the buttons in the drawer; Blocked asks what it is waiting on, and that text shows on the card.
- Board: drag a card to another column to move it.
- Table: grouped by department, with the status changeable in place from the dropdown in each row.
- Time: open a ticket and use "Time spent" to log time blocks (see **Tickets and time** below). The total shows on the card and in the table's Time column.
- Filter by type, owner, open only, or search the text.
- On the Map tab, linked cards and departments show a small badge with the number of open tickets. Tap a card to see its tickets and jump to them.
- To create a ticket from the map, tap a sheet or app, type a title in "Add a ticket to ..." and press Add. It is saved as a To do ticket linked to that card. Press More... to add the owner, link and notes in the Tickets tab first.
- A ticket linked to something that is no longer on the map shows "unlinked" and a warning under the map.
- Tickets are saved with the rest of the map in `sheets-map.db` (table `tickets`). The old `maps/<map>.tickets.json` files are only read, by **Import legacy map…**.
- `maps/work.tickets.json` is private and not tracked by git. `maps/demo.tickets.json` is the example, shown with `?map=demo.md`.

## Tickets and time

![Timesheet week view](docs/screenshots/timesheet-week.png)

- **Time blocks.** Time is logged as blocks: a date, a start and end time in 15-minute steps (09:00–10:15 = 1.25 h), and an optional note.
  - In a ticket's "Time spent" you can add a block for any date, edit one (✎), move it to another ticket ("Move to"), or delete it (×, then "Yes, delete").
  - A block that overlaps another one gets a warning but is allowed.
  - Time edits save straight away. Ctrl+Z (Cmd+Z) undoes them.
  - Entries logged before this change have hours only. They still count everywhere and show "no times"; editing one lets you add times.
  - The database file is upgraded automatically the first time the new version opens it, after a backup in `backups/` (`pre-migrate-…`).
- **Timesheet.** On the Tickets tab, Timesheet sits beside Board, Table and Report. It shows one week, Monday to Sunday. Use ◀ ▶ to move between weeks and Today to return.
  - Each day shows its hours against the daily target and a coloured time strip. Opening a day lists its blocks in time order, with unlogged gaps ("+ fill this gap") and overlaps flagged.
  - "+ Add block" at the bottom of an open day: pick a start, end and ticket. Search by ID or title; done tickets appear only with "Show done". Click a ticket title to open it.
  - The Timesheet follows the Tickets filters (type, owner, project, …) and counts done tickets too.
- **Daily target.** Set it in the gear menu (⚙ → "Daily target"): hours per day (default 7) and which days have a target (default Mon–Fri). It is remembered in this browser or app, not in the map.
- **Creation date.** A ticket's ID contains the date it was created: `T20261208.001` is ticket 001, created on 8 Dec 2026. In the ticket form, under the "Created 8 Dec 2026 · Change creation date…" heading, choose another date. The dialog shows the new ID before you confirm.
  - The ticket gets the next free number on that day. Items in a project and flow steps that point at it follow the new ID.
  - The old ID is kept, so searching for it still finds the ticket. Dates in the future are refused. Time logs keep their own dates.
  - If the form has unsaved changes, save them first.

## Files

- `app/`: the React app (Vite, Tailwind, React Flow).
  - `app/src/lib/store/`: the storage, the same everywhere. `migrations.js` (the SQLite schema), `store.js` (map ↔ table rows, writing only changed rows), `folder.js` (the Data folder: writing the file, backups, the clash check, schema versions, opening a copied file), `import.js`, `drivers/wasm.js` (SQLite in the page), `folders/fsa.js` (web) and `folders/tauri.js` (apps).
  - `app/src/lib/platform/`: `web.js` (the web) and `native.js` (the apps) wire the storage and AI; `browser.js` only reads the old browser storage for the import.
- `src-tauri/`: the macOS and Windows shell. `data_folder.rs` (file commands confined to the Data folder), `ai.rs` (keychain or Credential Manager, provider allow-list).
- `maps/demo.*`: example data in the old file formats (used by the import and the tests). `data/demo.json`: the same example as a Data file.
- `scripts/`: tests. `scripts/lib/test-server.mjs` and `test-platform.js` stand in for the native core during browser end-to-end runs only.
- `docs/`: design notes, plans and decisions (`docs/adr/`).

### Flows

The Flows tab draws business flows as swimlanes: one lane per team, one box per step, and arrows for the hand-offs between teams. The text lives in `maps/<map>.flows.md` (for `work.md` that is `maps/work.flows.md`, not tracked by git; `maps/demo.flows.md` is the example). Click a step to edit it in a form (team, text, day, sheet, ticket, what it waits for), or use Add step, New flow and the move/delete buttons; Save writes the file. Drag a step to another lane or to another place in the order. With the editor open, each lane has buttons to rename it (or double-click its name), move it up or down, and remove it when empty; Add lane creates one. A lane named like a department on the map shows a Department tag. Edit as text is there too, but the form rewrites the text, so comments you add by hand are not kept.

    # Weekly payroll
    Every: Friday, then Monday           (optional text)
    Teams: Harvest, IT, Finance          (lane order, optional)
    1. Harvest | Check piece work | Fri
    2. IT | Top up | Fri | <- Harvest: Piece work ready
    3. Finance | Review OT | Mon | sheet: Payroll Summary | ticket: T20261116.001 | <- IT: Top up done
      Indented line = note for the step above

- `<- Team: message` means the step starts when that team sends the message; the arrow carries the message. `<- 2` (a number) means the step starts when step 2 itself is done, and a step can wait on several: `3. IT | Clean data | <- 1 | <- 2` draws an arrow from step 1 and another from step 2 into step 3 (add `: message` to either to label it). In the form, "+ Waits for a team or step" adds a row where you pick a team or an earlier step. A step with no `<-` follows the step before it; `<- start` says it has no arrow in and starts on its own.
- Editing arrows without typing: with the editor open, click an arrow (or its message label) to select it. The panel shows where it comes from (a team or an earlier step) and its message, and Delete arrow removes it. To draw a new one, drag from the dot on the right edge of a step onto another step: onto a later step it adds an arrow in, onto an earlier step it adds a dashed "sent back" arrow. Deleting a step's last arrow in marks it `<- start`, so it does not fall back to following the step before it. `-> 1: message` sends the work back: a dashed red arrow loops from that step to step 1 (use the step's number; in the form, "Sends back to" keeps the target when you reorder steps).
- `sheet:` must match a sheet or connected app on the map (shown as a chip, with its link). `ticket:` must be a ticket ID (shown with its status). A mismatch shows a warning under the diagram.
- Start another `# Flow name` for another flow; the drop-down switches between them.
