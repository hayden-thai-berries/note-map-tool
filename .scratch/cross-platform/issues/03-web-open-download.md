# 03: Open and Download a Data file on the web

**What to build:** On the web, the user can bring a map in by opening a Data file from their device, and take a map out by downloading its Data file. An empty Map folder offers "New map" and "Open a Data file". A notice explains that maps kept in the browser live only in this browser.

**Blocked by:** 02 (Web version works with no server)

**Status:** ready-for-agent

Phase: 1 (macOS + Web).

- [ ] Open a Data file: it is validated (schemaVersion, upgraded in memory if older as today) and saved into browser storage; a name clash asks before replacing and takes a Snapshot first
- [ ] Download the current map as a Data file, identical to what is stored
- [ ] Empty Map folder shows "New map" and "Open a Data file"
- [ ] A one-line, dismissible notice that browser storage belongs to this browser only
- [ ] e2e: open a Data file, edit, save, download, and the downloaded file loads unchanged
