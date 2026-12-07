/* The folder interface (see folder.js) over a FileSystemDirectoryHandle (File System Access API, or the OPFS root).
 * write() goes through createWritable(): Chrome writes to a swap file and commits on close(), so a write is atomic.
 * Paths are 'sheets-map.db' or 'backups/<name>.db'; the backups directory is created on first write. */
const split = (path) => { const i = path.lastIndexOf('/'); return i < 0 ? [null, path] : [path.slice(0, i), path.slice(i + 1)]; };
const missing = (e) => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');

export function fsaFolder(root) {
  async function dirOf(path, create = false) {
    const [dir, file] = split(path);
    if (!dir) return [root, file];
    try { return [await root.getDirectoryHandle(dir, { create }), file]; }
    catch (e) { if (missing(e)) return [null, file]; throw e; }
  }
  async function fileOf(path) {
    const [d, file] = await dirOf(path);
    if (!d) return null;
    try { return await (await d.getFileHandle(file)).getFile(); } catch (e) { if (missing(e)) return null; throw e; }
  }
  return {
    async read(path) { const f = await fileOf(path); return f ? new Uint8Array(await f.arrayBuffer()) : null; },
    async write(path, bytes) {
      const [d, file] = await dirOf(path, true);
      const w = await (await d.getFileHandle(file, { create: true })).createWritable();
      try { await w.write(bytes); await w.close(); } catch (e) { try { await w.abort(); } catch { /* already closed */ } throw e; }
    },
    async list(dir) {
      let d; try { d = dir ? await root.getDirectoryHandle(dir) : root; } catch (e) { if (missing(e)) return []; throw e; }
      const out = []; for await (const [name, h] of d.entries()) if (h.kind === 'file') out.push(name);
      return out.sort();
    },
    async remove(path) {
      const [d, file] = await dirOf(path);
      if (!d) return;
      try { await d.removeEntry(file); } catch (e) { if (!missing(e)) throw e; }
    },
    async modified(path) { const f = await fileOf(path); return f ? f.lastModified : null; },
  };
}
