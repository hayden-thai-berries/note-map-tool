# Sheets Ecosystem Map

A map of an organisation's spreadsheets: which Department owns which Sheets, how data flows between them, and the work (Tickets, Flows) that surrounds them.

## Language

**Department**:
A named group on the map that owns Sheets, split into Functions, with a description and Members. A Department is a Team that also appears on the map.
_Avoid_: Column, group

**Function**:
One thing a Department does (a process), grouping the Sheets used for it, with an optional description (the yellow block on the map). Stored as a `section` in the Data file.
_Avoid_: Section (in the app), Procedure, note card

**Member**:
A person in a Department, with a role and an optional email. The Owner of a Sheet is chosen from them but stored as plain text.
_Avoid_: User, employee

**Card**:
Anything drawn on the map that can be selected and linked: a Sheet or an App.
_Avoid_: Node, box

**Sheet**:
A spreadsheet or other file that belongs to one Department (its owning Department) and one Function, with an owner, a criticality, an optional type (Google Sheet by default, or Doc, Excel, PDF, Other) and documentation links. Its current tickets are the open Tickets whose Target it is; they are never stored on it.
_Avoid_: Spreadsheet, doc

**Used by**:
The other Departments that work in a Sheet or App without owning it. A hand-kept list on the Sheet, shown as a "Used by" row on its card; it is not worked out from Links and does not move Tickets or counts away from the owning Department.
_Avoid_: Shared, co-owner, secondary department

**App**:
A connected system that is not a Sheet, such as a CRM or Slack, and belongs to no Department.
_Avoid_: Tool, integration, connected app

**Link**:
A directed data flow from one Card to another, with a method such as IMPORTRANGE.
_Avoid_: Connection, arrow, dependency

**Automatic / Manual**:
Whether a Link moves data on its own or a person copies it by hand.
_Avoid_: Auto, scripted

**Team**:
Whoever performs a step in a Flow. It may or may not be a Department.
_Avoid_: Lane, group

**Hand-off**:
Work passing from one Team to another inside a Flow. It is not a Link.
_Avoid_: Link, connection

**Brief**:
The text a person writes about a Flow for AI to work from: what the process is for, who is involved and what goes wrong today. An optional rough **draft** of the steps can go with it. Both are saved on the Flow and can be edited and used again.
_Avoid_: Prompt, description (a Department or Function has a description)

**Layout**:
How a Flow is drawn. A **swimlane** Flow has a lane per Team; a **free canvas** Flow is boxes placed by hand, with no lanes. A swimlane can become a free canvas, never the other way.
_Avoid_: View, mode

**Entity box**:
A box on a free canvas with a name and description lines, and optionally a Sheet it stands for. A relationship between two is a labelled arrow.
_Avoid_: Table, class

**Target**:
The Card or Department a Ticket is about.
_Avoid_: Linked to

**Time block**:
A stretch of time logged against one Ticket: a date, a start and end time in 15-minute steps, and an optional note. Older logs with only hours have no times and show "no times".
_Avoid_: Time entry, time log

**Timesheet**:
The week view of the Tickets tab (Monday to Sunday) that lists each day's Time blocks in time order, against the Daily target.
_Avoid_: Time report, calendar

**Daily target**:
The hours to log each day, set in the gear menu (7 hours and Monday to Friday by default). It is kept in the browser or app, not in the map.
_Avoid_: Quota, goal

**Creation date**:
The date a Ticket was created, which is the date part of its ID (`T20261208.001` was created on 8 Dec 2026). Changing it gives the Ticket the next free number on that day, and the old ID is kept so searching for it still finds the Ticket.
_Avoid_: Created on, date

## Storage

**Entry**:
One item the app keeps: a Sheet, App, Link, Ticket, Flow or Flow step. When someone says "my records", they mean Entries.
_Avoid_: Record, row, item

**Database file**:
`sheets-map.db`: the one SQLite file that holds every map's Entries in tables. It is the only copy; the app is its only editor. Copying it is how maps move to another computer.
_Avoid_: Data file, store, backup

**Data folder**:
The folder the user picks on each computer that holds the Database file and its `backups/`. The web build and the apps use the same kind. (It replaced the **Map folder**, which held one Data file per map.)
_Avoid_: Map folder, workspace, library, vault

**Data file**:
One map's Entries as a `.json` file, for Open / Download / Export of a single map and for importing maps from before the Database file. Never where maps are kept.
_Avoid_: Record, database, document

**Snapshot**:
A dated copy of the Database file in `backups/`, taken before a save changes it: on the first save of a session, then at most every 10 minutes, and always before a replace or an Overwrite. The newest 20 are kept. Restoring one puts back one map as it was.
_Avoid_: Backup, version

**Base hash**:
The fingerprint of a map as the page loaded it. A save sends it back; if the map has changed since, the save is refused.
_Avoid_: ETag, version number

**Removed**:
An Entry the user deleted. It stays restorable until the user purges it.
_Avoid_: Trash, archived, soft-deleted

**Export**:
A document generated from the Entries for people to read or share, such as a Markdown map document, a ticket report or a flow document. An Export is never edited and never read back.
_Avoid_: Report, download
