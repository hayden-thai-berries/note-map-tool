# 08: AI in the macOS app

**What to build:** Generate and Ask AI work in the macOS app. The key lives in the macOS keychain and never reaches the page. AI settings let the user set the provider, key and optional model, test the key, and remove it. On first launch, an existing AI config file is imported into the keychain and then deleted.

**Blocked by:** 06 (AI logic moves to JavaScript), 07 (macOS app with a Map folder)

**Status:** ready-for-agent

Phase: 1 (macOS + Web). ADR 0003 and its update.

- [ ] Native `ai.status` returns only on/off and the provider name
- [ ] Native `ai.send` adds the key from the keychain and posts only to the configured provider's fixed address (Claude or DeepSeek); any other target is refused
- [ ] AI settings: set or change provider, key and model; Test makes one tiny call; Remove deletes the key from the keychain
- [ ] One-time import of an existing AI config file into the keychain, then the file is deleted; the user is told
- [ ] The panel still names the provider before anything is sent
- [ ] The key never appears in a command result, log or error message; Rust tests cover the allow-list and this rule with a fake provider
