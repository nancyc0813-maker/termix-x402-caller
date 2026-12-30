// One scan, one payment: how this tool and the page on the phone talk to each other. Both sides use this file.
// The address in the code to scan holds the fingerprint of a key that this computer made for one payment. The page checks it, adds
// a key of its own, and from then on everything is encrypted between the two. The server in between passes on what it cannot read,
// each message once, for a few minutes. No wallet key is ever part of this.
const C = globalThis.crypto.subtle, CURVE = { name: "ECDH", namedCurve: "P-256" }, MARK = "termix-x402 scan 1", utf8 = (s) => new TextEncoder().encode(s);
export const toText = (b) => btoa(Array.from(new Uint8Array(b), (x) => String.fromCharCode(x)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
export const toBytes = (s) => Uint8Array.from(atob(String(s).replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
export const ID = /^[\w-]{43}$/, PC = /^[\w-]{87}\.[\w-]{43}$/, WALLETS = ["okx", "bitget"];
const print = async (s) => toText(await C.digest("SHA-256", utf8(`${MARK} ${s}`)));
export const idOf = print;
export async function makeKeys() { const k = await C.generateKey(CURVE, false, ["deriveBits"]); return { secret: k.privateKey, pub: toText(await C.exportKey("raw", k.publicKey)) }; }
// What the computer shows first: its key and the print of a secret word. The word itself is told only when the phone's key is fixed.
// So nobody in between can try keys until the six digits on both screens happen to be the same.
export async function makeComputer() { const keys = await makeKeys(), word = toText(globalThis.crypto.getRandomValues(new Uint8Array(32))); return { keys, word, pc: `${keys.pub}.${await print(`word ${word}`)}` }; }
// The same on both sides: one key for each direction, and six digits for people to compare.
export async function makeSession(keys, id, pc, phone) {
  const them = await C.importKey("raw", toBytes(keys.pub === pc.split(".")[0] ? phone : pc.split(".")[0]), CURVE, false, []), shared = await C.importKey("raw", await C.deriveBits({ name: "ECDH", public: them }, keys.secret, 256), "HKDF", false, ["deriveBits"]);
  const salt = await C.digest("SHA-256", utf8(`${pc} ${phone}`)), out = await C.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info: utf8(`${MARK} ${id}`) }, shared, 512), key = (from) => C.importKey("raw", out.slice(from, from + 32), "AES-GCM", false, ["encrypt", "decrypt"]);
  const byPc = await key(0), byPhone = await key(32), of = (slot) => (slot === "answer" ? byPhone : byPc), how = (iv, slot) => ({ name: "AES-GCM", iv, additionalData: utf8(`${id} ${slot}`) });
  return {
    async match(word) {
      if (typeof word !== "string" || (await print(`word ${word}`)) !== pc.split(".")[1]) throw new Error("another word than promised");
      const n = String(new DataView(await C.digest("SHA-256", utf8(`${MARK} digits ${pc} ${phone} ${word}`))).getUint32(0) % 1_000_000).padStart(6, "0"); return `${n.slice(0, 3)} ${n.slice(3)}`;
    },
    async seal(slot, value) { const iv = globalThis.crypto.getRandomValues(new Uint8Array(12)), b = new Uint8Array(await C.encrypt(how(iv, slot), of(slot), utf8(JSON.stringify(value)))); return `${toText(iv)}.${toText(b)}`; },
    async open(slot, text) { const [iv, b] = String(text).split(".").map(toBytes); return JSON.parse(new TextDecoder().decode(await C.decrypt(how(iv, slot), of(slot), b))); },
  };
}
