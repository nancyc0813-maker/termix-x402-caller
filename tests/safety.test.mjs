import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { SCRIPT, buy, quote, run, t, zip } from "./helper.mjs";
const home = (...p) => join(t.home, "h", ...p), state = () => JSON.parse(readFileSync(home("state.json"), "utf8"));
const deadPid = () => String(spawnSync(process.execPath, ["-e", ""]).pid);

test("one code pays once, even with a left-over lock and several commands at the same moment", async () => {
  for (let i = 0; i < 6; i++) {
    const c = await quote(["check"]), before = t.paid.length; writeFileSync(home("lock"), deadPid());
    const r = await Promise.all([1, 2, 3, 4].map(() => run(["pay", c]))); assert.ok(r.filter((x) => x.status === "paid").length <= 1, r.map((x) => x.text).join());
    if (!r.some((x) => x.status === "paid")) assert.ok(["paid", "no_quote"].includes(((x) => x.code || x.status)(await run(["pay", c])))); // nobody got in: the code is still good
    assert.ok(t.paid.length - before <= 1); assert.equal(state().payments.length, t.paid.length); assert.deepEqual(readdirSync(home()).filter((f) => f.startsWith("lock")), []);
  }
});
test("a code that was already started is not signed again, whatever the records say", async () => { const c = await quote(["check"]); mkdirSync(home("used"), { recursive: true }); writeFileSync(home("used", c), ""); assert.equal((await run(["pay", c])).code, "no_quote"); assert.equal(t.paid.length, 0); });
test("the daily limit is checked again when paying", async () => { for (const d of ["7", "7", "7", "3", "3"]) assert.equal((await buy(["buy", d])).status, "paid"); const a = await quote(["buy", "3"]), b = await quote(["buy", "3"]); assert.equal((await run(["pay", a])).status, "paid"); assert.equal((await run(["pay", b])).code, "over_limit"); assert.equal(t.paid.length, 6); });
test("a code lasts 10 minutes", async () => { const c = await quote(["check"]), s = state(), left = s.quotes[c].until - Date.now(); assert.ok(left > 9 * 60_000 && left <= 10 * 60_000); s.quotes[c].until = Date.now() - 1; writeFileSync(home("state.json"), JSON.stringify(s)); assert.equal((await run(["pay", c])).code, "quote_expired"); assert.equal(t.paid.length, 0); });
test("the highest price of every product", async () => { t.m.listed = false; for (const [args, top] of [[["check"], "3000000000000000"], [["check", "--sha256", "a".repeat(64)], "3000000000000000"], [["check", "--file", zip()], "3000000000000000"], [["buy", "1"], "100000000000000000"], [["buy", "3"], "300000000000000000"], [["buy", "7"], "700000000000000000"]]) { t.m.accepts = [{ amount: String(BigInt(top) + 1n) }]; assert.equal((await run(args)).code, "terms_changed", args.join(" ")); t.m.accepts = [{ amount: top }]; assert.equal((await run(args)).status, "confirm-required", args.join(" ")); } });
test("another kind of payment header is not sent", async () => { assert.equal((await buy(["check"], "header")).code, "wallet_error"); assert.equal(t.paid.length, 0); });
test("redirects are not followed", async () => { t.m.redirect = true; assert.equal((await run(["check"])).code, "not_402"); });
test("a token name from inside JavaScript is not a token", async () => { t.m.listed = false; for (const asset of ["constructor", "__proto__", "toString"]) { t.m.accepts = [{ asset }]; assert.equal((await run(["check"])).code, "terms_changed", asset); } });
test("paid but no pass in the answer: recover keeps asking until it is there", async () => {
  t.m.empty = true; const r = await buy(["buy", "1"]); assert.equal(r.status, "paid-no-answer", r.text); assert.match(r.next, /Do NOT pay again/); t.m.late = true; assert.equal((await run(["recover", r.paymentId])).status, "paid-no-answer");
  t.m.late = false; t.sold.add(t.paid[0].receipt); assert.equal((await run(["recover", r.paymentId])).status, "paid"); assert.equal((await run(["get", "v2/a"])).status, "ok"); assert.equal(t.paid.length, 1); assert.equal((await run(["limits"])).spentTodayUsd, "0.1");
});
test("recover: a check result by receipt, also for a file that is gone or changed", async () => {
  t.m.drop = "sold"; const a = await buy(["check"]); assert.equal((await run(["recover", a.paymentId])).answer?.verdict, "clean"); const f = zip(), b = await buy(["check", "--file", f]);
  zip("a.skill", "changed"); const x = await run(["recover", b.paymentId]); assert.equal(x.answer?.verdict, "clean", x.text); assert.deepEqual(t.asked.map((q) => q.type), [undefined, "application/json"]);
  const c = await buy(["check", "--file", f]); assert.equal((await run(["recover", c.paymentId])).status, "paid"); assert.equal(t.asked[2].type, "application/zip"); assert.equal(t.paid.length, 3);
});
test("recover: 'not charged' needs both nodes, and both past the end of the signature", async () => {
  t.m.drop = true; const r = await buy(["check"]), end = Number(t.paid[0].auth.validBefore), ask = async () => (await run(["recover", r.paymentId])).status;
  for (const [moved, chainTime] of [[false, [end + 60, end - 10]], [[false, null], end + 60], [[null, false], end + 60]]) { t.m.moved = moved; t.m.chainTime = chainTime; assert.equal(await ask(), "unclear"); }
  t.m.moved = [false, true]; t.m.chainTime = end + 60; assert.equal(await ask(), "paid-no-answer");
});
test("a free answer: nothing paid, the pass is kept and not shown", async () => { t.m.free = true; const r = await run(["buy", "1"]); assert.equal(r.status, "free"); assert.ok(!r.text.includes("secret-")); assert.equal((await run(["get", "v2/a"])).status, "ok"); assert.equal((await run(["check"])).answer.verdict, "clean"); });
test("a damaged record: passes still work and a backup is named", async () => { await buy(["buy", "1"]); await quote(["check"]); writeFileSync(home("state.json"), "{"); assert.equal((await run(["get", "v2/a"])).status, "ok"); assert.equal((await run(["passes"])).passes.length, 1); const r = await run(["check"]); assert.equal(r.code, "records_unreadable"); assert.match(r.message, /state\.backup\.json/); });
test("a folder that cannot be written is not called busy", async () => { mkdirSync(home("lock"), { recursive: true }); assert.equal((await run(["check"])).code, "cannot_write"); });
test("an ended sign-in can be renewed", async () => { assert.equal((await run(["check"], "expired")).status, "wallet-needed"); assert.equal((await run(["wallet", "connect"], "expired")).status, "sign-in"); });
test("the wallet's own reasons are shown, also without token details", async () => { const r = await run(["check"], "blank"); assert.equal(r.status, "cannot-pay-yet"); assert.deepEqual(r.walletSays[0].reasons, ["INSUFFICIENT_BALANCE"]); });
test("Chinese file names survive Windows PowerShell", async () => { const r = await run(["check", "--file", zip("中文é.skill")]); assert.equal(r.willUpload.name, "中文é.skill"); if (process.platform === "win32") assert.match(r.text, /^[\x00-\x7f]*$/); });
