import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BAW, t } from "./helper.mjs";
import { makeEngine } from "../skills/termix-x402-caller/app/engine.mjs";
import { TEXT } from "../skills/termix-x402-caller/app/i18n.js";
import { KEYS, makeUpdater, newer, readList } from "../skills/termix-x402-caller/app/updater.mjs";

const APP = fileURLToPath(new URL("../skills/termix-x402-caller/app/", import.meta.url)), ROOT = join(APP, "../../..");
const engine = (more = {}, o = {}) => { const opened = []; const e = makeEngine({ open: (u) => opened.push(u), env: { ...process.env, X402_TEST: "1", X402_TEST_ORIGIN: t.base, X402_BAW: BAW, X402_HOME: join(t.home, "h"), FAKE_WALLET: "ok", FAKE_STORE: join(t.home, "wallet.json"), ...more }, ...o }); return { ...e, opened }; };
const codeOf = (r) => /pay ([0-9a-f]{8})/.exec(r.next)[1], ZIP = new Uint8Array(Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(60, 65)]));

test("nothing but the known orders and values gets through", async () => {
  const e = engine();
  for (const [name, input] of [["quote", { what: "9" }], ["quote", { what: "constructor" }], ["quote", { what: ["official"] }], ["quote", { what: "file", file: "C:/Windows/win.ini" }], ["pay", { code: "--help" }], ["pay", {}], ["recover", { id: "../../x" }], ["verify", { id: "--code" }], ["verify", { id: "qr1", code: "AB12" }], ["constructor", {}], ["__proto__", {}], ["nothing", {}],
    ...["http://bscscan.com/tx/1", "https://bscscan.com.evil.test/", "https://user@bscscan.com/", "file:///C:/Windows", "https://evil.test/binance.com", "https://notbinance.com/", "javascript:1", 5].map((url) => ["open", { url }]),
    ["file", { name: "a.skill", bytes: new Uint8Array(100) }], ["file", { name: "a.skill", bytes: "PK" }], ["file", { name: 5, bytes: ZIP }], ["file", { name: "a", bytes: new Uint8Array(10 * 1024 * 1024 + 1) }]]) assert.equal((await e.call(name, input)).code, "bad_input", `${name} ${JSON.stringify(input).slice(0, 80)}`);
  assert.deepEqual(e.opened, []); await e.call("open", { url: "https://bscscan.com/tx/0x1" }); await e.call("open", { url: "https://web3.binance.com/x" }); assert.equal(e.opened.length, 2); assert.equal(t.paid.length, 0);
});
test("check, pay, pass: the same rules as the script", async () => {
  const e = engine(), q = await e.call("quote", { what: "official" }); assert.equal(q.status, "confirm-required"); assert.equal(t.paid.length, 0);
  const p1 = e.call("pay", { code: codeOf(q) }); assert.equal(e.busy(), true); assert.equal((await p1).status, "paid"); assert.equal(e.busy(), false); assert.equal((await e.call("pay", { code: codeOf(q) })).code, "no_quote"); assert.equal(t.paid.length, 1);
  const f = await e.call("file", { name: "../../../中文 a.skill", bytes: ZIP }), fq = await e.call("quote", { what: "file", file: f.file }); assert.equal(fq.willUpload.bytes, ZIP.length); assert.deepEqual(readdirSync(join(t.home, "h", "files", f.file)).length, 1); assert.equal((await e.call("pay", { code: codeOf(fq) })).status, "paid"); assert.deepEqual(new Uint8Array(t.paid[1].body), ZIP);
  const p = await e.call("pay", { code: codeOf(await e.call("quote", { what: "1" })) }); assert.equal(p.status, "paid"); assert.ok(!JSON.stringify([p, await e.call("passes")]).includes("secret-")); assert.ok(JSON.stringify(await e.call("passes", { reveal: true })).includes("secret-"));
  t.m.accepts = [{ payTo: "0x3333333333333333333333333333333333333333" }]; assert.equal((await e.call("quote", { what: "official" })).code, "terms_changed"); assert.equal(t.paid.length, 3);
});
test("the code to scan is drawn by the wallet's own library, and the 6 characters finish the sign-in", async () => {
  const dir = join(t.home, "wallet"), lib = join(dir, "node_modules/qrcode"), file = join(dir, "baw.mjs"); mkdirSync(lib, { recursive: true }); copyFileSync(BAW, file); writeFileSync(join(lib, "index.js"), "exports.toString = async (s) => '<svg>' + s + '</svg>'");
  const e = engine({ X402_BAW: file, FAKE_WALLET: "off" }), r = await e.call("connect"); assert.equal(r.status, "sign-in"); assert.equal(Buffer.from(r.qr.split(",")[1], "base64").toString(), "<svg>https://web3.binance.com/x</svg>"); assert.equal(r.qrImage, undefined);
  const v = await e.call("verify", { id: "qr1" }); assert.equal(v.status, "pairing-code-needed"); assert.equal(v.signInFrom.location, "Taipei"); assert.equal((await e.call("verify", { id: "qr1", code: "AB12CD" })).wallet, "CONNECTED");
});
test("a changed part of the wallet program is not installed", async () => {
  let asked = 0; const e = engine({}, { fetch: async () => { asked++; return new Response(Buffer.from("something else")); } }), r = await e.call("install"); assert.equal(r.code, "install_failed"); assert.ok(asked >= 2); assert.ok(!existsSync(join(t.home, "h", "wallet"))); assert.ok(!existsSync(join(t.home, "h", "wallet.new")));
  const lock = JSON.parse(readFileSync(join(APP, "wallet-lock.json"), "utf8")).packages; assert.equal(lock["node_modules/@binance/agentic-wallet"].version, "1.13.3"); for (const [k, p] of Object.entries(lock)) if (k) assert.ok(p.integrity.startsWith("sha512-") && p.resolved.startsWith("https://registry.npmjs.org/"), k);
});
test("the proxy of the computer is passed on", async () => { const e = engine({ HTTPS_PROXY: "", https_proxy: "" }, { proxy: async () => "http://127.0.0.1:9" }); assert.equal((await e.call("list")).status, "ok"); });

