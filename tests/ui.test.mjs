// What the window shows and does, in the real program without a visible window, against the fake seller and the fake wallet.
// Runs only when EXE names an installed copy that has these files and an empty file "test-build" in resources/app.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeWallet, relay, scan } from "./phone.mjs";
import { BAW, HASH, U, buy, t, zip } from "./helper.mjs";

const EXE = process.env.EXE, skip = { skip: !EXE, timeout: 270_000 }, wait = (ms) => new Promise((d) => setTimeout(d, ms)), NOTHING = /没有付款|没有扣款/;
const until = async (f, why = "", ms = 60_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) { const v = await f(); if (v) return v; } throw new Error(`waited too long: ${why || f}`); };
async function ui(mode, work, more = {}) {
  if (more.kind !== null) { mkdirSync(join(t.home, "h"), { recursive: true }); writeFileSync(join(t.home, "h", "wallet.json"), JSON.stringify({ kind: more.kind || "binance" })); } // null = nobody chose a wallet yet
  const env = { ...process.env, X402_TEST: "1", X402_TEST_ORIGIN: t.base, X402_BAW: BAW, X402_HOME: join(t.home, "h"), X402_HIDDEN: "1", FAKE_WALLET: mode, FAKE_STORE: join(t.home, "wallet.json") }; delete env.ELECTRON_RUN_AS_NODE;
  const p = spawn(EXE, ["--remote-debugging-port=0", ...(more.args || [])], { env, stdio: ["ignore", "ignore", "pipe"] }); let err = "", ended = false; p.stderr.on("data", (d) => (err += d)); p.on("exit", () => (ended = true));
  const kill = () => { if (!ended) try { process.platform === "win32" ? execFileSync("taskkill", ["/PID", String(p.pid), "/T", "/F"], { stdio: "ignore" }) : p.kill("SIGKILL"); } catch {} }; process.on("exit", kill);
  try {
    const port = await until(() => /ws:\/\/[^:]+:(\d+)/.exec(err)?.[1], "start"), page = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.url.startsWith("app://")), "window"), ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((d) => (ws.onopen = d));
    let n = 0; const asked = new Map(), wrong = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.method === "Runtime.exceptionThrown") wrong.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); asked.get(m.id)?.(m.result ?? m.error); asked.delete(m.id); };
    const cmd = (method, params = {}) => new Promise((d) => { asked.set(++n, d); ws.send(JSON.stringify({ id: n, method, params })); }), js = async (expression) => { const r = await cmd("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
    await cmd("Runtime.enable"); await until(() => js(`!!document.querySelector("#call-7 i")`).catch(() => false), "prices"); await js(`(() => { const l = document.getElementById("lang"); l.value = 0; l.dispatchEvent(new Event("change")); })()`);
    const LIVE = "#mid>div:not([inert]),#foot>div:not([inert]),#below>div:not([inert])", text = () => js(`[...document.querySelectorAll("${LIVE}")].map((e) => e.innerText).join("\\n")`);
    const see = async (re, ms) => { let last; try { return await until(async () => re.test((last = await text())) && last, "", ms); } catch { throw new Error(`${re} did not appear. The window says: ${last}`); } };
    const press = async (label, soon) => { if (!soon && /^(确认付款|再试一次)/.test(label)) await wait(800); assert.equal(await js(`(() => { const b = [...document.querySelectorAll("${LIVE}")].flatMap((e) => [...e.querySelectorAll("button")]).find((x) => x.textContent.startsWith(${JSON.stringify(label)})); b?.click(); return !!b; })()`), true, `no button ${label} in: ${await text()}`); };
    const shot = async (name) => { if (!process.env.SHOTS) return; await wait(1100); writeFileSync(join(process.env.SHOTS, `${name}.png`), Buffer.from((await cmd("Page.captureScreenshot", { format: "png" })).data, "base64")); };
    const link = () => until(async () => { const f = [...relay.rooms.entries()].find(([, r]) => r.phone === undefined && r.until > Date.now()); return f && `${t.base}/?s=${f[0]}&w=x`; }, "a code to scan");
    const put = (bytes, name) => js(`(() => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(${JSON.stringify([...bytes])})], ${JSON.stringify(name)})); const i = document.querySelector("#pick"); i.files = d.files; i.dispatchEvent(new Event("change")); })()`);
    await js(`window.seen = []; new MutationObserver(() => { const n = document.querySelectorAll("#rail .did").length; if (seen.at(-1) !== n) seen.push(n); }).observe(document.querySelector("#rail"), { subtree: true, attributes: true })`); const steps = async () => JSON.stringify(await js(`(() => { const s = window.seen; window.seen = []; return s; })()`)); // which steps were lit, one after another
    await work({ shot, link, steps, js, cmd, text, see, press, put, call: async (what, soon) => { if (!soon) { await wait(750); await until(() => js(`performance.now() - document.querySelector("#data").dataset.drawn > 700`), "buttons at rest"); } return js(`document.querySelector("#call-${what}").click()`); }, key: (k) => js(`dispatchEvent(new KeyboardEvent("keydown", { key: "${k}" }))`), rail: () => js(`document.querySelectorAll("#rail .did").length`), home: () => until(() => js(`document.body.className === "home"`), "first screen"), pid: p.pid });
    assert.deepEqual(wrong, []);
  } finally { kill(); await until(() => ended, "end", 40_000); await until(() => { try { rmSync(join(t.home, "h", "window"), { recursive: true, force: true }); return true; } catch { return false; } }, "files let go", 40_000); }
}

