// An update that is cut off at any moment leaves the old version or the new one, never a mixture.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { t } from "./helper.mjs";
import { cleanEnv, restore } from "../skills/termix-x402-caller/app/boot.mjs";
import { readList } from "../skills/termix-x402-caller/app/updater.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url)), SKILL = join(REPO, "skills/termix-x402-caller"), APP = join(SKILL, "app");
const pair = generateKeyPairSync("ed25519"), pub = pair.publicKey.export({ type: "spki", format: "der" }).toString("base64"), sha = (b) => createHash("sha256").update(b).digest("hex");
const signed = (m) => { const list = JSON.stringify(m); return JSON.stringify({ list, sig: sign(null, Buffer.from(list), pair.privateKey).toString("base64") }); };
const OLD = { "package.json": '{"version":"1.0.0"}', "app/ui.js": "old", "scripts/x402.mjs": "old" }, NEW = { "package.json": '{"version":"1.1.0"}', "app/extra.js": "more", "app/ui.js": "new", "scripts/x402.mjs": "new" };
const put = (root, o) => { for (const [k, v] of Object.entries(o)) { mkdirSync(join(root, k, ".."), { recursive: true }); writeFileSync(join(root, k), v); } };
const look = (root) => Object.fromEntries(Object.keys(NEW).filter((k) => existsSync(join(root, k))).map((k) => [k, readFileSync(join(root, k), "utf8")]));
// installs the update in a process of its own, which is killed right before its n-th change to a file
function cut(n) {
  const root = join(t.home, `cut${n}`); put(root, { ...OLD, installed: "1" }); const files = Object.entries(NEW).map(([path, x]) => ({ path, sha256: sha(x), size: x.length }));
  const code = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module"; let left = ${n};
    for (const k of ["renameSync", "rmSync", "openSync"]) { const real = fs[k]; fs[k] = (...a) => { if (left-- === 0) process.exit(9); return real(...a); }; } syncBuiltinESMExports();
    const { makeUpdater } = await import(${JSON.stringify(pathToFileURL(join(APP, "updater.mjs")).href)}); const NEW = ${JSON.stringify({ ...NEW, "update.json": signed({ app: "termix-x402", version: "1.1.0", electron: "45", files }) })};
    const u = makeUpdater({ root: ${JSON.stringify(root)}, keys: [${JSON.stringify(pub)}], electron: "45", fetch: async (url) => new Response(NEW[Object.keys(NEW).find((k) => new URL(url).pathname.endsWith("/" + k))]) }); await u.check(); await u.apply();`;
  return { root, done: spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }) };
}
test("cut off at every single step: the next start has one whole version", () => {
  let old = 0, fresh = 0, n = 0;
  for (; ; n++) {
    const { root, done } = cut(n); assert.ok([0, 9].includes(done.status), done.stderr); restore(root); const now = look(root);
    if (now["package.json"] === NEW["package.json"]) { assert.deepEqual(now, NEW, `step ${n}`); fresh++; } else { assert.deepEqual(now, OLD, `step ${n}`); old++; }
    assert.deepEqual(readdirSync(root).filter((f) => f.startsWith(".")), [], `step ${n}`); if (done.status === 0) break;
  }
  assert.ok(old > 8 && fresh > 1, `${old} ${fresh}`);
});
test("package.json is replaced last", () => { for (let n = 0; ; n++) { const { root, done } = cut(n), now = look(root); if (now["package.json"] === NEW["package.json"]) assert.deepEqual(now, NEW, `step ${n}`); if (done.status === 0) break; } });
test("putting back can itself be cut off, and is then done again", () => {
  const root = join(t.home, "again"), back = join(root, ".old"); put(root, NEW); put(back, { 0: OLD["app/ui.js"], 1: OLD["package.json"], 2: OLD["scripts/x402.mjs"], "journal.json": JSON.stringify({ files: [{ path: "app/ui.js", back: "0" }, { path: "app/extra.js", back: null }, { path: "scripts/x402.mjs", back: "2" }, { path: "package.json", back: "1" }] }) });
  for (let n = 0; ; n++) {
    const code = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module"; let left = ${n}; for (const k of ["renameSync", "rmSync", "openSync"]) { const real = fs[k]; fs[k] = (...a) => { if (left-- === 0) process.exit(9); return real(...a); }; } syncBuiltinESMExports(); (await import(${JSON.stringify(pathToFileURL(join(APP, "boot.mjs")).href)})).restore(${JSON.stringify(root)});`;
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8" }); if (r.status === 0) break; assert.equal(r.status, 9, r.stderr); if (!existsSync(join(back, "journal.json"))) assert.deepEqual(look(root), OLD);
  }
  assert.deepEqual(look(root), OLD); assert.ok(!existsSync(back)); assert.equal(restore(root), false);
});
test("a journal that names a file outside the program changes nothing", () => { const root = join(t.home, "out"); put(root, { ...OLD, ".old/journal.json": '{"files":[{"path":"../x.js","back":null}]}' }); put(t.home, { "x.js": "mine" }); assert.throws(() => restore(root)); assert.equal(readFileSync(join(t.home, "x.js"), "utf8"), "mine"); });
test("test variables count only in a test build, and no update can make one", () => {
  const root = join(t.home, "env"); mkdirSync(root); const env = () => ({ X402_HOME: "a", x402_baw: "b", X402_TEST: "1", X402_TEST_ORIGIN: "c", X402_HIDDEN: "1", PATH: "p", HTTPS_PROXY: "q" });
  assert.deepEqual(cleanEnv(env(), root), { PATH: "p", HTTPS_PROXY: "q" }); writeFileSync(join(root, "test-build"), ""); assert.deepEqual(cleanEnv(env(), root), env());
  assert.throws(() => readList(signed({ app: "termix-x402", version: "9.0.0", electron: "45", files: [{ path: "test-build", sha256: "a".repeat(64), size: 1 }] }), [pub]), /not allowed/);
  assert.ok(!existsSync(join(SKILL, "test-build"))); for (const f of ["install.ps1", "install.cmd", "install.sh"]) assert.ok(!readFileSync(join(REPO, f), "utf8").includes("test-build"), f);
});
test("one version number everywhere", () => { const v = (f) => JSON.parse(readFileSync(join(REPO, f), "utf8")).version; assert.equal(v(".claude-plugin/plugin.json"), v("skills/termix-x402-caller/package.json")); });
