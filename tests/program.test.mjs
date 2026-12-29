// The real program, without a visible window, against the fake seller and the fake wallet. Runs only when EXE names an installed copy
// that has these files and an empty file "test-build" in resources/app.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BAW, t } from "./helper.mjs";

const EXE = process.env.EXE, skip = { skip: !EXE, timeout: 200_000 }, wait = (ms) => new Promise((d) => setTimeout(d, ms));
const until = async (f, ms = 60_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) { const v = await f(); if (v) return v; } throw new Error(`waited too long for ${f}`); };
async function program(work) {
  const env = { ...process.env, X402_TEST: "1", X402_TEST_ORIGIN: t.base, X402_BAW: BAW, X402_HOME: join(t.home, "h"), X402_HIDDEN: "1", FAKE_WALLET: "ok", FAKE_STORE: join(t.home, "wallet.json") }; delete env.ELECTRON_RUN_AS_NODE;
  const p = spawn(EXE, ["--remote-debugging-port=0"], { env, stdio: ["ignore", "ignore", "pipe"] }); let err = "", ended = null; p.stderr.on("data", (d) => (err += d)); p.on("exit", (c) => (ended = c ?? -1));
  const kill = () => { if (ended === null) try { process.platform === "win32" ? execFileSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" }) : p.kill("SIGKILL"); } catch {} }; process.on("exit", kill);
  try {
    const port = await until(() => { if (ended !== null) throw new Error(`ended ${ended} ${err.slice(-800)}`); return /ws:\/\/[^:]+:(\d+)/.exec(err)?.[1]; }), pages = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((x) => x.type === "page");
    const page = await until(async () => (await pages()).find((x) => x.url.startsWith("app://"))), ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((d) => (ws.onopen = d));
    let n = 0; const asked = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); asked.get(m.id)?.(m.result ?? m.error); asked.delete(m.id); }; const cmd = (method, params = {}) => new Promise((d) => { asked.set(++n, d); ws.send(JSON.stringify({ id: n, method, params })); });
    const js = async (expression) => { const r = await cmd("Runtime.evaluate", { expression, allowUnsafeEvalBlockedByCSP: false, awaitPromise: true, returnByValue: true, userGesture: true }); return r.exceptionDetails ? `threw ${r.exceptionDetails.exception?.description ?? ""}` : r.result?.value; };
    await until(() => js(`document.readyState === "complete" && !!window.tool`)); let line; // kept, or it may be thrown away before the order has left
    const close = async () => { line = new WebSocket(/ws:\/\/\S+/.exec(err)[0]); await new Promise((d) => (line.onopen = d)); await new Promise((d) => { line.onmessage = d; line.send('{"id":1,"method":"Browser.getVersion"}'); }); line.send('{"id":2,"method":"Browser.close"}'); }; // asks the window to close, as the X does
    await work({ js, cmd, close, pages, ended: () => ended, call: (name, input) => js(`tool.call(${JSON.stringify(name)}, ${JSON.stringify(input ?? {})})`) });
  } finally { kill(); await until(() => ended !== null, 40_000); }
}
test("one single place opens the browser, and never in a hidden run", () => { const a = ["main", "boot", "program", "engine", "updater"].map((n) => readFileSync(new URL(`../skills/termix-x402-caller/app/${n}.mjs`, import.meta.url), "utf8")).join("\n"); assert.equal(a.split("openExternal").length, 2); assert.match(a, /if \(!hidden\) shell\.openExternal\(url\)/); });
const hits = () => t.hits.filter((u) => u.startsWith("/leak"));