test("one press pays the price on the button once, and the answer can be read again", skip, () => ui("ok", async ({ see, press, call, home, js, rail, text, steps }) => {
  await steps(); await call("official"); await see(/正在核对价格/); await see(/没被改过。/); assert.equal(await steps(), "[1,2,3,4,5]"); assert.equal(await rail(), 5); assert.equal(t.paid.length, 1); assert.match(await text(), /已付 0\.003 USD1/); assert.match(await text(), /不保证没有漏洞/); await press("完成"); await home();
  await call("1"); await see(/密钥拿到了/); assert.equal(t.paid.length, 2); assert.ok(!(await js("document.documentElement.outerHTML")).includes("secret-")); await press("完成"); await home(); await until(() => js(`/看我的密钥/.test(document.querySelector("#data").innerText)`), "the key on the first screen");
  await js(`document.querySelector("#records").click()`); await see(/看结果/); await press("看结果"); assert.doesNotMatch(await see(/没被改过。/), /已付/); await press("完成"); await home(); await js(`document.querySelector("#records").click()`); await see(/看我的密钥/); await press("看我的密钥"); await see(/密钥拿到了/); assert.equal(t.paid.length, 2);
}));
test("anything that is not exactly what the button says is asked first; cancel and Esc pay nothing", skip, () => ui("ok", async ({ see, press, call, home, key, rail }) => {
  await call("official"); await wait(150); await press("取消"); await home(); await wait(2500); assert.equal(t.paid.length, 0); assert.equal(await rail(), 0);
  t.m.listed = false; await call("official"); assert.match(await see(/确认付款/), /还没上架/); await key("Escape"); await home(); t.m.listed = true; t.m.marketDown = true; await call("official"); assert.match(await see(/确认付款/), /TermiX 没有回应/); await key("Escape"); await home(); t.m.marketDown = false; await wait(4000);
  t.m.accepts = [{ asset: U }]; t.m.listing = { asset: U, assetSymbol: "U" }; await call("official"); assert.match(await see(/确认付款/), /0\.003 ?U\b/); await key("Escape"); await home(); assert.equal(t.paid.length, 0);
  delete t.m.accepts; delete t.m.listing; t.m.gone = true; await call("official"); assert.match(await see(/已停下/), /已经停止出售/); await press("关闭"); await home(); assert.equal(t.paid.length, 0);
}));
test("a file is asked first, and a long list of problems keeps every detail", skip, () => ui("ok", async ({ see, press, put, home, js }) => {
  await put(Buffer.from("this is no package at all......"), "x.skill"); await see(/这不是 \.skill 文件/); const good = [...readFileSync(zip("q.skill"))]; // the right file can be dropped on that screen
  await js(`(() => { const d = new DataTransfer(); d.items.add(new File([new Uint8Array(${JSON.stringify(good)})], "q.skill")); dispatchEvent(new DragEvent("drop", { dataTransfer: d, cancelable: true })); })()`); await see(/确认付款/); await press("取消"); await home();
  t.m.verdict = "malicious"; t.m.answer = { findings: Array.from({ length: 140 }, (_, i) => ({ file: `scripts/a${i}.mjs`, line: i, why: `<img src=x onerror=alert(1)> reads the key file ${"and sends it away ".repeat(12)}` })) };
  const bytes = readFileSync(zip("p.skill")); await put(bytes, "p.skill"); const asked = await see(/确认付款/); assert.match(asked, /付款时会一起送出这个文件/); assert.match(asked, /p\.skill/); assert.match(asked, /[0-9a-f]{64}/); assert.equal(t.paid.length, 0); assert.equal(t.unpaidBytes, 0);
  await press("确认付款"); const said = await see(/有毒，别装。/); assert.match(said, /scripts\/a99\.mjs/); assert.match(said, /还有 40 项/); assert.match(said, /完整结果存在/); assert.equal(t.paid.length, 1); assert.equal(await js(`document.querySelectorAll("#below img").length`), 0);
}));
test("a payment that breaks off is never called unpaid", skip, () => ui("ok", async ({ see, press, call, home, text, js, pid, rail }) => {
  t.m.drop = true; t.m.moved = false; await call("official"); const a = await see(/先别再付/); assert.doesNotMatch(a, NOTHING); assert.equal(await rail(), 4); await press("去查清楚"); await see(/正在查/); await wait(300); assert.doesNotMatch(await see(/先别再付/), NOTHING); await press("关闭"); await home(); assert.equal(t.paid.length, 1);
  await call("official"); await see(/先别再付/); assert.equal(t.paid.length, 1); await press("关闭"); await home(); await until(() => js(`/还没弄清楚/.test(document.querySelector("#foot>div:not([inert])").innerText)`), "the note on the first screen");
  t.m.moved = true; await press("去查清楚"); assert.doesNotMatch(await see(/钱已付，结果还没拿到/), NOTHING); await press("关闭"); await home(); await see(/已付，结果还没拿到/);
  t.m = { listed: true, hang: true }; await call("1"); await until(() => t.paid.length === 2, "second payment"); await see(/正在开通密钥/); // the script is ended from outside, in the middle of the call
  const list = JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", `ConvertTo-Json @(Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq ${pid} -and $_.CommandLine -match 'x402\\.mjs\\W+pay ' } | Select-Object ProcessId,CommandLine)`], { encoding: "utf8" })); assert.equal(list.length, 1); process.kill(list[0].ProcessId); assert.doesNotMatch(await see(/先别再付/), NOTHING); assert.equal(await text().then((x) => NOTHING.test(x)), false);
}));
test("damaged records: said plainly, and never as unpaid when a payment is looked up", skip, () => ui("ok", async ({ see, press, call, home, js }) => {
  t.m.drop = true; await call("official"); await see(/先别再付/); const f = join(t.home, "h", "state.json"); writeFileSync(f, "{"); await press("去查清楚"); const a = await see(/付款记录的文件坏了/); assert.match(a, /还不确定/); assert.match(a, /state\.backup\.json/); assert.doesNotMatch(a, NOTHING); await press("关闭"); await home();
  await js(`document.querySelector("#records").click()`); assert.doesNotMatch(await see(/付款记录的文件坏了/), NOTHING); await press("关闭"); await home(); assert.equal(t.paid.length, 1);
}));
test("the wallet's own reason is shown", skip, () => ui("header", async ({ see, call }) => { await call("official"); const a = await see(/已停下，没有付款/); assert.match(a, /钱包没有完成这一步/); assert.match(a, /unexpected kind of payment/); assert.equal(t.paid.length, 0); }));
test("scan, six characters, a wrong one first, then it goes on by itself; also with less motion", skip, () => ui("scan", async ({ see, call, js, steps }) => {
  await steps();
  assert.equal(await js(`matchMedia("(prefers-reduced-motion: reduce)").matches`), true); await call("official"); await see(/扫完，再输入/); await see(/iPhone, Taipei/); const type = (v) => js(`(() => { const i = document.querySelector("#mid>div:not([inert]) input"); i.value = "${v}"; i.dispatchEvent(new Event("input")); })()`);
  assert.equal(await js(`document.activeElement.tagName`), "INPUT"); await type("WRONG1"); await see(/码不对/); await type("ab12cd"); await see(/没被改过。/); assert.equal(await steps(), "[1,2,3,4,5]"); assert.equal(t.paid.length, 1);
}, { args: ["--force-prefers-reduced-motion"] }));
test("a press on a screen that just appeared does not pay; odd answers still show the verdict", skip, () => ui("ok", async ({ see, press, call, home, js }) => {
  t.m.listed = false; await js(`window.hits = 0; new MutationObserver(() => { for (const b of document.querySelectorAll("#below>div:not([inert]) .pri")) if (b.textContent.startsWith("确认付款") && !b.hit) { b.hit = 1; hits++; b.click(); setTimeout(() => b.click(), 350); } }).observe(document.querySelector("#below"), { subtree: true, childList: true })`); await call("7"); await see(/确认付款/); await wait(2500); assert.equal(await js("hits"), 1); assert.match(await see(/确认付款/), /还没上架/); assert.equal(t.paid.length, 0); await press("取消"); await home();
  t.m.listed = true; t.m.verdict = "malicious"; t.m.answer = { package: { knownRelease: { toString: 1 } }, findings: [null, { file: { toString: 1 }, line: {}, why: [] }, { file: "a.mjs", why: "x" }] }; await call("official"); assert.match(await see(/有毒，别装/), /a\.mjs/);
}));
test("the wallet page shows the address and signs out; it is not the list of payments", skip, () => ui("scan", async ({ see, press, js }) => {
  writeFileSync(join(t.home, "wallet.json.on"), ""); await until(() => js('document.querySelector("#wallet").textContent === "连接钱包"'), "start"); await js('document.querySelector("#wallet").click()'); await until(() => js('document.querySelector("#wallet").textContent === "币安钱包"'), "connected"); await js('document.querySelector("#wallet").click()'); assert.doesNotMatch(await see(/0x1111111111111111111111111111111111111111[\s\S]*退出钱包/), /记录里|0\.003/);
  await press("退出钱包"); await until(() => js('document.querySelector("#wallet").textContent === "连接钱包" && document.body.className'), "signed out"); await wait(800); assert.equal(existsSync(join(t.home, "wallet.json.on")), false); assert.equal(await js('document.querySelector("#wallet").textContent'), "连接钱包"); assert.equal(t.paid.length, 0);
}));
test("an open payment is looked up by itself, without another press", skip, () => ui("ok", async ({ see, call }) => { t.m.drop = true; await call("official"); await see(/先别再付[\s\S]*自动查/); t.m.drop = false; t.m.moved = true; await see(/钱已付/, 45000); assert.equal(t.paid.length, 1); }));
test("a press on buttons that just moved is asked first", skip, () => ui("ok", async ({ see, press, call, home, js }) => {
  await js(`(() => { const l = document.getElementById("lang"); l.value = 1; l.dispatchEvent(new Event("change")); l.value = 0; l.dispatchEvent(new Event("change")); document.querySelector("#call-7").click(); })()`); await see(/确认付款/); assert.equal(t.paid.length, 0); await press("取消"); await home(); await call("official"); await see(/没被改过。/); assert.equal(t.paid.length, 1);
}));
test("no money: the amount and the full address", skip, () => ui("poor", async ({ see, call }) => { await call("official"); const a = await see(/钱包现在付不了/); assert.match(a, /0x1{40}/); assert.doesNotMatch(a, /INSUFFICIENT/); assert.equal(t.paid.length, 0); }));
test("only the price on the button at the moment of the press is paid without asking", skip, () => ui("ok", async ({ see, press, call, home, js }) => {
  await call("official"); await wait(200); await press("取消"); await home(); await wait(4000); t.m.accepts = [{ asset: U }]; t.m.listing = { asset: U, assetSymbol: "U" }; assert.match(await js(`document.querySelector("#call-official").innerText`), /USD1/); await call("official"); assert.match(await see(/确认付款/), /0\.003 ?U\b/); // the price changed behind the button
  delete t.m.accepts; delete t.m.listing; t.m.gone = true; await press("取消"); await home(); await until(() => js(`!document.querySelector("#call-7 i")`), "buttons without a price"); await call("7"); await see(/已经停止出售/); t.m.gone = false; await press("再试一次"); await see(/确认付款/); assert.equal(t.paid.length, 0); // pressed without a price: asked, also when tried again
  await js(`(() => { const now = Date.now; Date.now = () => now() + 600_000; })()`); await press("确认付款"); await see(/正在连接钱包|正在核对价格/); await see(/确认付款/); assert.equal(t.paid.length, 0); // left open for ten minutes: checked and asked again
}));
test("a second Enter after cancel or done pays nothing", skip, () => ui("ok", async ({ see, call, home, js, cmd }) => {
  const enter = async (autoRepeat = false) => { await cmd("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13, autoRepeat }); if (!autoRepeat) await cmd("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }); }, on = (label) => js(`(() => { const b = [...document.querySelectorAll("#foot>div:not([inert]) button,#below>div:not([inert]) button")].find((x) => x.textContent.startsWith("${label}")); b.focus(); return document.activeElement === b; })()`);
  await cmd("Emulation.setFocusEmulationEnabled", { enabled: true }); await js(`document.querySelector("#call-7").focus()`); await enter(); await see(/取消/); assert.ok(await on("取消")); await enter(); await enter(); await enter(true); await home(); await wait(3000); assert.equal(await js("document.body.className"), "home"); assert.equal(t.paid.length, 0);
  await call("official"); await see(/没被改过。/); assert.ok(await on("完成")); await enter(); await enter(); await home(); await wait(3000); assert.equal(await js("document.body.className"), "home"); assert.equal(t.paid.length, 1);
}));
test("free: nothing is paid, and the key can be copied", skip, () => ui("ok", async ({ see, press, call, home, js }) => {
  t.m.free = true; await js(`window.kept = ""; Object.defineProperty(navigator, "clipboard", { value: { writeText: async (x) => { window.kept = x; } } })`); await call("1"); assert.doesNotMatch(await see(/密钥拿到了/), /已付/); await press("复制密钥"); await until(() => js("/^secret-/.test(window.kept)"), "the key"); await press("完成"); await home(); await until(() => js(`/现在免费/.test(document.querySelector("#call-7").innerText)`), "free on the button"); await call("official"); assert.doesNotMatch(await see(/没被改过。/), /已付/); await press("完成"); await home();
  await call("7"); await see(/密钥拿到了/); await press("完成"); await home(); await until(() => js(`/2099年7月1日/.test(document.querySelector("#data").innerText)`), "the key that lasts longest");
  t.m.verdict = "malicious"; t.m.answer = { findings: Array.from({ length: 300 }, (_, i) => ({ file: `a${i}.mjs`, why: "reads the key file ".repeat(6) })) }; await call("official"); assert.doesNotMatch(await see(/有毒，别装。/), /已付/); assert.equal(t.paid.length, 0);
}));
test("the sign-in says what really happened, and gives a new code by itself only once", skip, () => ui("scan", async ({ see, press, call, js }) => {
  const type = async (v) => { await see(/iPhone, Taipei/); await js(`(() => { const i = document.querySelector("#mid>div:not([inert]) input"); i.value = "${v}"; i.dispatchEvent(new Event("input")); })()`); };
  await call("official"); await type("CANCEL"); const said = await see(/已停下，没有付款/); assert.match(said, /手机上取消了/); assert.match(said, /再试一次\s*0\.003 USD1/); await press("再试一次"); await type("LOCKED"); assert.match(await see(/已停下，没有付款/), /输错三次/); await press("再试一次"); await type("EXPIRE"); await see(/扫完，再输入/); await type("EXPIRE"); assert.match(await see(/已停下，没有付款/), /二维码过期了/); await press("再试一次"); await type("PHONE1"); await see(/在手机的币安 App 上按确认/); assert.equal(t.paid.length, 0);
}));
test("an old hash look-up does not stand in the way of a key; a key that was not kept is looked up again", skip, async () => {
  t.m.drop = true; await buy(["check", "--sha256", HASH]); t.m = { listed: true, moved: false }; assert.equal(t.paid.length, 1);
  await ui("ok", async ({ see, press, call, home, js }) => {
    await call("1"); await see(/密钥拿到了/); assert.equal(t.paid.length, 2); await press("完成"); await home(); await js(`document.querySelector("#records").click()`); await see(/检查哈希值/); await press("关闭"); await home();
    const f = join(t.home, "h", "state.json"); t.m.slow = 3000; await call("3"); await until(() => t.paid.length === 3, "payment"); chmodSync(f, 0o444); try { const a = await see(/密钥拿到了|钱已付，结果还没拿到|先别再付/); assert.doesNotMatch(a, NOTHING); assert.doesNotMatch(a, /密钥拿到了/); } finally { for (const x of [f, join(t.home, "h", "state.backup.json")]) chmodSync(x, 0o666); } // Windows copies "read only" to the backup as well
    t.m.slow = 0; await press("去查清楚"); await see(/密钥拿到了/); assert.equal(t.paid.length, 3);
  });
});
test("a file that is read slowly or not at all never comes back over a payment", skip, () => ui("ok", async ({ see, press, call, put, home, js, text }) => {
  await js(`(() => { const old = Blob.prototype.arrayBuffer; window.how = "slow"; Blob.prototype.arrayBuffer = async function () { if (window.how === "lost") throw new Error("gone"); await new Promise((d) => setTimeout(d, 2500)); return old.call(this); }; })()`);
  const bad = Buffer.from("this is no package at all......"); await put(bad, "x.skill"); await see(/正在查/); await press("取消"); await home(); await call("official"); const seen = []; await until(async () => { const x = await text(); seen.push(x); return /没被改过。/.test(x); }, "the answer"); assert.doesNotMatch(seen.join(), /已停下|这不是/); assert.equal(t.paid.length, 1); await press("完成"); await home();
  await js(`window.how = "lost"`); await put(bad, "y.skill"); await see(/这不是 \.skill 文件/);
}));

