// The part between the window and the payment script: getting the wallet program, and results that are looked up again.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BAW, buy, run, t } from "./helper.mjs";
import { makeEngine } from "../skills/termix-x402-caller/app/engine.mjs";

const PART = "node_modules/@binance/agentic-wallet", h = (...p) => join(t.home, "h", ...p), codeOf = (r) => /pay ([0-9a-f]{8})/.exec(r.next)[1];
const TAR = process.platform === "win32" ? join(process.env.SystemRoot, "System32/tar.exe") : "/usr/bin/tar";
// a wallet program for these tests: one small package, or several, as npm packs them
function pack(version, extra = {}) {
  const dir = join(t.home, `pack-${version}`, "package"); mkdirSync(join(dir, "dist"), { recursive: true }); copyFileSync(BAW, join(dir, "dist/index.js")); writeFileSync(join(dir, "package.json"), JSON.stringify({ version, type: "module" }));
  const r = spawnSync(TAR, ["-czf", "p.tgz", "package"], { cwd: join(dir, "..") }); assert.equal(r.status, 0, String(r.stderr)); const bytes = readFileSync(join(dir, "../p.tgz")), integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
  return { bytes, lock: { [PART]: { version, resolved: "https://registry.npmjs.org/w.tgz", integrity }, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { version: "1.0.0", resolved: `https://registry.npmjs.org/${v}`, integrity }])) } };
}
const have = (version, home = h()) => { const d = join(home, "wallet", PART); mkdirSync(join(d, "dist"), { recursive: true }); copyFileSync(BAW, join(d, "dist/index.js")); writeFileSync(join(d, "package.json"), JSON.stringify({ version, type: "module" })); };
const engine = (o = {}, more = {}) => { const env = { ...process.env, X402_TEST: "1", X402_TEST_ORIGIN: t.base, X402_HOME: h(), FAKE_WALLET: "ok", FAKE_STORE: join(t.home, "wallet.json"), ...more }; delete env.X402_BAW; for (const k of Object.keys(env)) if (/^path$/i.test(k)) env[k] = ""; return makeEngine({ open() {}, env, ...o }); };
const versionIn = (home = h()) => JSON.parse(readFileSync(join(home, "wallet", PART, "package.json"), "utf8")).version;