test("the window cannot go online, leave its page, open another or use what a page may ask for", skip, () => program(async ({ js, cmd, pages }) => {
  assert.equal(await js(`typeof require + typeof process + typeof module`), "undefinedundefinedundefined"); assert.match(await js(`eval("1+1")`) + "", /threw/); // the page's own rule (CSP)
  assert.equal(await js(`fetch(${JSON.stringify(t.base)} + "/leak1").then(() => "sent", () => "blocked")`), "blocked");
  for (const p of ["geolocation", "notifications", "clipboard-read", "camera", "microphone"]) assert.equal(await js(`navigator.permissions.query({ name: "${p}" }).then((x) => x.state)`), "denied", p);
  assert.equal(await js(`new Promise((d) => navigator.geolocation.getCurrentPosition(() => d(0), (e) => d(e.code)))`), 1); assert.equal(await js(`navigator.permissions.query({ name: "clipboard-write" }).then((x) => x.state)`), "granted"); // the copy button
  assert.equal(await js(`window.open(${JSON.stringify(t.base)} + "/leak2") === null`), true); await js(`location.href = ${JSON.stringify(t.base)} + "/leak3"`); await wait(700); assert.match(await js(`location.href`) + "", /^app:\/\/ui\/ui\.html/); assert.equal((await pages()).length, 1);
  await cmd("Page.setBypassCSP", { enabled: true }); await cmd("Page.reload"); await wait(300); await until(() => js(`document.readyState === "complete" && !!window.tool`)); // without the page's own rule, the program still holds
  assert.equal(await js(`eval("1+1")`), 2); assert.equal(await js(`fetch(${JSON.stringify(t.base)} + "/leak4", { mode: "no-cors" }).then(() => "sent", () => "blocked")`), "blocked"); await js(`new Image().src = ${JSON.stringify(t.base)} + "/leak5"`); await wait(400); assert.deepEqual(hits(), []);
  // only the page's own files are handed out
  const file = async (url) => { await cmd("Page.navigate", { url }); let s = -1; for (let i = 0; i < 80 && s === -1; i++) { await wait(120); s = await js(`document.readyState === "complete" ? performance.getEntriesByType("navigation")[0]?.responseStatus : -1`); } return s; };
  assert.equal(await file("app://ui/ui.js"), 200); for (const u of ["ui/program.mjs", "ui/main.mjs", "ui/wallet-lock.json", "ui/%2e%2e/package.json", "ui/..%5cpackage.json", "ui/fonts/%2e%2e/engine.mjs"]) assert.equal(await file(`app://${u}`), 404, u); assert.notEqual(await file("app://other/ui.js"), 200);
}));
for (const way of ["the window is closed", "the page goes away"]) test(`during a payment: no update, no exchange of the wallet program; the answer is waited for when ${way}`, skip, () => program(async ({ js, call, close, ended }) => {
  for (const n of ["constructor", "__proto__", "dark2"]) assert.equal((await call(n)).code, "bad_input", n);
  const code = /pay ([0-9a-f]{8})/.exec((await call("quote", { what: "official" })).next)[1]; t.m.wait = 2500; js(`void tool.call("pay", { code: "${code}" })`); await until(() => t.paid.length === 1);
  assert.equal((await call("update-apply")).code, "busy"); assert.equal((await call("install")).code, "busy");
  const saved = () => JSON.parse(readFileSync(join(t.home, "h/state.json"), "utf8")).payments[0].status; way === "the page goes away" ? js(`window.close()`) : await close(); await wait(900); assert.equal(ended(), null); assert.equal(saved(), "sent"); await until(() => ended() !== null); assert.equal(saved(), "paid"); assert.equal(t.paid.length, 1);
}));
test("closing without a payment ends the program", skip, () => program(async ({ close, ended }) => { await close(); await until(() => ended() !== null, 5000); assert.equal(ended(), 0); }));

test("a price check and a payment both ask first whether this version may still pay; nothing else does", () => { const a = readFileSync(new URL("../skills/termix-x402-caller/app/program.mjs", import.meta.url), "utf8"); assert.match(a, /try \{ if \(name === "quote" \|\| name === "pay"\) \{ const old = await updater\.gate\(\); if \(old\) return old; \} return Object\.hasOwn\(own, name\)/); assert.equal(a.split("updater.gate(").length, 2); });
