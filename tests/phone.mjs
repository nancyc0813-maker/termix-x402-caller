// A fake phone with a fake OKX or Bitget wallet, and the meeting point for one scan, on this computer. The keys are made on the spot and hold nothing.
import { createECDH, randomBytes } from "node:crypto";
import { idOf, makeKeys, makeSession, toText } from "../skills/termix-x402-caller/app/link.mjs";
import { keccak256, paymentDigest } from "../skills/termix-x402-caller/app/signer.mjs";

const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, big = (b) => BigInt(`0x${Buffer.from(b).toString("hex")}`), h64 = (v) => v.toString(16).padStart(64, "0"), wait = (ms) => new Promise((d) => setTimeout(d, ms));
const curve = (secret) => { const e = createECDH("secp256k1"); e.setPrivateKey(secret); return e.getPublicKey(); }, over = (a) => { let [x, y, u, v] = [a % N, N, 1n, 0n]; while (x > 1n) { const q = y / x; [x, y, u, v] = [y - q * x, x, v - q * u, u]; } return ((u % N) + N) % N; };
export function makeWallet() {
  const secret = randomBytes(32), address = `0x${Buffer.from(keccak256(curve(secret).subarray(1))).toString("hex").slice(24)}`;
  return { address, sign(digest) { const k = randomBytes(32), R = curve(k), r = big(R.subarray(1, 33)) % N; let s = (over(big(k)) * (BigInt(`0x${digest}`) + r * big(secret))) % N, odd = R[64] & 1; if (s > N / 2n) { s = N - s; odd ^= 1; } return `0x${h64(r)}${h64(s)}${(27 + odd).toString(16)}`; } };
}

// The same rules as the real one: every message once, only by its writer, gone after a while.
export const relay = { rooms: new Map(), life: 360_000, down: false, spoil: null, log: [] };
export async function meet(method, path, key, body) {
  const [, id, slot] = /^\/x\/scan\/([\w-]{43})\/(\w+)$/.exec(path) || []; if (!id) return [404, {}]; relay.log.push(`${method} ${slot}`); if (relay.down) return [502, {}]; let r = relay.rooms.get(id); if (r && r.until < Date.now()) { relay.rooms.delete(id); r = null; }
  if (method === "DELETE") { if (!r || r.keys.pc !== key) return [404, {}]; relay.rooms.delete(id); return [200, {}]; } if (method === "GET") return !r ? [404, {}] : r[slot] === undefined ? [202, {}] : [200, { v: r[slot] }];
  let { v } = JSON.parse(body); if (slot === "pc") { if (r) return [409, {}]; if ((await idOf(v)) !== id) return [400, {}]; relay.rooms.set(id, { pc: v, keys: { pc: key }, until: Date.now() + relay.life }); return [200, {}]; }
  if (!r) return [404, {}]; if (r[slot] !== undefined) return [409, {}]; if (slot === "phone") r.keys.phone = key; else if (r.keys[slot === "answer" ? "phone" : "pc"] !== key) return [403, {}]; r[slot] = relay.spoil ? relay.spoil(slot, v) : v; return [200, {}];
}

// Opens the scanned link like the page on the phone does. "o" says what goes wrong.
export async function scan(link, wallet, o = {}) {
  const u = new URL(link), id = u.searchParams.get("s"), mine = toText(randomBytes(16)), call = async (slot, v) => { const r = await fetch(`${u.origin}/x/scan/${id}/${slot}`, v === undefined ? {} : { method: "POST", headers: { "content-type": "application/json", "x-scan-key": mine }, body: JSON.stringify({ v }) }); return { status: r.status, v: (await r.json()).v }; }, look = async (slot) => { for (let i = 0; i < 100; i++) { const r = await call(slot); if (r.status !== 202) return r.v; await wait(60); } };
  const pc = (await call("pc")).v; if (!pc) return { status: "expired" }; if ((await idOf(pc)) !== id) return { status: "not-that-computer" }; const keys = await makeKeys(), first = await call("phone", keys.pub); if (first.status !== 200) return { status: "taken" };
  const s = await makeSession(keys, id, pc, keys.pub), ask = await s.open("ask", await look("ask")), match = await s.match(ask.word); if (o.leave) return { status: "left", match, ask }; if (o.wait) await wait(o.wait); const now = Math.floor(Date.now() / 1000), a = ask.pays[o.pick || 0], answer = async (v) => ({ status: (await call("answer", await s.seal("answer", v))).status === 200 ? "answered" : "lost", match, ask, end: o.noEnd ? undefined : (await look("end").then((x) => x && s.open("end", x)).catch(() => null))?.end });
  if (o.no) return answer({ no: o.no, ...(o.has ? { has: o.has } : {}) });
  const auth = { from: wallet.address, to: "0x0Ce57cF5cd2D31E604213061D870969E71714023", value: a.amount, validAfter: String(now - 600), validBefore: String(now + 120), nonce: ask.nonce, ...o.auth }, signature = o.signature || wallet.sign(paymentDigest(o.token || a.asset, { name: "x", version: "1", ...o.domain }, auth)), v = { from: o.claim || wallet.address, asset: a.asset, signature, validAfter: auth.validAfter, validBefore: auth.validBefore, ...o.say }; if (o.wrap) v[o.wrap] = [v[o.wrap]];
  return answer(v);
}
