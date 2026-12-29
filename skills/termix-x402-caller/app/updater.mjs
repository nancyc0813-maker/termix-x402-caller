// Updates come only from this project's GitHub page and only when the author's key signed the list.
// The list names every file with its SHA-256. Nothing is installed until the user presses "update".
// "min" in the signed list is the oldest version that may still pay. An older one keeps its records and keys, but asks for the update first.
import { createHash, createPublicKey, verify } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { restore, writeWhole } from "./boot.mjs";

const RAW = "https://raw.githubusercontent.com/nancyc0813-maker/termix-x402-caller/main/", SKILL = "skills/termix-x402-caller/";
// the author's main key and spare key
export const KEYS = ["MCowBQYDK2VwAyEAN5SV7qdAQik4Fc15f0g85RsZnrCG4ma6HeH+1shr9I0=", "MCowBQYDK2VwAyEAWzVrU2qqhtjOHYRkGqWq7hcvE5HY/RCEUZLw8V9nXaI="];
const FILE = /^(package\.json|SKILL\.md|scripts\/x402\.mjs|app\/[\w-]+\.(mjs|cjs|js|html|css|json|ico)|app\/fonts\/[\w-]+\.(woff2|txt))$/;
const sha = (b) => createHash("sha256").update(b).digest("hex");
export const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

// The signed text is the list itself, byte for byte. "app" keeps a list signed for another of the author's tools out.
export function readList(text, keys = KEYS) {
  const { list, sig } = JSON.parse(text); if (typeof list !== "string" || typeof sig !== "string") throw new Error("not an update list");
  if (!keys.some((k) => verify(null, Buffer.from(list), createPublicKey({ key: Buffer.from(k, "base64"), format: "der", type: "spki" }), Buffer.from(sig, "base64")))) throw new Error("the update is not signed by the author");
  const m = JSON.parse(list); if (m.app !== "termix-x402" || !/^\d+\.\d+\.\d+$/.test(m.version) || !/^\d+$/.test(m.electron) || (m.min !== undefined && (!/^\d+\.\d+\.\d+$/.test(m.min) || newer(m.min, m.version))) || !Array.isArray(m.files) || !m.files.length) throw new Error("not a list for this tool");
  for (const f of m.files) if (!FILE.test(f.path) || !/^[0-9a-f]{64}$/.test(f.sha256) || !(f.size > 0 && f.size < 5e6)) throw new Error(`file not allowed: ${f.path}`);
  return m;
}
export function makeUpdater({ root, keys = KEYS, fetch: get = fetch, electron = process.versions.electron?.split(".")[0] }) {
  const ROOT = resolve(root), version = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version, installed = existsSync(join(ROOT, "installed")); let found = null, applying = false, asked = 0, tried = 0, looking = null;
  const take = async (path, ms) => { const r = await get(RAW + path, { cache: "no-store", signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
  const facts = (m) => ({ latest: m.version, reinstall: m.electron !== electron, ...(m.min && newer(m.min, version) ? { must: true } : {}) });
  const look = async (ms) => {
    if (!installed) return { status: "ok", version }; // a copy that was not installed (a git folder) is left alone
    tried = Date.now(); try { const m = readList((await take(`update.json?t=${Date.now()}`, ms)).toString("utf8"), keys); asked = Date.now(); if (!newer(m.version, version)) return { status: "ok", version }; if (!found || !newer(found.version, m.version)) found = m; return { status: "ok", version, ...facts(found) }; }
    catch (e) { return { status: "ok", version, problem: e.message }; }
  };
  const api = {
    page: "https://github.com/nancyc0813-maker/termix-x402-caller",
    // before a price check or a payment: the answer to give instead when this version is too old, else null. Without an answer from GitHub nothing is held back.
    async gate() { if (installed && (looking || (Date.now() - asked > 600_000 && Date.now() - tried > 30_000))) await Promise.race([api.check(6_000), new Promise((d) => setTimeout(d, 6_000).unref?.())]); const f = found && facts(found); return f?.must ? { status: "stopped", code: "must_update", ...f } : null; },
    check(ms = 15_000) { return (looking ||= look(ms).finally(() => { looking = null; })); },
    async apply() {
      if (!installed || !found || applying || found.electron !== electron) throw new Error("no update to install"); applying = true;
      const stage = join(ROOT, ".update"), old = join(ROOT, ".old"), journal = join(old, "journal.json");
      try {
        restore(ROOT); mkdirSync(stage); mkdirSync(old); const todo = [];
        // package.json last: it holds the version, so "already updated" is only true when all the others are in place
        for (const f of [...found.files].sort((a, b) => (a.path === "package.json") - (b.path === "package.json"))) {
          const to = resolve(ROOT, f.path); if (!to.startsWith(ROOT + sep)) throw new Error(`file not allowed: ${f.path}`); if (existsSync(to) && sha(readFileSync(to)) === f.sha256) continue;
          const b = await take(`${SKILL}${f.path}?v=${f.sha256}`, 60_000); if (b.length !== f.size || sha(b) !== f.sha256) throw new Error(`checksum differs: ${f.path}`);
          const from = join(stage, String(todo.length)); writeWhole(from, b); const had = existsSync(to), back = had ? String(todo.length) : null; if (had) writeWhole(join(old, back), readFileSync(to)); todo.push({ path: f.path, from, to, back });
        }
        // Everything is here, checked and copied. From the journal on, a cut leaves enough behind for restore() at the next start.
        writeWhole(`${journal}.part`, JSON.stringify({ files: todo.map(({ path, back }) => ({ path, back })) })); renameSync(`${journal}.part`, journal);
        try { for (const x of todo) { mkdirSync(dirname(x.to), { recursive: true }); renameSync(x.from, x.to); } } catch (e) { restore(ROOT); throw e; }
        rmSync(journal); rmSync(old, { recursive: true, force: true }); return { version: found.version, changed: todo.length };
      } finally { applying = false; rmSync(stage, { recursive: true, force: true }); }
    },
  };
  return api;
}