// Chinese: a name or number has a space on both sides. Japanese writes QRコード and 3つ without one, so only names count there. Nowhere two spaces
const TIGHT = (lang) => (lang === 0 ? /.{0,6}(?:(?![年月])[\u4e00-\u9fff][A-Za-z0-9]|[A-Za-z0-9](?![年月日])[\u4e00-\u9fff]).{0,6}/u : /.{0,6}(?:[\u3040-\u30ff\u4e00-\u9fff](?:OKX|Bitget|Binance|TermiX|BNB)|(?:OKX|Bitget|Binance|TermiX|Chain|Wallet)[\u3040-\u30ff\u4e00-\u9fff]).{0,6}| {2,}/u);
test("the result reads well with and without a release number, in five languages", skip, () => ui("ok", async ({ see, press, call, home, js, text, shot }) => {
  const say = (i) => js(`(() => { const l = document.getElementById("lang"); l.value = ${i}; l.dispatchEvent(new Event("change")); })()`);
  for (const [name, pack] of [["with", { knownRelease: "1.19.3" }], ["null", { knownRelease: null, version: null }], ["none", undefined]]) {
    t.m.answer = pack ? { package: pack } : {}; await call("official"); await see(name === "with" ? /官方发布的 1\.19\.3 版一模一样/ : /官方发布的一模一样/);
    for (let i = 0; i < 5; i++) { await say(i); await wait(300); const s = await text(); assert.doesNotMatch(s, /release \.|버전 과|公式版 と|的 版|undefined|null/, `${name} ${i}`); assert.equal(s.includes("1.19.3"), name === "with"); assert.equal(s.match(TIGHT(i)), null, `${name} ${i}: ${s.match(TIGHT(i))}`); } await say(0); await wait(900); await shot(`result-${name}`); await press("完成"); await home();
  }
}));

