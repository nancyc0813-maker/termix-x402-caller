// A fake TermiX, a fake seller and a fake chain on this computer. No money, no internet.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, beforeEach } from "node:test";
import { fileURLToPath } from "node:url";
import { meet, relay } from "./phone.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const SCRIPT = join(here, "../skills/termix-x402-caller/scripts/x402.mjs"), BAW = join(here, "fake-baw.mjs");
export const PAYTO = "0x0Ce57cF5cd2D31E604213061D870969E71714023", OTHER = "0x3333333333333333333333333333333333333333", USD1 = "0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d", U = "0xcE24439F2D9C6a2289F741120FE202248B666666", USDT = "0x55d398326f99059fF775485246999027B3197955";
export const HASH = "a".repeat(64), t = { base: "", home: "", m: null, paid: [], sold: new Set(), asked: [], unpaidBytes: 0, hits: [] };
const enc = (v) => Buffer.from(JSON.stringify(v)).toString("base64");
const PRICE = { "/v1/check": "3000000000000000", "/v1/pass": "100000000000000000", "/v1/pass/3d": "300000000000000000", "/v1/pass/7d": "700000000000000000" };
export const accept = (path, o = {}) => ({ scheme: "exact", network: "eip155:56", amount: PRICE[path], asset: USD1, payTo: PAYTO, maxTimeoutSeconds: 120, extra: { name: "x", version: "1" }, ...o });
let server;
before(async () => {
  server = createServer((q, r) => {
    if (q.url.startsWith("/x/scan/")) { let b = ""; q.on("data", (d) => (b += d)); q.on("end", async () => { const [code, v] = await meet(q.method, q.url, q.headers["x-scan-key"], b); r.writeHead(code, { "content-type": "application/json" }); r.end(JSON.stringify(v)); }); return; }
    t.hits.push(q.url); const parts = []; q.on("data", (d) => parts.push(d)); q.on("end", () => {
      const body = Buffer.concat(parts), u = new URL(q.url, t.base), m = t.m, json = (c, v, h = {}) => { r.writeHead(c, { "content-type": "application/json", ...h }); r.end(typeof v === "string" ? v : JSON.stringify(v)); };
      if (u.pathname === "/market/lookup") {
        if (m.marketDown) return json(500, {}); if (!m.listed) return json(200, []);
        const url = u.searchParams.get("url"), path = new URL(url).pathname;
        return json(200, [{ method: u.searchParams.get("method"), endpointUrl: url, listed: !m.taken, webUrl: m.webUrl || "https://www.agent.family/x402/services/abc", payment: { network: "eip155:56", asset: USD1, assetSymbol: "USD1", amount: PRICE[path], payTo: PAYTO, alsoAccepts: [], ...m.listing } }]);
      }
      if (u.pathname.startsWith("/rpc/")) { // two nodes; the chain only knows payments that were really sent to it
        const node = Number(u.pathname.slice(5)), pick = (v) => (Array.isArray(v) ? v[node] : v), moved = pick(m.moved), c = JSON.parse(body); if (moved === null) return json(500, {});
        const at = pick(m.chainTime) ?? Math.floor(Date.now() / 1000); if (c.method === "eth_getBlockByNumber") return json(200, { result: { number: "0x64", timestamp: "0x" + at.toString(16) } });
        if (c.method === "eth_call" && c.params[0].data.startsWith("0x70a08231")) return m.balance === null ? json(500, {}) : json(200, { result: "0x" + (m.balance?.[c.params[0].to] ?? 10n ** 19n).toString(16).padStart(64, "0") });
        const right = c.method === "eth_call" && c.params[1] === "0x64" && c.params[0].to === USD1.toLowerCase() && t.paid.some((p) => p.auth && c.params[0].data === "0xe94a0102" + p.auth.from.slice(2).padStart(64, "0") + p.auth.nonce.slice(2));
        return right ? json(200, { result: "0x" + (moved ? "1" : "0").padStart(64, "0") }) : json(200, { error: { message: "execution reverted" } });
      }
      if (u.pathname.startsWith("/v2/")) { const key = q.headers["x-api-key"]; if (m.usedUp?.includes(key)) return json(429, {}); if (!/^secret-/.test(key || "")) return json(401, {}); return json(200, { key, path: u.pathname + u.search, body: body.toString(), ...(m.big ? { big: "x".repeat(30000) } : {}) }, { "x-units-used": "5" }); }
      const sig = q.headers["payment-signature"], receipt = q.headers["x-receipt"], path = u.pathname;
      const pass = () => ({ pass: `secret-${path}-${t.paid.length}`, days: 1, expiresAt: m.expiresAt || (path.endsWith("7d") ? "2099-07-01T00:00:00Z" : "2099-01-01T00:00:00Z") });
      if (m.redirect && !u.searchParams.has("moved")) { r.writeHead(302, { location: `${t.base}${path}?moved=1` }); return r.end(); } // the new place would ask for the right price
      if (m.free) return json(200, path === "/v1/check" ? { verdict: m.verdict || "clean", ...m.answer } : pass());
      if (m.gone) return json(410, { error: "Sales have ended" });
      const hash = /json/.test(q.headers["content-type"] || "") && /^[0-9a-f]{64}$/.test(JSON.parse(body || "{}").sha256 || "");
      if (q.method === "POST" && !hash && body.readUInt32LE?.(0) !== 0x04034b50) return json(400, { error: "no_file", charged: false });
      if (!sig && receipt) { t.asked.push({ path, method: q.method, type: q.headers["content-type"] }); return m.late ? json(200, { message: "please wait" }) : t.sold.has(receipt) ? json(200, path === "/v1/check" ? { verdict: "clean" } : pass()) : json(402, { error: "Payment required" }); }
      if (!sig) { if (!hash) t.unpaidBytes += body.length; return json(402, {}, { "payment-required": enc({ x402Version: 2, resource: { url: u.href }, accepts: (m.accepts || [{}, { asset: U }, { asset: USDT, extra: { assetTransferMethod: "permit2" } }]).map((o) => accept(path, o)) }) }); }
      t.paid.push({ path: path + u.search, body, type: q.headers["content-type"], receipt, auth: JSON.parse(Buffer.from(sig, "base64")).payload.authorization, whole: JSON.parse(Buffer.from(sig, "base64")) });
      const ok = { "payment-response": enc({ success: true, transaction: "0x" + "b".repeat(64) }) };
      if (m.hang) return; if (m.drop) { if (m.drop === "sold") t.sold.add(receipt); return q.socket.destroy(); }
      if (m.empty) return json(200, { message: "please wait" }, m.empty === "bare" ? {} : ok); if (m.refuse) return json(m.refuse, { error: "no" }, m.refuseProof === undefined ? {} : { "payment-response": enc({ success: m.refuseProof, transaction: "0x" + "b".repeat(64) }) }); if (m.wait) { setTimeout(() => json(200, { verdict: "clean" }, ok), m.wait); return; }
      if (path === "/v1/check") { if (m.binary) { r.writeHead(200, { "content-type": "image/png", ...ok }); return r.end(Buffer.alloc(500, 7)); } return json(200, { ok: true, verdict: m.verdict || "clean", ...m.answer, ...(m.big ? { big: "x".repeat(30000) } : {}) }, ok); }
      t.sold.add(receipt); if (m.slow) return setTimeout(() => json(200, pass(), ok), m.slow); json(200, pass(), ok);
    });
  });
  await new Promise((d) => server.listen(0, "127.0.0.1", d)); t.base = `http://127.0.0.1:${server.address().port}`;
});
const clean = () => { if (t.home) rmSync(t.home, { recursive: true, force: true, maxRetries: 15, retryDelay: 100 }); };
beforeEach(() => { clean(); t.home = mkdtempSync(join(tmpdir(), "x402-")); t.m = { listed: true, moved: false }; t.paid = []; t.sold = new Set(); t.asked = []; t.hits = []; Object.assign(relay, { rooms: new Map(), life: 360_000, down: false, spoil: null, log: [] }); t.unpaidBytes = 0; });
after(() => { server.closeAllConnections(); server.close(); clean(); });

export function start(args, wallet = "ok", env = {}) {
  const c = spawn(process.execPath, [SCRIPT, ...args], { env: { ...process.env, X402_TEST: "1", X402_TEST_ORIGIN: t.base, X402_BAW: BAW, X402_HOME: join(t.home, "h"), FAKE_WALLET: wallet, FAKE_STORE: join(t.home, "wallet.json"), ...env } });
  let out = "", err = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d));
  c.result = new Promise((done) => c.on("close", () => { let j = {}; try { j = JSON.parse(out); } catch {} done({ ...j, text: out, err }); })); c.err = () => err; return c;
}
export const run = (...a) => start(...a).result;
export const codeOf = (r) => { assert.equal(r.status, "confirm-required", r.text); return r.next.match(/pay ([0-9a-f]{8})/)[1]; };
export const quote = async (args, w) => codeOf(await run(args, w));
export const buy = async (args, w, env) => run(["pay", await quote(args, w)], w, env);
export const zip = (name = "a.skill", extra = "") => { const f = join(t.home, name); writeFileSync(f, Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.from("test package ".repeat(5) + extra)])); return f; };
