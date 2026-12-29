// Stands in for the Binance Agentic Wallet. Signs nothing real.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const a = process.argv.slice(2), mode = process.env.FAKE_WALLET || "ok", store = process.env.FAKE_STORE;
const say = (data) => { console.log(JSON.stringify({ success: true, data })); process.exit(0); };
const opt = (n) => a[a.indexOf("--" + n) + 1];
const FROM = "0x1111111111111111111111111111111111111111", now = Math.floor(Date.now() / 1000);
if (a[0] === "wallet" && mode === "expired") { console.log(JSON.stringify({ success: false, error: { message: "HTTP 401" } })); process.exit(1); }
const fail = (name, message) => { console.log(JSON.stringify({ success: false, error: { code: 1, name, message } })); process.exit(1); };
if (mode === "tooold") fail("CLI_VERSION_UNSUPPORTED", "Your Binance Agentic Wallet CLI is out of date. Please upgrade it to the latest version and sign in again.");
if (a[0] === "wallet" && a[1] === "address") say({ addresses: [{ chain: "bsc", address: FROM }, { chain: "base", address: FROM }] });
if (a[0] === "auth" && a[1] === "signout") { if (mode === "stuck") fail("NETWORK", "Could not sign out"); rmSync(store + ".on", { force: true }); say(existsSync(store + ".unsure") ? { status: "SUCCESS", serverLogout: "UNCONFIRMED" } : { status: "SUCCESS" }); }
if (a[0] === "auth" && a[1] === "verify") { // the wallet program's own words, version 1.13.3
  if (mode === "wrongcode") fail("PAIRING_CODE_INVALID", "Incorrect code"); if (mode === "locked") fail("PAIRING_LOCKED", "Incorrect code entered 3 times. This sign-in has been cancelled. To sign in, please start again.");
  if (mode === "over") fail("LOGIN_EXPIRED", "This sign-in expired after 5 minutes. Please start a new sign-in."); if (mode === "notyet") fail("LOGIN_WAITING_CONFIRM", "Not confirmed in your Binance app yet. Confirm the sign-in in the app, then enter the pairing code.");
}
if (mode === "scan" && a[0] !== "x402-payment") { // signs in for real: scan, 6 characters, connected
  if (a[0] === "wallet") say({ status: existsSync(store + ".on") ? "CONNECTED" : "UNCONNECTED" });
  if (a[1] === "signin") say({ urlForWeb: "https://web3.binance.com/en/wallet-login?qr=0123456789abcdef", qrCodeId: "qr1" });
  if (opt("code") === "WRONG1") { console.log(JSON.stringify({ success: false, error: { name: "PAIRING_CODE_INVALID", message: "Incorrect code" } })); process.exit(1); }
  const bad = { PHONE1: ["LOGIN_WAITING_CONFIRM", "Not confirmed in your Binance app yet."], CANCEL: ["LOGIN_CANCELLED", "This sign-in was cancelled in your Binance app."], LOCKED: ["PAIRING_LOCKED", "Incorrect code entered 3 times. This sign-in has been cancelled."], EXPIRE: ["LOGIN_EXPIRED", "This sign-in expired after 5 minutes."] }[opt("code")]; if (bad) fail(...bad);
  if (a.includes("--code")) { writeFileSync(store + ".on", ""); say({ status: "SUCCESS" }); }
  await new Promise((d) => setTimeout(d, 2500)); say({ status: "PAIRING_REQUIRED", os: "iPhone", ip: "203.0.113.5", location: "Taipei", attemptsLeft: 5 });
}
if (a[0] === "wallet") say({ status: mode === "creating" ? "CREATING" : ["off", "badlink", "already", "slow", "nolink"].includes(mode) ? "UNCONNECTED" : "CONNECTED" });
else if (a[0] === "auth" && a[1] === "signin") say(mode === "already" ? { status: "ALREADY_CONNECTED" } : mode === "nolink" ? {} : { urlForWeb: mode === "badlink" ? "https://binance.com.evil.test/x" : "https://web3.binance.com/x", qrCodeId: "qr1" });
else if (a[0] === "auth") { if (mode === "slow") setInterval(() => {}, 1000); else say(a.includes("--code") ? { status: "SUCCESS" } : { status: "PAIRING_REQUIRED", os: "Windows", ip: "203.0.113.5", location: "Taipei", attemptsLeft: 5 }); }
else if (a[1] === "preview") {
  const t = JSON.parse(Buffer.from(opt("paymentRequirements"), "base64")); writeFileSync(store, JSON.stringify(t));
  say({ paymentId: "p1", options: t.accepts.map((x, i) => ({ index: i, status: ["poor", "blank"].includes(mode) ? "NOT_SIGNABLE" : "READY_TO_SIGN", reasons: ["poor", "blank"].includes(mode) ? ["INSUFFICIENT_BALANCE"] : [], tokenAddress: mode === "blank" ? null : x.asset, payTo: x.payTo, amount: mode === "raw" ? x.amount : String(Number(x.amount) / 1e18), userWalletAddress: FROM, needApproveFirst: mode === "approve" })) });
} else {
  const t = JSON.parse(readFileSync(store, "utf8")), x = t.accepts[Number(opt("selectedIndex"))];
  const auth = { from: FROM, to: x.payTo, value: x.amount, validAfter: "0", validBefore: String(now + Number(process.env.FAKE_VALID || 100)), nonce: "0x" + randomBytes(32).toString("hex") };
  if (mode === "slowsign") await new Promise((d) => setTimeout(d, 900));
  if (mode === "evil") auth.to = "0x2222222222222222222222222222222222222222";
  if (mode === "greedy") auth.value = "9" + x.amount;
  if (mode === "forever") auth.validBefore = String(now + 86400 * 365);
  if (mode === "later") auth.validAfter = String(now + 3600);
  if (mode === "otherwallet") auth.from = "0x5555555555555555555555555555555555555555";
  const accepted = { ...x, ...{ accAsset: { asset: "0x55d398326f99059fF775485246999027B3197955" }, accPayTo: { payTo: auth.from }, accAmount: { amount: "1" }, accNetwork: { network: "eip155:1" } }[mode] };
  say({ paymentHeaderName: mode === "header" ? "X-PAYMENT" : "PAYMENT-SIGNATURE", paymentHeaderValue: Buffer.from(JSON.stringify({ x402Version: 2, resource: t.resource, accepted, payload: { signature: "0xfake", authorization: auth, ...(mode === "permit" ? { permit2Authorization: { from: FROM } } : {}), ...(mode === "extra" ? { note: "x" } : {}) }, ...(mode === "extra" ? { other: 1, extensions: { erc20ApprovalGasSponsoring: { info: "0xapproval" } } } : {}) })).toString("base64"), signatureExpiresAt: 1 });
}