test("an older wallet program is replaced before the next price check, a current one is kept", async () => {
  have("1.0.0"); const p = pack("2.0.0"); let asked = 0; const e = engine({ lock: p.lock, fetch: async () => { asked++; return new Response(p.bytes); } });
  assert.equal((await e.call("wallet")).code, "wallet_missing"); assert.equal((await e.call("quote", { what: "official" })).status, "wallet-needed"); assert.equal((await e.call("install")).status, "ok"); assert.equal(versionIn(), "2.0.0");
  assert.equal((await e.call("wallet")).wallet, "CONNECTED"); assert.equal((await e.call("quote", { what: "official" })).status, "confirm-required"); assert.equal(asked, 1); assert.ok(!existsSync(h("wallet.old")) && !existsSync(h("wallet.new")));
});
test("Binance refuses the version: said so when it is the newest one, else the tool gets its own", async () => {
  have("2.0.0"); const p = pack("2.0.0"); const e = engine({ lock: p.lock }, { FAKE_WALLET: "tooold" }); for (const [n, i] of [["wallet"], ["connect"], ["quote", { what: "official" }]]) { const r = await e.call(n, i); assert.equal(r.code, "wallet_outdated", `${n} ${JSON.stringify(r)}`); assert.equal(r.status, "refused"); }
  // a program that the user installed with npm, too old
  const npm = join(t.home, "npm"), at = join(npm, PART, "dist"); mkdirSync(at, { recursive: true }); copyFileSync(BAW, join(at, "index.js")); writeFileSync(join(npm, PART, "package.json"), '{"type":"module"}'); writeFileSync(join(npm, "baw.cmd"), "");
  const e2 = makeEngine({ open() {}, lock: p.lock, fetch: async () => new Response(p.bytes), env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|x402_.*)$/i.test(k))), PATH: npm, X402_TEST: "1", X402_TEST_ORIGIN: t.base, X402_HOME: join(t.home, "h2"), FAKE_WALLET: "tooold", FAKE_STORE: join(t.home, "wallet.json") } });
  assert.equal((await e2.call("wallet")).code, "wallet_missing"); assert.equal((await e2.call("quote", { what: "1" })).status, "wallet-needed"); assert.equal((await e2.call("install")).status, "ok"); assert.equal((await e2.call("wallet")).code, "wallet_outdated");
});
test("the wallet program is not replaced during a payment, and nothing is paid while it is replaced", async () => {
  have("2.0.0"); const p = pack("2.0.0"); let go; const e = engine({ lock: p.lock, fetch: async () => { await new Promise((d) => (go = d)); return new Response(p.bytes); } });
  const q = codeOf(await e.call("quote", { what: "official" })), q2 = codeOf(await e.call("quote", { what: "official" })); t.m.wait = 800; const paying = e.call("pay", { code: q }); assert.equal((await e.call("install")).code, "busy"); assert.equal((await paying).status, "paid");
  const i = e.call("install"); while (!go) await new Promise((d) => setTimeout(d, 5)); assert.equal((await e.call("pay", { code: q2 })).code, "busy"); go(); assert.equal((await i).status, "ok"); assert.equal(t.paid.length, 1);
});
test("pressed twice, it is fetched once", async () => { const p = pack("2.0.0"); let asked = 0; const e = engine({ lock: p.lock, fetch: async () => { asked++; await new Promise((d) => setTimeout(d, 100)); return new Response(p.bytes); } }); const r = await Promise.all([e.call("install"), e.call("install")]); assert.deepEqual(r.map((x) => x.status), ["ok", "ok"]); assert.equal(asked, 1); });
test("one failed part stops the others before the folder is cleared; the old program stays; the next try works", async () => {
  have("1.0.0"); const more = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`node_modules/p${i}`, i === 3 ? "bad.tgz" : `p${i}.tgz`])), p = pack("2.0.0", more); let bad = true, asked = 0, open = 0, late = 0, ended = false;
  const e = engine({ lock: p.lock, fetch: async (url, { signal }) => { if (ended) late++; asked++; open++; try { await new Promise((ok, no) => { const w = setTimeout(ok, bad && /bad/.test(url) ? 10 : 150); signal.addEventListener("abort", () => { clearTimeout(w); setTimeout(no, 80, new Error("aborted")); }); }); } finally { open--; } return new Response(bad && /bad/.test(url) ? "x" : p.bytes); } });
  const r = await e.call("install"); ended = true; assert.equal(r.status, "stopped"); assert.equal(r.code, "install_failed"); assert.equal(open, 0); assert.ok(asked < 20, `${asked} of 60`); assert.ok(!existsSync(h("wallet.new"))); assert.equal(versionIn(), "1.0.0"); await new Promise((d) => setTimeout(d, 300)); assert.equal(late, 0); assert.ok(!existsSync(h("wallet.new")));
  bad = ended = false; assert.equal((await e.call("install")).status, "ok"); assert.equal(versionIn(), "2.0.0");
});
test("folders with Chinese, Korean and Vietnamese names", async () => { const home = join(t.home, "东 한 ễ é [1]"), p = pack("2.0.0"), e = engine({ lock: p.lock, fetch: async () => new Response(p.bytes) }, { X402_HOME: home }), r = await e.call("install"); assert.equal(r.status, "ok", r.message); assert.equal(versionIn(home), "2.0.0"); assert.equal((await e.call("wallet")).wallet, "CONNECTED"); });
test("a paid result can be looked at again; long ones are cut, others are not given", async () => {
  t.m.answer = { package: { version: "9" }, findings: Array.from({ length: 130 }, (_, i) => ({ file: `f${i}`, why: "x".repeat(300) })) }; t.m.verdict = "malicious"; const a = await buy(["check"]); assert.equal(a.answer, undefined); // too long for the direct answer
  const e = engine({}), r = await e.call("result", { id: a.paymentId }); assert.equal(r.status, "ok"); assert.equal(r.verdict, "malicious"); assert.equal(r.answer.findings.length, 100); assert.equal(r.more, 30); assert.equal(r.paid, "0.003 USD1"); assert.match(r.explorer, /^https:\/\/bscscan\.com\/tx\/0x/); assert.equal(r.answer.package.version, "9");
  t.m.answer = {}; t.m.verdict = "clean"; const b = await buy(["check"]); assert.equal((await e.call("result", { id: b.paymentId })).more, 0);
  const pass = await buy(["buy", "1"]); assert.equal((await e.call("result", { id: pass.paymentId })).code, "no_result"); // holds a key
  for (const id of ["deadbeef", "constructor", "../state"]) assert.ok(["no_result", "bad_input"].includes((await e.call("result", { id })).code), id);
  const s = JSON.parse(readFileSync(h("state.json"), "utf8")); s.payments[1].savedIn = join(t.home, "secret.json"); writeFileSync(join(t.home, "secret.json"), '{"verdict":"clean","secret":1}'); writeFileSync(h("results", `${b.paymentId}.json`), '{"verdict":"constructor"}'); writeFileSync(h("state.json"), JSON.stringify(s)); assert.equal((await e.call("result", { id: b.paymentId })).code, "no_result");
  writeFileSync(h("state.json"), "{"); assert.equal((await e.call("result", { id: a.paymentId })).code, "no_result"); assert.equal((await run(["list"])).code, "records_unreadable");
});
test("only known addresses open in the browser, whole and unchanged", async () => {
  const opened = [], e = engine({ open: (u) => opened.push(u) }), id = "a".repeat(43), page = "https://termix-x402.nancy-c0813.workers.dev/";
  const good = [`${page}?s=${id}&w=okx`, `${page}?s=${id}&w=bitget`, "https://web3.okx.com/download", "https://web3.bitget.com/en/wallet-download", "https://bscscan.com/tx/0x1"]; for (const url of good) assert.equal((await e.call("open", { url })).status, "ok", url); assert.deepEqual(opened, good);
  for (const url of [`https://evil.test/?s=${id}&w=okx`, `https://termix-x402.nancy-c0813.workers.dev.evil.test/?s=${id}&w=okx`, `${page}?s=${id}&w=other`, `${page}?s=${id}&w=okx&to=1`, `http://termix-x402.nancy-c0813.workers.dev/?s=${id}&w=okx`, "https://web3.okx.com/download/x", "https://okx.com/", "https://me@bscscan.com/", "https://bscscan.com.evil.test/", "javascript:alert(1)", "file:///C:/x", ""]) assert.equal((await e.call("open", { url })).code, "bad_input", url);
  assert.equal(opened.length, good.length);
});
