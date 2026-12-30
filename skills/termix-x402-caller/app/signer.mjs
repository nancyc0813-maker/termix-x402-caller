// Whose signature is it? Works out the address behind a signed payment (EIP-712, EIP-3009) from public values only. It cannot sign.
const M64 = (1n << 64n) - 1n, turn = (x, n) => (n ? ((x << BigInt(n)) | (x >> BigInt(64 - n))) & M64 : x);
const ROUND = [], SHIFT = Array(25).fill(0); { let r = 1; for (let i = 0; i < 24; i++) { let c = 0n; for (let j = 0; j < 7; j++) { if (r & 1) c |= 1n << BigInt((1 << j) - 1); r = r & 0x80 ? ((r << 1) ^ 0x171) : r << 1; } ROUND.push(c); } let x = 1, y = 0; for (let i = 0; i < 24; i++) { SHIFT[x + 5 * y] = (((i + 1) * (i + 2)) / 2) % 64; [x, y] = [y, (2 * x + 3 * y) % 5]; } }
export function keccak256(bytes) {
  const size = 136, whole = new Uint8Array((Math.floor(bytes.length / size) + 1) * size); whole.set(bytes); whole[bytes.length] ^= 1; whole[whole.length - 1] ^= 0x80; let a = Array(25).fill(0n); const view = new DataView(whole.buffer);
  for (let at = 0; at < whole.length; at += size) {
    for (let i = 0; i < size / 8; i++) a[i] ^= view.getBigUint64(at + i * 8, true);
    for (const rc of ROUND) {
      const c = [0, 1, 2, 3, 4].map((x) => a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20]); a = a.map((v, i) => v ^ c[(i + 4) % 5] ^ turn(c[(i + 1) % 5], 1));
      const b = Array(25); for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) b[y + 5 * ((2 * x + 3 * y) % 5)] = turn(a[x + 5 * y], SHIFT[x + 5 * y]);
      a = b.map((v, i) => { const y = i - (i % 5); return v ^ (~b[y + ((i + 1) % 5)] & M64 & b[y + ((i + 2) % 5)]); }); a[0] ^= rc;
    }
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer); for (let i = 0; i < 4; i++) o.setBigUint64(i * 8, a[i], true); return out;
}
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""), raw = (h) => Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16)), word = (v) => (typeof v === "string" && v.startsWith("0x") ? v.slice(2).toLowerCase() : BigInt(v).toString(16)).padStart(64, "0"), hash = (h) => hex(keccak256(raw(h))), said = (s) => hex(keccak256(new TextEncoder().encode(s)));
// secp256k1, public arithmetic only
const P = 2n ** 256n - 2n ** 32n - 977n, N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n];
const mod = (a, m = P) => ((a % m) + m) % m, power = (b, e, m) => { let r = 1n; for (b = mod(b, m); e; e >>= 1n, b = (b * b) % m) if (e & 1n) r = (r * b) % m; return r; }, over = (a, m = P) => { let [x, y, u, v] = [mod(a, m), m, 1n, 0n]; while (x > 1n) { const q = y / x; [x, y, u, v] = [y - q * x, x, v - q * u, u]; } return mod(u, m); };
const add = (a, b) => { if (!a || !b) return a || b; if (a[0] === b[0] && mod(a[1] + b[1]) === 0n) return null; const s = a[0] === b[0] ? mod(3n * a[0] * a[0] * over(2n * a[1])) : mod((b[1] - a[1]) * over(b[0] - a[0])), x = mod(s * s - a[0] - b[0]); return [x, mod(s * (a[0] - x) - a[1])]; };
const times = (p, k) => { let r = null; for (; k; k >>= 1n, p = add(p, p)) if (k & 1n) r = add(r, p); return r; };
export function recover(digest, signature) {
  const r = BigInt(`0x${signature.slice(2, 66)}`), s = BigInt(`0x${signature.slice(66, 130)}`), v = parseInt(signature.slice(130), 16); if (r <= 0n || r >= N || s <= 0n || s > N / 2n || (v !== 27 && v !== 28)) return null; // the token contracts take nothing else
  const y2 = mod(r * r * r + 7n), y = power(y2, (P + 1n) / 4n, P); if (mod(y * y) !== y2) return null; const R = [r, (y & 1n) === BigInt(v - 27) ? y : P - y], i = over(r, N), q = add(times(G, mod(-BigInt(`0x${digest}`) * i, N)), times(R, mod(s * i, N)));
  return q && `0x${hash(word(q[0]) + word(q[1])).slice(24)}`;
}
export const paymentDigest = (token, { name, version }, a) => hash(`1901${hash(said("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)") + said(name) + said(version) + word(56) + word(token))}${hash(said("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)") + word(a.from) + word(a.to) + word(a.value) + word(a.validAfter) + word(a.validBefore) + word(a.nonce))}`);
export const signerOf = (token, domain, authorization, signature) => { try { return recover(paymentDigest(token, domain, authorization), signature); } catch { return null; } };
