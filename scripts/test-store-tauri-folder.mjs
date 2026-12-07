// Ticket 07: the Tauri folder adapter speaks the wire protocol of src-tauri/src/data_folder.rs.
// A fake invoke stands in for the Rust core. Run: node --test scripts/test-store-tauri-folder.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib } from './lib/store-fixtures.mjs';
const { tauriFolder } = await lib('store/folders/tauri.js');

function fakeCore() {
  const files = new Map(), calls = [];
  const invoke = async (cmd, args, options) => {
    calls.push({ cmd, args, options });
    switch (cmd) {
      case 'folder_read': { const b = files.get(args.path); const out = new Uint8Array((b ? b.length : 0) + 1); out[0] = b ? 1 : 0; if (b) out.set(b, 1); return out.buffer; }
      case 'folder_write': files.set(options.headers['x-path'], new Uint8Array(args)); return null;
      case 'folder_list': return [...files.keys()].filter((k) => k.startsWith(args.dir + '/')).map((k) => k.slice(args.dir.length + 1)).sort();
      case 'folder_remove': files.delete(args.path); return null;
      case 'folder_modified': return files.has(args.path) ? 1234.5 : null;
      default: throw new Error('unknown ' + cmd);
    }
  };
  return { invoke, files, calls };
}

test('read answers bytes, or null for a missing file; an empty file is not missing', async () => {
  const core = fakeCore(), f = tauriFolder(core.invoke);
  assert.equal(await f.read('sheets-map.db'), null);
  await f.write('sheets-map.db', new Uint8Array([1, 2, 3]));
  assert.deepEqual([...(await f.read('sheets-map.db'))], [1, 2, 3]);
  await f.write('backups/a.db', new Uint8Array());
  assert.equal((await f.read('backups/a.db')).length, 0);
});

test('write sends the bytes raw with the path in a header; list, remove and modified pass plain arguments', async () => {
  const core = fakeCore(), f = tauriFolder(core.invoke), bytes = new Uint8Array([9]);
  await f.write('backups/x.db', bytes);
  assert.equal(core.calls[0].args, bytes);
  assert.deepEqual(core.calls[0].options, { headers: { 'x-path': 'backups/x.db' } });
  assert.deepEqual(await f.list('backups'), ['x.db']);
  assert.equal(await f.modified('backups/x.db'), 1234.5);
  await f.remove('backups/x.db');
  assert.equal(await f.modified('backups/x.db'), null);
  assert.deepEqual(await f.list('backups'), []);
});
