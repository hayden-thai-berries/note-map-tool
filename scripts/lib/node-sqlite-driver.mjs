// Test driver on node:sqlite (Node 24). Same interface as the browser and Tauri drivers (ADR 0006).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

export function openNode(bytes = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheets-map-'));
  const file = path.join(dir, 'db.sqlite');
  if (bytes) fs.writeFileSync(file, bytes);
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  const norm = (params) => params.map((p) => (p === undefined ? null : p));
  return {
    exec(sql) { db.exec(sql); },
    all(sql, params = []) { return db.prepare(sql).all(...norm(params)).map((r) => ({ ...r })); },
    run(sql, params = []) { return { changes: Number(db.prepare(sql).run(...norm(params)).changes) }; },
    bytes() {
      const out = path.join(dir, `out-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
      db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
      const buf = fs.readFileSync(out); fs.rmSync(out, { force: true });
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    },
    close() { try { db.close(); } catch { /* already closed */ } fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
