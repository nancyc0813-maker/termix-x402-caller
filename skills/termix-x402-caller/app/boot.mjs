// Runs before every other file of the program, so it needs nothing but Node. Keep the names restore and cleanEnv: an older or newer
// main.mjs may call them.
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

// The variables that the tests use have no meaning in an installed copy. No installer and no update makes the file "test-build".
export function cleanEnv(env, root) { if (!existsSync(join(root, "test-build"))) for (const k of Object.keys(env)) if (/^X402_/i.test(k)) delete env[k]; return env; }

// Written to the disk, not only handed to Windows: a power cut right after it leaves a whole file.
export function writeWhole(path, bytes) { const f = openSync(path, "w"); try { writeFileSync(f, bytes); fsyncSync(f); } finally { closeSync(f); } }
export function putFile(bytes, to) { mkdirSync(dirname(to), { recursive: true }); writeWhole(`${to}.part`, bytes); renameSync(`${to}.part`, to); }

// An update that was cut off left ".old/journal.json" behind: the list of what it was replacing. Everything goes back to the version
// before it. The journal is removed last, so being cut off here only means that the same thing is done again at the next start.
export function restore(root) {
  const ROOT = resolve(root), old = join(ROOT, ".old"), journal = join(old, "journal.json"); let list = null;
  if (existsSync(journal)) {
    list = JSON.parse(readFileSync(journal, "utf8")).files;
    const todo = list.map(({ path, back }) => { const to = resolve(ROOT, path); if (!to.startsWith(ROOT + sep) || (back !== null && !/^\d+$/.test(back))) throw new Error(`journal: ${path}`); return { to, bytes: back === null ? null : readFileSync(join(old, back)) }; });
    for (const { to, bytes } of todo) if (bytes) putFile(bytes, to); else rmSync(to, { force: true });
    rmSync(journal);
  }
  for (const d of [old, join(ROOT, ".update")]) rmSync(d, { recursive: true, force: true });
  return list !== null;
}
