# Spec: Cloud storage on Supabase

Status: needs-triage

Decisions: ADR 0005 (relational Postgres on Supabase), the update to ADR 0003 (AI keys in Vault behind an Edge Function). Schema, architecture and build order: `docs/PLAN-cloud-storage.md`.

## Problem Statement

Each device keeps its own maps. A map edited on the Mac is not on the iPad or in the browser, and AI only works where a key was pasted into that device's keychain. I want one set of maps I can open anywhere, still usable offline, private to me, and stored in a proper relational schema I can later build exports and reports on.

## Solution

Maps are stored in Supabase Postgres as 16 relational tables. Every device keeps a local copy, saves there first and pushes when online. If another device saved first, I choose: open theirs, keep mine or save a copy. I sign in with an emailed code plus an authenticator-app code. AI works on every platform through one Supabase Edge Function; I set and change the Claude or DeepSeek key in AI settings and it is stored encrypted in Vault. The web build is a static SPA on Vercel.

## Out of scope

- Sharing maps with other people, roles, live co-editing.
- End-to-end encryption of map data.
- SSR, Vercel Functions, scheduled jobs.
- The handover / manual-process export itself (the schema is designed for it).
- Two-factor on the Supabase and Vercel dashboard accounts (the owner's choice).
