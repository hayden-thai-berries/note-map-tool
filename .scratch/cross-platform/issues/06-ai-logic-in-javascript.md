# 06: AI logic moves to JavaScript

**What to build:** Generate from a Brief and Ask AI behave exactly as before, but the page now builds the request (map context, user message, text limits) and checks the answer (parsing, validation against the map's Sheets, current flow). The server only adds the key, calls the configured provider and returns the raw answer. This makes the logic shared by every platform.

**Blocked by:** 01 (Platform interface)

**Status:** ready-for-agent

Phase: 1 (macOS + Web). ADR 0003 and its update.

- [ ] Prompt building and answer checks live in shared JavaScript, used through the Platform's `ai.send`
- [ ] The server's AI endpoint takes the built request, adds the key, calls only the configured provider (Claude or DeepSeek) and returns the raw answer; it never returns the key
- [ ] What is sent is unchanged: brief, draft, descriptions, the current flow, Sheet and App names, and nothing else
- [ ] The Python AI-flow test cases move to node tests using the same fake provider, with no network
- [ ] The AI e2e suites (setup, generate, chart, edit, edit on free canvas) pass unchanged
