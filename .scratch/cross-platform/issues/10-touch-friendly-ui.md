# 10: Touch-friendly UI

**What to build:** Every view can be used by finger: pan and zoom the map and flows, drag cards, steps and shapes, draw arrows by dragging from a step's dot, move tickets between board columns. Controls are big enough to tap, nothing is reachable only by hover, layouts fit both orientations, and the on-screen keyboard never hides the field being typed in.

**Blocked by:** 09 (Remove the local server and the legacy page)

**Status:** ready-for-agent

Phase: 2 (later). Checked on iPad Safari against the web build, before the iPad app exists.

- [ ] Pan, pinch-zoom, drag and connect handles work by touch on the map, swimlane and free-canvas flows
- [ ] Ticket board drag between columns works by touch
- [ ] Tap targets at least 44 px; every hover-only control has a visible or tap equivalent
- [ ] Modals and side panels fit portrait and landscape on an iPad-sized screen
- [ ] Focused fields stay visible above the on-screen keyboard
- [ ] Hardware-keyboard shortcuts (Save, Undo, Redo, Escape) keep working
- [ ] e2e suites gain touch-emulated runs of the canvas and board interactions
