/* The folder interface (see folder.js) over the desktop app's Rust commands (src-tauri/src/data_folder.rs).
 * `invoke(cmd, args, options)` is Tauri's core.invoke. Bytes cross raw, never as JSON: a write sends the bytes as the body with the path in
 * the `x-path` header; a read answers an ArrayBuffer whose first byte says 0 = no such file, 1 = the bytes follow.
 * Paths are the same as for fsa.js ('sheets-map.db', 'backups/<name>.db'); the Rust side refuses anything else. */
export function tauriFolder(invoke) {
  return {
    async read(path) {
      const r = new Uint8Array(await invoke('folder_read', { path }));
      return r[0] === 1 ? r.subarray(1) : null;
    },
    async write(path, bytes) { await invoke('folder_write', bytes, { headers: { 'x-path': path } }); },
    list: (dir) => invoke('folder_list', { dir }),
    async remove(path) { await invoke('folder_remove', { path }); },
    modified: async (path) => (await invoke('folder_modified', { path })) ?? null,
  };
}
