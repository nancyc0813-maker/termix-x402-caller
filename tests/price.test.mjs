import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { HASH, OTHER, PAYTO, SCRIPT, U, USDT, codeOf, run, t, zip } from "./helper.mjs";

test("list shows only the six fixed products with live prices", async () => { const r = await run(["list"]); assert.deepEqual(r.apis.map((a) => a.command.split(" ")[0]), ["check", "check", "check", "buy", "buy", "buy"]); assert.match(r.apis[0].price, /0\.003 USD1/); assert.equal(r.apis.some((a) => a.problem), false, r.text); });
test("a price check pays nothing and shows amount, full address and TermiX status", async () => { const r = await run(["buy", "1"]); codeOf(r); assert.equal(r.pay, "0.1 USD1"); assert.equal(r.payTo, PAYTO); assert.match(r.termix, /Matches/); assert.equal(t.paid.length, 0); });
test("no way to search the market or call another address", async () => { for (const a of [["search", "x"], ["call", "https://example.com"], ["limits", "--daily", "1000"], ["check", "https://example.com"], ["buy", "https://example.com"], ["buy", "1", "--allow-approve"]]) assert.equal((await run(a)).code, "bad_input", a.join(" ")); });
for (const [name, o] of [["higher price", { amount: "3000000000000001" }], ["zero price", { amount: "0" }], ["other address", { payTo: OTHER }], ["other token", { asset: USDT }], ["other chain", { network: "eip155:8453" }], ["approval-type payment", { extra: { assetTransferMethod: "permit2" } }], ["very long validity", { maxTimeoutSeconds: 86400 }]])
  test(`refuses: ${name}`, async () => { t.m.listed = false; t.m.accepts = [o]; assert.equal((await run(["check"])).code, "terms_changed"); });
test("refuses when TermiX lists another price or address", async () => { t.m.listing = { amount: "1" }; assert.equal((await run(["check"])).code, "terms_changed"); t.m.listing = { payTo: OTHER }; assert.equal((await run(["check"])).code, "terms_changed"); });
test("says so when not listed or TermiX is down", async () => { t.m.listed = false; assert.match((await run(["check"])).termix, /Not listed/); t.m.listed = true; t.m.marketDown = true; assert.match((await run(["check"])).termix, /did not answer/); });
test("--token U", async () => { t.m.listed = false; assert.equal((await run(["check", "--token", "U"])).pay, "0.003 U"); assert.equal((await run(["check", "--token", "USDT"])).code, "bad_input"); });
test("hash and file are checked here first", async () => {
  assert.equal((await run(["check", "--sha256", "xyz"])).code, "bad_input"); codeOf(await run(["check", "--sha256", HASH.toUpperCase()]));
  const bad = join(t.home, "b.skill"); writeFileSync(bad, "hello, this is not a zip file at all"); assert.match((await run(["check", "--file", bad])).message, /not a \.skill/);
  writeFileSync(bad, Buffer.alloc(10 * 1024 * 1024 + 1)); assert.match((await run(["check", "--file", bad])).message, /10 MB/); assert.equal((await run(["check", "--file", join(t.home, "none")])).code, "bad_input");
});
test("a file is shown before it is uploaded", async () => { const r = await run(["check", "--file", zip()]); codeOf(r); assert.equal(r.willUpload.name, "a.skill"); assert.match(r.willUpload.sha256, /^[0-9a-f]{64}$/); assert.ok(r.willUpload.bytes > 0); assert.equal(t.unpaidBytes, 0); });
test("wallet off: price first, then how to go on", async () => { const r = await run(["check"], "off"); assert.equal(r.status, "wallet-needed"); assert.deepEqual(r.price, ["0.003 USD1"]); assert.match(r.next, /same command again/); });
test("empty wallet: names the coins it needs; approvals are never used", async () => { const r = await run(["check"], "poor"); assert.equal(r.status, "cannot-pay-yet"); assert.match(r.next, /0\.003 USD1/); assert.equal((await run(["check"], "approve")).status, "cannot-pay-yet"); });
test("sales ended", async () => { t.m.gone = true; assert.equal((await run(["buy", "1"])).code, "sales_ended"); });
test("the fixed values in the script", () => { const s = readFileSync(SCRIPT, "utf8"); assert.ok(s.includes(`PAY_TO = "${PAYTO}"`)); assert.equal(s.match(/https:\/\/termix-skill-check/g).length, 1); assert.ok(!/0x55d398326f99059ff/i.test(s) && !/config\.json/.test(s)); assert.ok(s.toLowerCase().includes(U.toLowerCase())); });
test("test mode only reaches this computer", async () => assert.equal((await run(["list"], "ok", { X402_TEST_ORIGIN: "https://example.com" })).code, "bad_test_setup"));
test("five coins on offer: only USD1 and U are used, the others are skipped quietly", async () => {
  t.m.listed = false; const five = [{}, { asset: U }, { asset: "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409" }, { asset: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", extra: { assetTransferMethod: "permit2" } }, { asset: USDT, extra: { assetTransferMethod: "permit2" } }];
  for (const accepts of [five, [...five].reverse()]) {
    t.m.accepts = accepts;
    for (const args of [["check"], ["check", "--file", zip()]]) {
      assert.deepEqual((await run(args, "off")).price.sort(), ["0.003 U", "0.003 USD1"]);
      const r = await run(args), code = codeOf(r); assert.doesNotMatch(r.text, /FDUSD|USDC|USDT|permit2/i);
      assert.equal(JSON.parse(readFileSync(join(t.home, "wallet.json"))).accepts.length, 2); assert.equal((await run(["pay", code])).status, "paid");
    }
    assert.equal((await run(["check", "--token", "U"])).pay, "0.003 U");
  }
  t.m.accepts = five.slice(2); assert.equal((await run(["check"])).code, "terms_changed");
});
