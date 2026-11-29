/* TEST INFRASTRUCTURE ONLY: signed-in supabase-js clients against the LOCAL Supabase (`supabase start`).
 * The local service_role key is read at runtime from `supabase status -o json`; nothing is stored or committed.
 * Users are throwaway: admin-created, enrolled in TOTP with a code computed in-process (otpauth), removed again by cleanup(). */
import { execFileSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'; import path from 'node:path';
import crypto from 'node:crypto';
const root = path.join(import.meta.dirname, '../..');
let env, supa, otp;
const NOT_RUNNING = 'Local Supabase is not running: run `supabase start`';

async function init() {
  if (env) return;
  try { env = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString()); } catch { throw new Error(NOT_RUNNING); }
  if (!env.API_URL || !env.ANON_KEY || !env.SERVICE_ROLE_KEY) throw new Error(NOT_RUNNING);
  try { const r = await fetch(env.API_URL + '/auth/v1/health', { headers: { apikey: env.ANON_KEY } }); if (!r.ok) throw 0; } catch { env = null; throw new Error(NOT_RUNNING); }
  supa = await import(pathToFileURL(createRequire(path.join(root, 'app/package.json')).resolve('@supabase/supabase-js')).href);
  otp = await import('otpauth');
}
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const created = [];
const admin = async () => { await init(); return supa.createClient(env.API_URL, env.SERVICE_ROLE_KEY, opts); };
const anon = async () => { await init(); return supa.createClient(env.API_URL, env.ANON_KEY, opts); };
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

/* a client with no session at all */
export const noSession = anon;

/* a new user; returns { client (aal1 session), id, email, password } */
export async function newUser() {
  const a = await admin(), email = `t-${crypto.randomUUID()}@example.test`, password = crypto.randomBytes(12).toString('hex');
  const u = ok(await a.auth.admin.createUser({ email, password, email_confirm: true })).user;
  created.push(u.id);
  const client = await anon();
  ok(await client.auth.signInWithPassword({ email, password }));
  return { client, id: u.id, email, password };
}

/* enrol TOTP and verify a code we compute here: the session of `user.client` becomes aal2 */
export async function raise(user) {
  const { client } = user;
  const f = ok(await client.auth.mfa.enroll({ factorType: 'totp' }));
  const code = new otp.TOTP({ secret: otp.Secret.fromBase32(f.totp.secret), digits: 6, period: 30, algorithm: 'SHA1' }).generate();
  ok(await client.auth.mfa.challengeAndVerify({ factorId: f.id, code }));
  return user;
}
export const aal2User = async () => raise(await newUser());
export const aal1User = newUser;

export async function cleanup() {
  if (!env) return;
  const a = await admin();
  for (const id of created.splice(0)) await a.auth.admin.deleteUser(id).catch(() => {});   // maps and snapshots go with the user
}
