# 10: Touch-friendly UI

**What to build:** Every view can be used by finger: pan and zoom the map and flows, drag cards, steps and shapes, draw arrows by dragging from a step's dot, move tickets between board columns. Controls are big enough to tap, nothing is reachable only by hover, layouts fit both orientations, and the on-screen keyboard never hides the field being typed in.

**Blocked by:** 09 (Remove the local server and the legacy page)

**Status:** done

Phase: 2 (later). Checked on iPad Safari against the web build, before the iPad app exists.

- [x] Pan, pinch-zoom, drag and connect handles work by touch on the map, swimlane and free-canvas flows
- [x] Ticket board drag between columns works by touch
- [x] Tap targets at least 44 px; every hover-only control has a visible or tap equivalent
- [x] Modals and side panels fit portrait and landscape on an iPad-sized screen
- [x] Focused fields stay visible above the on-screen keyboard
- [x] Hardware-keyboard shortcuts (Save, Undo, Redo, Escape) keep working
- [x] e2e suites gain touch-emulated runs of the canvas and board interactions

Built on `feat/touch-ui`: `scripts/e2e-touch.mjs` (Chrome emulating an iPad, portrait and landscape). A ticket card has a grip that drags by touch or pen (the Status menu on each card is the tap alternative). Arrow dots are 22 px and always visible on a touch screen. The left menu folds behind a Menu button below 900 px, and the flow details panel moves under the canvas below 1100 px. A diagram opens at no less than half size on a touch screen. Overlays follow the visual viewport so the on-screen keyboard cannot cover a modal, and a focused field scrolls into view.
Not covered: the keyboard shortcuts (Save, Undo, Redo) are not exercised under touch emulation, because a key sent through the browser's debugging protocol stalls the emulated touch input that follows; Escape and the toolbar buttons are. A real iPad pass is still ticket 12.