// ---- updates
const pair = generateKeyPairSync("ed25519"), pub = pair.publicKey.export({ type: "spki", format: "der" }).toString("base64"), sha = (b) => createHash("sha256").update(b).digest("hex");
const signed = (m, key = pair.privateKey) => { const list = JSON.stringify(m); return JSON.stringify({ list, sig: sign(null, Buffer.from(list), key).toString("base64") }); };
function place() { const root = join(t.home, "app"); mkdirSync(join(root, "app"), { recursive: true }); writeFileSync(join(root, "package.json"), '{"version":"1.0.0"}'); writeFileSync(join(root, "app/ui.js"), "old"); writeFileSync(join(root, "app/ui.css"), "old css"); writeFileSync(join(root, "installed"), "1"); return root; }
const files = (o) => Object.entries(o).map(([path, x]) => ({ path, sha256: sha(Buffer.from(x)), size: Buffer.byteLength(x) }));
const from = (o, seen = []) => async (url) => { seen.push(url); const k = Object.keys(o).find((x) => new URL(url).pathname.endsWith(`/${x}`)); return k ? new Response(o[k]) : new Response("", { status: 404 }); };
const NEW = { "package.json": '{"version":"1.1.0"}', "app/ui.js": "new", "app/extra.js": "more" }, LIST = { app: "termix-x402", version: "1.1.0", electron: "45", files: files(NEW) };
test("an update signed by the author is installed when asked, from this project's page only", async () => {
  const root = place(), seen = [], u = makeUpdater({ root, keys: [pub], electron: "45", fetch: from({ ...NEW, "update.json": signed(LIST) }, seen) });
  assert.deepEqual(await u.check(), { status: "ok", version: "1.0.0", latest: "1.1.0", reinstall: false }); assert.equal(readFileSync(join(root, "app/ui.js"), "utf8"), "old"); assert.deepEqual(await u.apply(), { version: "1.1.0", changed: 3 });
  assert.equal(readFileSync(join(root, "app/ui.js"), "utf8"), "new"); assert.equal(readFileSync(join(root, "app/extra.js"), "utf8"), "more"); assert.equal(readFileSync(join(root, "app/ui.css"), "utf8"), "old css"); for (const s of seen) assert.ok(s.startsWith("https://raw.githubusercontent.com/nancyc0813-maker/termix-x402-caller/main/"), s);
});
test("anything else is not installed", async () => {
  const stranger = generateKeyPairSync("ed25519").privateKey, tampered = JSON.parse(signed(LIST)); tampered.list = tampered.list.replace("1.1.0", "9.9.9");
  for (const [why, text] of [["another key", signed(LIST, stranger)], ["changed after signing", JSON.stringify(tampered)], ["for another tool", signed({ ...LIST, app: "termix-autodeposit" })], ["older", signed({ ...LIST, version: "0.9.0" })], ["same version", signed({ ...LIST, version: "1.0.0" })], ["not JSON", "x"],
    ...["../../x.js", "app/../../x.js", "installed", "app/x.exe", "C:/x.js", "app\\x.js", "app/fonts/../x.js"].map((path) => [path, signed({ ...LIST, files: [{ path, sha256: "a".repeat(64), size: 1 }] })])]) {
    const root = place(), u = makeUpdater({ root, keys: [pub], electron: "45", fetch: from({ ...NEW, "update.json": text }) }); assert.equal((await u.check()).latest, undefined, why); await assert.rejects(u.apply(), undefined, why); assert.equal(readFileSync(join(root, "app/ui.js"), "utf8"), "old", why);
  }
});
test("one wrong file, and nothing is replaced; a new window program needs a new installation", async () => {
  const root = place(); let u = makeUpdater({ root, keys: [pub], electron: "45", fetch: from({ ...NEW, "app/extra.js": "evil", "update.json": signed(LIST) }) }); await u.check(); await assert.rejects(u.apply(), /checksum/); assert.equal(readFileSync(join(root, "app/ui.js"), "utf8"), "old"); assert.equal(readFileSync(join(root, "package.json"), "utf8"), '{"version":"1.0.0"}');
  u = makeUpdater({ root, keys: [pub], electron: "44", fetch: from({ "update.json": signed(LIST) }) }); assert.equal((await u.check()).reinstall, true); await assert.rejects(u.apply());
  assert.ok(newer("1.10.0", "1.9.9") && !newer("1.0.0", "1.0.0") && !newer("1.9.9", "1.10.0"));
});
test("the update list in this project is signed by the author and names exactly these files", { skip: !existsSync(join(ROOT, "update.json")) }, () => {
  const m = readList(readFileSync(join(ROOT, "update.json"), "utf8")), root = join(APP, ".."); assert.equal(KEYS.length, 2); assert.equal(m.version, JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version);
  for (const f of m.files) assert.equal(sha(readFileSync(join(root, f.path))), f.sha256, f.path); assert.equal(m.files.length, readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length);
});
test("the window has no way out of its box", () => {
  const s = readFileSync(join(APP, "program.mjs"), "utf8"); for (const x of ["contextIsolation: true", "nodeIntegration: false", "sandbox: true", "webviewTag: false", 'setWindowOpenHandler(() => ({ action: "deny" }))', "e.senderFrame !== win.webContents.mainFrame"]) assert.ok(s.includes(x), x);
  for (const f of ["main.mjs", "boot.mjs", "program.mjs", "engine.mjs", "ui.js"]) assert.ok(!/createServer|\.listen\(|msedge|chrome\.exe|innerHTML|\beval\(/.test(readFileSync(join(APP, f), "utf8")), f);
});
test("every text exists in all five languages, with the same blanks", () => { for (const [k, v] of Object.entries(TEXT)) { assert.equal(v.length, 5, k); assert.ok(v.every((x) => x.trim()), k); assert.equal(new Set(v.map((x) => (x.match(/\{\d\}/g) || []).sort().join())).size, 1, k); } });
test("every text the window asks for exists", () => { const js = readFileSync(join(APP, "ui.js"), "utf8"); for (const [, k] of js.matchAll(/\bt\("(\w+)"/g)) assert.ok(TEXT[k], k); for (const [, v] of js.match(/const ERR = \{(.*?)\};/)[1].matchAll(/: "(\w+)"/g)) assert.ok(TEXT[`e_${v}`], v); });

test("too old for payments: held back only by a signed list, and only below its oldest allowed version", async () => {
  const at = (min, version = "1.1.0") => { const u = makeUpdater({ root: place(), keys: [pub], electron: "45", fetch: from({ ...NEW, "update.json": signed({ ...LIST, version, ...(min ? { min } : {}) }) }) }); return u; };
  assert.deepEqual(await at("1.1.0").gate(), { status: "stopped", code: "must_update", latest: "1.1.0", reinstall: false, must: true }); assert.equal((await at("1.1.0").check()).must, true);
  for (const min of [undefined, "1.0.0", "0.9.0"]) assert.equal(await at(min).gate(), null); for (const min of ["1.2.0", "x", 5, ""]) assert.equal(await at(min).gate(), null, "a wrong min makes the list invalid: " + min);
  assert.equal(await makeUpdater({ root: place(), keys: [pub], electron: "45", fetch: async () => { throw new Error("offline"); } }).gate(), null);
  { let go; const slow = new Promise((d) => { go = d; }), f = from({ ...NEW, "update.json": signed({ ...LIST, min: "1.1.0" }) }), u = makeUpdater({ root: place(), keys: [pub], electron: "45", fetch: async (...a) => { await slow; return f(...a); } }); const first = u.check(), g = u.gate(); go(); await first; assert.equal((await g)?.code, "must_update", "a check still under way is waited for"); }
  { let v = "1.2.0"; const u = makeUpdater({ root: place(), keys: [pub], electron: "45", fetch: async (url) => new Response(signed(v === "1.2.0" ? { ...LIST, version: v, min: v } : LIST)) }); await u.check(); v = "1.1.0"; assert.equal((await u.check()).latest, "1.2.0", "an older list does not replace a newer one"); assert.equal((await u.gate())?.code, "must_update"); }
});