// three wallets: every step says what is true for the way that wallet pays, in five languages
for (const kind of ["binance", "okx", "bitget"]) test(`words of each step ${kind}: only a wallet on the phone speaks of a code to scan`, skip, () => ui("ok", async ({ see, press, call, home, js, text, link }) => {
  const { TEXT } = await import("../skills/termix-x402-caller/app/i18n.js"), CODE = /二维码|扫码|QR|[Ss]can |스캔|読み取|[Qq]uét/, w = makeWallet(), say = (i) => js(`(() => { const l = document.getElementById("lang"); l.value = ${i}; l.dispatchEvent(new Event("change")); })()`);
  const langs = async (keys, no) => { for (const i of [1, 2, 3, 4, 0]) { await say(i); await wait(120); const x = await text(); for (const k of keys) assert.ok(x.includes(TEXT[k][i]), `${k} ${i}: ${x}`); if (no) assert.doesNotMatch(x, no); } };
  let done; t.m.slow = 5000; await call("1"); if (kind !== "binance") { await see(/扫码/); await langs(["openHere"]); const p = scan(await link(), w, { wait: 3000 }); await see(/手机上也是这组数字吗/); await langs(["sameDigits", "sameLead"], CODE); done = p; } await see(/正在开通密钥/); await langs(["opening", "openingSub"], CODE); await see(/密钥拿到了/); await done; await langs(["gotPass"].filter((k) => TEXT[k]), CODE); await press("完成"); await home(); assert.equal(t.paid.length, 1);
  await js('document.querySelector("#wallet").click()'); await see(kind === "binance" ? /0x[0-9a-fA-F]{40}/ : /付款时用手机扫码/); if (kind !== "binance") assert.doesNotMatch(await text(), /0x[0-9a-f]{6}/i); await langs(["signOutLead", `w_${kind}`], ...(kind === "binance" ? [CODE] : [])); assert.equal(/复制地址/.test(await text()), kind === "binance"); await press("关闭"); await home();
}, { kind }));

