import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OTHER, buy, quote, run, start, t, zip } from "./helper.mjs";

test("official check: paid, verdict explained, answer kept", async () => { t.m.verdict = "malicious"; const r = await buy(["check"]); assert.equal(r.status, "paid", r.text); assert.match(r.meaning, /Do NOT install/); assert.match(r.explorer, /bscscan/); assert.equal(JSON.parse(readFileSync(r.savedIn)).verdict, "malicious"); assert.match(r.err, /"paymentId"/); });
test("file check uploads exactly the agreed file", async () => { const f = zip(), r = await buy(["check", "--file", f]); assert.equal(r.status, "paid", r.text); assert.ok(t.paid[0].body.equals(readFileSync(f))); assert.equal(t.paid[0].type, "application/zip"); });
test("a file changed after the yes is not sent", async () => { const c = await quote(["check", "--file", zip()]); zip("a.skill", "changed"); assert.equal((await run(["pay", c])).code, "file_changed"); assert.equal(t.paid.length, 0); });
test("binary and very long answers are kept whole", async () => {
  t.m.binary = true; let r = await buy(["check"]); assert.equal(r.status, "paid-no-answer"); assert.equal(readFileSync(r.fullAnswerIn).length, 500);
  t.sold.add(t.paid[0].receipt); assert.equal((await run(["recover", r.paymentId])).verdict, "clean"); t.m.binary = false; t.m.big = true; r = await buy(["check"]); assert.ok(readFileSync(r.fullAnswerIn).length > 30000);
});
test("a full disk after paying still says paid and shows the answer", async () => { const c = await quote(["check"]); writeFileSync(join(t.home, "h", "results"), "in the way"); const r = await run(["pay", c]); assert.equal(r.status, "paid", r.text); assert.equal(r.answer.verdict, "clean"); assert.match(r.problems[0], /Saving the answer failed/); });
test("a code works once; made-up codes pay nothing", async () => { const c = await quote(["check"]); await run(["pay", c]); for (const x of [c, "deadbeef", "constructor", "__proto__"]) assert.equal((await run(["pay", x])).code, "no_quote"); assert.equal(t.paid.length, 1); });
test("terms changed after the yes", async () => { const c = await quote(["check"]); t.m.accepts = [{ payTo: OTHER }]; assert.equal((await run(["pay", c])).code, "terms_changed"); t.m.accepts = null; t.m.listed = false; const d = await quote(["check"]); t.m.accepts = [{ amount: "2000000000000000" }]; assert.equal((await run(["pay", d])).code, "terms_changed"); assert.equal(t.paid.length, 0); });
for (const w of ["evil", "greedy", "forever", "otherwallet", "accAsset", "accPayTo", "accAmount", "accNetwork", "permit"]) test(`a wrong signature is never sent (${w})`, async () => { assert.equal((await buy(["check"], w)).code, "signature_mismatch"); assert.equal(t.paid.length, 0); });
test("amounts in either unit", async () => assert.equal((await buy(["check"], "raw")).status, "paid"));
test("killed while paying: the id was shown, the lock opens at once, no second payment", async () => {
  const c = await quote(["check"]), spare = await quote(["check"]); t.m.hang = true; const p = start(["pay", c]);
  while (!t.paid.length) await new Promise((r) => setTimeout(r, 20)); const id = JSON.parse(p.err()).paymentId;
  const busy = await run(["pay", spare]); assert.equal(busy.code, "busy"); assert.equal(busy.openPayments[0].paymentId, id);
  p.kill("SIGKILL"); await p.result; t.m.hang = false;
  const q = await run(["check"]); assert.equal(q.code, "open_payment"); assert.equal(q.paymentId, id); assert.equal((await run(["pay", spare])).code, "open_payment"); assert.equal(t.paid.length, 1);
});
test("unclear payment blocks the same product only", async () => { t.m.drop = true; const r = await buy(["buy", "1"]); assert.equal(r.status, "unclear"); assert.match(r.next, /Do NOT pay again/); assert.equal((await run(["buy", "7"])).code, "open_payment"); assert.equal((await run(["check"])).status, "confirm-required"); });
test("recover: pass by receipt, no second payment, spending still counted", async () => { t.m.drop = "sold"; const r = await buy(["buy", "1"]); t.m.drop = false; const x = await run(["recover", r.paymentId]); assert.equal(x.status, "paid", x.text); assert.equal(t.paid.length, 1); assert.equal((await run(["limits"])).spentTodayUsd, "0.1"); assert.equal((await run(["get", "v2/a"])).status, "ok"); });
test("recover: money moved but the answer is lost", async () => { t.m.drop = true; const r = await buy(["check"]); t.m.moved = true; assert.equal((await run(["recover", r.paymentId])).status, "paid-no-answer"); t.m.drop = false; t.m.moved = false; t.m.chainTime = 9e9; assert.equal((await run(["recover", r.paymentId])).status, "paid-no-answer"); t.m.moved = null; assert.equal((await run(["recover", r.paymentId])).status, "paid-no-answer"); assert.equal((await run(["check"])).code, "open_payment"); assert.equal((await run(["limits"])).spentTodayUsd, "0.003"); });
test("recover: wait while valid, not charged once expired, then counted again if it was paid after all", async () => {
  t.m.drop = true; const r = await buy(["buy", "1"]); let x = await run(["recover", r.paymentId]); assert.equal(x.status, "unclear"); assert.ok(x.tryAgainAfter);
  const end = Number(t.paid[0].auth.validBefore); t.m.chainTime = end + 20; assert.equal((await run(["recover", r.paymentId])).status, "unclear"); t.m.chainTime = end + 60; t.m.moved = null; assert.equal((await run(["recover", r.paymentId])).status, "unclear"); t.m.moved = false;
  x = await run(["recover", r.paymentId]); assert.equal(x.status, "not-charged", x.text); assert.equal((await run(["limits"])).spentTodayUsd, "0"); t.m.drop = false; assert.equal((await run(["buy", "1"])).status, "confirm-required");
  t.sold.add(t.paid[0].receipt); assert.equal((await run(["recover", r.paymentId])).status, "paid"); assert.equal((await run(["limits"])).spentTodayUsd, "0.1");
});
test("an error answer after paying is not 'refused'", async () => { t.m.refuse = 400; const r = await buy(["check"]); assert.equal(r.status, "not-delivered"); assert.match(r.next, /Do NOT pay again/); assert.equal((await run(["check"])).code, "open_payment"); });
test("a damaged record stops payments", async () => { const c = await quote(["check"]); writeFileSync(join(t.home, "h", "state.json"), "{"); assert.equal((await run(["pay", c])).code, "records_unreadable"); assert.equal(t.paid.length, 0); });
