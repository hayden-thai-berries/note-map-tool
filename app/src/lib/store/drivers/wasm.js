/* The browser driver (ADR 0006): SQLite compiled to WebAssembly (@sqlite.org/sqlite-wasm). The database lives in memory and
 * folder.js writes its bytes to the Data folder, so no OPFS VFS and no Web Worker are needed: it runs on the main thread and the
 * calls are synchronous. Same interface as scripts/lib/node-sqlite-driver.mjs: { exec, all, run, bytes, close }. */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const norm = (params) => params.map((p) => (p === undefined ? null : p));

/* async because the WebAssembly module loads once; resolves to open(bytes | null) */
export async function wasmDriver() {
  const sqlite3 = await sqlite3InitModule();
  const { capi, wasm } = sqlite3;

  return function open(bytes = null) {
    const db = new sqlite3.oo1.DB(':memory:', 'c');
    if (bytes && bytes.byteLength) {
      const p = wasm.allocFromTypedArray(bytes);
      const rc = capi.sqlite3_deserialize(db.pointer, 'main', p, bytes.byteLength, bytes.byteLength,
        capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE);
      if (rc) { db.close(); throw new Error('That is not a readable SQLite database.'); }
    }
    db.exec('PRAGMA foreign_keys = ON');
    return {
      exec(sql) { db.exec(sql); },
      all(sql, params = []) { return db.exec({ sql, bind: norm(params), rowMode: 'object', returnValue: 'resultRows' }); },
      run(sql, params = []) { db.exec({ sql, bind: norm(params) }); return { changes: db.changes() }; },
      bytes() { return capi.sqlite3_js_db_export(db.pointer); },
      close() { if (db.isOpen()) db.close(); },
    };
  };
}