// OKX Wallet and Bitget Wallet
const NAME = { okx: "欧易 OKX 钱包", bitget: "Bitget 钱包" }, qr = `!!document.querySelector("#mid>div:not([inert]) .scan img")?.naturalWidth`;
for (const kind of ["okx", "bitget"]) {
  test(`phone wallet ${kind}: chosen once, scanned, the same digits, paid once, the answer is here; the next call does not ask again`, skip, () => ui("off", async ({ see, press, call, home, js, link, shot, steps, text }) => {
    const w = makeWallet(); await shot(`${kind}-0`); await steps(); await call("official"); await see(/用哪个钱包付款/); await shot(`${kind}-1`); assert.equal(t.paid.length, 0); await press(NAME[kind]); await see(new RegExp(`用 ?${NAME[kind]}扫码`)); await until(() => js(qr), "the picture of the code"); assert.match(await text(), /0\.003 USD1/); await shot(`${kind}-2`);
    const phone = scan(await link(), w, { wait: 2500 }); await see(/手机上也是这组数字吗/); const digits = /\d{3} \d{3}/.exec(await text())[0]; await shot(`${kind}-3`); await see(/没被改过。/); assert.equal((await phone).match, digits); assert.equal(t.paid.length, 1); assert.equal(await steps(), "[1,2,3,4,5]"); assert.match(await text(), /已付 0\.003 USD1/); await shot(`${kind}-4`); await press("完成"); await home(); assert.equal(await js('document.querySelector("#wallet").textContent'), NAME[kind]);
    await call("1"); await see(/扫码/); const two = scan(await link(), w); await see(/密钥拿到了/); await two; assert.equal(t.paid.length, 2); await press("完成"); await home(); await js(`document.querySelector("#records").click()`); await see(/看结果/); await see(/看我的密钥/); await press("关闭"); await home();
    await js('document.querySelector("#wallet").click()'); assert.doesNotMatch(await see(/付款时用手机扫码/), /0x[0-9a-f]{6}/i); await shot(`${kind}-5`); // whose phone it was, nobody here can prove await press("退出钱包"); await until(() => js('document.querySelector("#wallet").textContent === "连接钱包"'), "signed out"); assert.equal(existsSync(join(t.home, "h", "wallet.json")), false);
  }, { kind: null }));
  test(`phone wallet ${kind}: cancel, Esc, declined, too little money and an ended code pay nothing`, skip, () => ui("off", async ({ see, press, call, home, key, js, link, shot }) => {
    await call("official"); await see(/扫码/); await press("取消"); await home(); await call("official"); await see(/扫码/); await key("Escape"); await home(); await call("official"); await see(/扫码/); const thief = await scan(await link(), makeWallet(), { leave: true }); assert.ok(thief.match); await see(/手机上也是这组数字吗/); await press("取消"); await home(); assert.equal(t.paid.length, 0);
    await call("official"); await see(/扫码/); await scan(await link(), makeWallet(), { no: "declined" }); await see(/手机上没有按确认/); await shot(`${kind}-6`); await press("再试一次"); await see(/扫码/); await scan(await link(), makeWallet(), { no: "poor", has: {} }); await see(/还差[\s\S]*0\.003 USD1/); await shot(`${kind}-7`); await press("关闭"); await home();
    await call("official"); await see(/扫码/); await scan(await link(), makeWallet(), { auth: { to: "0x" + "2".repeat(40) } }); await see(/签的内容和你同意的不同/); await press("关闭"); await home(); relay.down = true; await call("official"); await see(/连不上手机扫码用的网页/); relay.down = false; await press("关闭"); await home(); assert.equal(t.paid.length, 0);
  }, { kind }));
  test(`phone wallet ${kind}: broken off after signing is never called unpaid`, skip, () => ui("off", async ({ see, press, call, home, link }) => { t.m.drop = true; await call("official"); await see(/扫码/); await scan(await link(), makeWallet()); assert.doesNotMatch(await see(/先别再付/), NOTHING); await press("关闭"); await home(); await call("official"); await see(/先别再付/); assert.equal(t.paid.length, 1); }, { kind }));
}
test("phone wallet: change to another one, help for those without a wallet, all in five languages and two sizes", skip, () => ui("off", async ({ see, press, call, js, shot, cmd, home, text }) => {
  const fits = async (name) => { await wait(900); assert.deepEqual(await js(`[...document.querySelectorAll("#mid>div:not([inert]) *,#foot>div:not([inert]) *,#below>div:not([inert]) *,header *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > innerWidth + 1 || (e.closest("#foot,#mid") && b.bottom > innerHeight - 70)); }).map((e) => e.innerText || e.tagName)`), [], name); const tight = (await text()).match(TIGHT(Number(await js('document.getElementById("lang").value')))); assert.equal(tight, null, `${name}: ${tight}`); await shot(name); }, say = (i) => js(`(() => { const l = document.getElementById("lang"); l.value = ${i}; l.dispatchEvent(new Event("change")); })()`);
  const all = async (name) => { for (const [w, h] of [[1120, 760], [900, 640]]) { await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); for (let i = 0; i < 5; i++) { await say(i); await fits(`${name}-${w}-${i}`); } } await say(0); };
  await js('document.querySelector("#wallet").click()'); await see(/扫码，在钱包里确认/); await press("换一个钱包"); await see(/用哪个钱包付款[\s\S]*正在用/); await all("pick"); await press("还没有钱包"); await see(/三步就能开始/); await all("steps"); await press("关闭"); await see(/用哪个钱包付款/); await press("Bitget 钱包"); await see(/选好了/); await press("完成"); await home(); assert.equal(await js('document.querySelector("#wallet").textContent'), "Bitget 钱包"); await all("home");
  await call("official"); await see(/扫码/); await all("scan"); await press("取消"); await home(); assert.equal(t.paid.length, 0);
}, { kind: "okx" }));
