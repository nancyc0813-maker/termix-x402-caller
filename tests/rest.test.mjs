import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { BAW, buy, quote, run, t } from "./helper.mjs";

test("daily limit of 3 USD holds, also for two payments at once", async () => {
  for (let i = 0; i < 3; i++) assert.equal((await buy(["buy", "7"])).status, "paid"); await buy(["buy", "3"]); await buy(["buy", "3"]); // 2.7
  const a = await quote(["buy", "3"]), b = await quote(["buy", "1"]); const r = await Promise.all([run(["pay", a]), run(["pay", b])]);
  assert.ok(r.filter((x) => x.status === "paid").length <= 1); assert.ok(Number((await run(["limits"])).spentTodayUsd) <= 3); assert.equal((await run(["buy", "7"])).code, "over_limit");
});
test("the pass is hidden unless asked for", async () => { const r = await buy(["buy", "1"]); assert.equal(r.pass.saved, true); assert.ok(!r.text.includes("secret-")); assert.ok(!(await run(["passes"])).text.includes("secret-")); assert.ok((await run(["passes", "--reveal"])).text.includes("secret-")); });
test("get: every way of writing the path", async () => { await buy(["buy", "1"]); for (const p of ["v2/tokens", "/v2/tokens", "C:/Program Files/Git/v2/tokens", "C:\\Program Files\\Git\\v2\\tokens", `${t.base}/v2/tokens`]) assert.equal((await run(["get", p, "--query", "chain=bsc"])).answer?.path, "/v2/tokens?chain=bsc", p); });
test("get: the pass goes nowhere else", async () => { await buy(["buy", "1"]); for (const p of ["https://example.com/v2/x", "v1/pass", "v2/../v1/pass", "//example.com/v2/x", "", "http://a@127.0.0.1/v2/x"]) assert.equal((await run(["get", p])).code, "bad_input", p); });
test("get: bodies from --ids, --body and a file with a BOM", async () => {
  await buy(["buy", "1"]); assert.equal((await run(["get", "v2/tokens/price", "--ids", "0xa-bsc, 0xb-bsc"])).answer.body, '{"token_ids":["0xa-bsc","0xb-bsc"]}'); assert.equal((await run(["get", "v2/x", "--body", '{"a":1}'])).answer.body, '{"a":1}');
  const f = join(t.home, "b.json"); writeFileSync(f, '\uFEFF{"a":2}'); assert.equal((await run(["get", "v2/x", "--body-file", f])).answer.body, '{"a":2}'); assert.match((await run(["get", "v2/x", "--body", "{a:1}"])).message, /--body-file/);
});
test("get: first the pass that ends first, then the next when it is used up", async () => { await buy(["buy", "7"]); await buy(["buy", "1"]); const first = (await run(["get", "v2/a"])).answer.key; assert.match(first, /pass-2$/); t.m.usedUp = [first]; const r = await run(["get", "v2/a"]); assert.equal(r.status, "ok"); assert.match(r.answer.key, /7d/); });
test("get: no pass, expired pass, long answer", async () => { assert.equal((await run(["get", "v2/a"])).status, "pass-needed"); t.m.expiresAt = "2020-01-01T00:00:00Z"; await buy(["buy", "1"]); assert.equal((await run(["get", "v2/a"])).status, "pass-needed"); t.m.expiresAt = null; t.m.big = true; await buy(["buy", "1"]); const r = await run(["get", "v2/a"]); assert.ok(readFileSync(r.fullAnswerIn).length > 30000); });
test("wallet sign-in: link, device details, code, already connected, still creating", async () => {
  assert.match((await run(["wallet", "connect"], "off")).link, /^https:\/\/web3\.binance\.com/); for (const w of ["badlink", "nolink"]) assert.equal((await run(["wallet", "connect"], w)).code, "bad_link");
  const p = await run(["wallet", "verify", "qr1"]); assert.equal(p.status, "pairing-code-needed"); assert.deepEqual(p.signInFrom, { device: "Windows", ip: "203.0.113.5", location: "Taipei" }); assert.equal((await run(["wallet", "verify", "qr1", "--code", "ABC123"])).wallet, "CONNECTED");
  assert.equal((await run(["wallet", "connect"], "already")).wallet, "CONNECTED"); assert.equal((await run(["wallet", "connect"], "creating")).status, "waiting");
});
test("wallet verify that takes long says 'waiting', not 'refused'", async () => { const r = await run(["wallet", "verify", "qr1"], "slow"); assert.equal(r.status, "waiting", r.text); assert.match(r.next, /Run it again/); });
test("finds the wallet program next to npm, under lib, and through a starter file", async () => {
  const put = (...p) => { const d = join(t.home, ...p, "@binance", "agentic-wallet", "dist"); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "index.js"), readFileSync(BAW)); writeFileSync(join(d, "..", "package.json"), '{"type":"module"}'); };
  const bin = (name, text) => { mkdirSync(join(t.home, name), { recursive: true }); writeFileSync(join(t.home, name, "baw"), text); return { X402_BAW: "", PATH: join(t.home, name) + delimiter + join(t.home, "none"), Path: undefined }; };
  put("a", "node_modules"); assert.equal((await run(["wallet"], "ok", bin("a", "x"))).wallet, "CONNECTED");
  put("b", "lib", "node_modules"); assert.equal((await run(["wallet"], "ok", bin(join("b", "bin"), "x"))).wallet, "CONNECTED");
  put("store", "v1", "node_modules"); assert.equal((await run(["wallet"], "ok", bin("c", 'exec node "$basedir/../store/v1/node_modules/@binance/agentic-wallet/dist/index.js" "$@"'))).wallet, "CONNECTED");
  const none = { X402_BAW: "", PATH: join(t.home, "none"), Path: undefined, USERPROFILE: t.home, HOME: t.home }; assert.equal((await run(["wallet"], "ok", none)).code, "wallet_missing"); assert.equal((await run(["wallet"], "ok", { X402_BAW: join(t.home, "nope.js") })).code, "wallet_missing");
});
test("signing out: ended here, not confirmed by Binance, and not ended at all are three different answers", async () => {
  const on = join(t.home, "wallet.json.on"), out = (wallet) => run(["wallet", "disconnect"], wallet); assert.equal((await run(["wallet", "address"])).address, "0x1111111111111111111111111111111111111111");
  writeFileSync(on, ""); let r = await out("scan"); assert.deepEqual([r.status, r.wallet, r.warning], ["ok", "UNCONNECTED", undefined]);
  writeFileSync(on, ""); writeFileSync(join(t.home, "wallet.json.unsure"), ""); r = await out("scan"); assert.equal(r.status, "ok"); assert.match(r.warning, /did not confirm/); rmSync(join(t.home, "wallet.json.unsure"));
  r = await out("stuck"); assert.notEqual(r.status, "ok"); assert.equal(r.wallet, undefined); r = await out("ok"); assert.notEqual(r.status, "ok", "still signed in is never called signed out");
});
