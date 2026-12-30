// What the window may ask for. It holds no keys and has no payment code of its own: scripts/x402.mjs decides what may be paid.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WALLETS } from "./link.mjs";
import { renderSVG } from "./uqr.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), CLI = join(HERE, "../scripts/x402.mjs"), MAX_FILE = 10 * 1024 * 1024;
const PRODUCT = { official: ["check"], "1": ["buy", "1"], "3": ["buy", "3"], "7": ["buy", "7"] };
class Bad extends Error {}
const need = (ok) => { if (!ok) throw new Bad("bad request"); };
const like = (v, re) => { need(typeof v === "string" && re.test(v)); return v; };

const WALLET_PART = "node_modules/@binance/agentic-wallet", OUTDATED = /CLI_VERSION_UNSUPPORTED|CLI is out of date|CLI version/i, VERDICTS = ["clean", "unreviewed", "suspicious", "malicious"];
const pause = (ms) => new Promise((d) => setTimeout(d, ms));

export function makeEngine({ open, lock = JSON.parse(readFileSync(join(HERE, "wallet-lock.json"), "utf8")).packages, proxy = async () => null, env: given = process.env, fetch: get = fetch }) {
  const home = given.X402_HOME || join(homedir(), ".termix-x402-caller"), FILES = join(home, "files"), WALLET = join(home, "wallet"), BAW = join(WALLET, WALLET_PART, "dist/index.js"), PHONE = /^https:\/\/termix-x402\.nancy-c0813\.workers\.dev\/\?s=[\w-]{43}&w=(okx|bitget)$/;
  mkdirSync(home, { recursive: true, mode: 0o700 }); const files = new Map(); let paying = 0, sent = false, refused = false, installing = null, scan = null, running = null;
  try { for (const d of readdirSync(FILES)) if (Date.now() - statSync(join(FILES, d)).mtimeMs > 2 * 86400_000) rmSync(join(FILES, d), { recursive: true, force: true }); } catch {}

  const run = async (file, args) => {
    const env = { ...given, ELECTRON_RUN_AS_NODE: "1", X402_NO_OPEN: "1", X402_STDIN: args[0] === "pay" ? "1" : "", ...(!given.X402_BAW && existsSync(BAW) ? { X402_BAW: BAW } : {}) }; delete env.NODE_OPTIONS; delete env.NODE_TLS_REJECT_UNAUTHORIZED;
    if (!given.HTTPS_PROXY && !given.https_proxy) { const p = await proxy().catch(() => null); if (p) Object.assign(env, { HTTP_PROXY: p, HTTPS_PROXY: p, NO_PROXY: "127.0.0.1,localhost" }); } env.NODE_USE_ENV_PROXY = "1";
    return new Promise((done) => {
    const c = spawn(process.execPath, [file, ...args], { env, windowsHide: true, stdio: [args[0] === "pay" ? "pipe" : "ignore", "pipe", "pipe"] }); let out = "", err = "", read = 0; if (args[0] === "pay") { running = c; c.stdin.on("error", () => {}); }
    c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => { err += d; if (args[0] !== "pay") return;
      for (let i; (i = err.indexOf("\n", read)) >= 0; read = i + 1) { let j; try { j = JSON.parse(err.slice(read, i)); } catch { continue; } if (j?.status === "sending") sent = true; if (j?.status === "scan") scan = { link: j.link, qr: `data:image/svg+xml;base64,${Buffer.from(renderSVG(j.link, { ecc: "M", border: 3 })).toString("base64")}` }; if (j?.status === "scanned" && scan) scan = { ...scan, match: j.match }; }
    }); c.on("error", (e) => (err += e.message)); c.on("close", () => done({ out, err }));
    });
  };
  // Is another version of the wallet program needed than the one in our folder? A program that the user installed with npm is only
  // passed over when Binance refuses it as too old.
  const version = () => { try { return JSON.parse(readFileSync(join(WALLET, WALLET_PART, "package.json"), "utf8")).version; } catch { return null; } };
  const newest = () => version() === lock[WALLET_PART].version, kind = () => { try { return JSON.parse(readFileSync(join(home, "wallet.json"), "utf8")).kind ?? null; } catch { return null; } }, due = () => !WALLETS.includes(kind()) && !given.X402_BAW && (existsSync(BAW) ? !newest() : refused);
  const x402 = async (...args) => {
    const r = await run(CLI, args); let j; try { j = JSON.parse(r.out); } catch { return { status: "stopped", code: "no_answer", message: r.err.slice(-400) }; }
    if (!["refused", "wallet-needed"].includes(j.status) || !OUTDATED.test(`${j.message ?? ""} ${j.reason ?? ""}`)) return j;
    if (given.X402_BAW || (existsSync(BAW) && newest())) return { status: "refused", code: "wallet_outdated", message: j.message ?? j.reason };
    refused = true; return j.status === "wallet-needed" ? j : { ...j, code: "wallet_missing" };
  };

  // Binance's wallet program from the public npm registry (or its mirror). Every part must match the checksum in wallet-lock.json.
  const install = () => { if (paying) return { status: "stopped", code: "busy" }; return (installing ||= getWallet().finally(() => { installing = null; })); };
  async function getWallet() {
    const fresh = `${WALLET}.new`, before = `${WALLET}.old`, giveUp = new AbortController(), fits = (l, v) => !l || l.includes(v);
    const parts = Object.entries(lock).filter(([k, p]) => k && fits(p.os, process.platform) && fits(p.cpu, process.arch) && !(p.libc && p.libc[0] !== "glibc"));
    rmSync(fresh, { recursive: true, force: true }); mkdirSync(fresh, { recursive: true, mode: 0o700 });
    const tar = process.platform === "win32" ? join(given.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "/usr/bin/tar";
    const one = async ([path, p]) => {
      need(/^(node_modules\/(@[\w.-]+\/)?[\w.-]+\/?)+$/.test(path) && !path.split("/").includes("..") && p.resolved.startsWith("https://registry.npmjs.org/")); let bytes;
      for (const url of [p.resolved, p.resolved.replace("registry.npmjs.org", "registry.npmmirror.com")]) { if (giveUp.signal.aborted) break; try { const r = await get(url, { signal: AbortSignal.any([giveUp.signal, AbortSignal.timeout(60_000)]) }); const b = Buffer.from(await r.arrayBuffer()); if (r.ok && `sha512-${createHash("sha512").update(b).digest("base64")}` === p.integrity) { bytes = b; break; } } catch {} }
      if (!bytes) throw new Error(`Could not get ${path}`);
      const dir = join(fresh, path), tgz = join(dir, "x402-part.tgz"); mkdirSync(dir, { recursive: true }); writeFileSync(tgz, bytes);
      await new Promise((ok, no) => { const c = spawn(tar, ["-xzf", "x402-part.tgz", "--strip-components=1"], { cwd: dir, windowsHide: true, stdio: "ignore" }); c.on("error", no); c.on("close", (code) => (code === 0 ? ok() : no(new Error(`Could not unpack ${path}`)))); }); rmSync(tgz);
    };
    // outer folders first, so that a part inside another part is never overwritten
    const depth = (k) => k.split("node_modules/").length; try {
      for (const d of [...new Set(parts.map(([k]) => depth(k)))].sort()) { const queue = parts.filter(([k]) => depth(k) === d); const ends = await Promise.allSettled(Array.from({ length: 8 }, async () => { while (queue.length && !giveUp.signal.aborted) try { await one(queue.shift()); } catch (e) { giveUp.abort(); throw e; } })); const bad = ends.find((x) => x.status === "rejected"); if (bad) throw bad.reason; }
      // Windows holds a folder for a moment while one of its files is still open
      const move = async (a, b) => { for (let i = 0; ; i++) try { return renameSync(a, b); } catch (e) { if (i >= 10) throw e; await pause(200); } };
      rmSync(before, { recursive: true, force: true }); const had = existsSync(WALLET); if (had) await move(WALLET, before); try { await move(fresh, WALLET); } catch (e) { if (had) await move(before, WALLET); throw e; }
      refused = false; try { rmSync(before, { recursive: true, force: true }); } catch {} return { status: "ok", parts: parts.length };
    } catch (e) { rmSync(fresh, { recursive: true, force: true, maxRetries: 5 }); return { status: "stopped", code: "install_failed", message: e.message }; }
  }

  const DO = {
    list: () => x402("list"),
    payments: () => x402("payments"),
    passes: ({ reveal }) => x402("passes", ...(reveal === true ? ["--reveal"] : [])),
    quote: ({ what, file }) => { const ask = (...a) => (due() ? { status: "wallet-needed" } : x402(...a)); if (what === "file") { need(files.has(file)); return ask("check", "--file", files.get(file)); } need(typeof what === "string" && Object.hasOwn(PRODUCT, what)); return ask(...PRODUCT[what]); },
    pay: async ({ code }) => { like(code, /^[0-9a-f]{8}$/); if (installing) return { status: "stopped", code: "busy" }; paying++; sent = false; scan = null; try { return await x402("pay", code); } finally { paying--; scan = running = null; } },
    sent: () => ({ status: "ok", sent, ...(scan && !sent ? { scan } : {}) }), // has the signed payment of the running "pay" left this computer, or is there a code to scan? For the picture only
    halt: () => { try { running?.stdin.write("cancel\n"); } catch {} return { status: "ok" }; }, // only ends the wait for the phone; a payment that was signed goes on
    recover: ({ id }) => x402("recover", like(id, /^[0-9a-f]{8}$/)),
    // the saved answer of a check that was paid, by the payment's own number; never a path from the records
    result: ({ id }) => {
      like(id, /^[0-9a-f]{8}$/); const none = { status: "stopped", code: "no_result" };
      try {
        const p = JSON.parse(readFileSync(join(home, "state.json"), "utf8")).payments.find((x) => x.id === id), file = join(home, "results", `${id}.json`), st = lstatSync(file); if (p?.status !== "paid" || p.group !== "skill-check" || !st.isFile() || st.size > 20e6) return none;
        const answer = JSON.parse(readFileSync(file, "utf8")), f = answer.findings; if (!VERDICTS.includes(answer.verdict)) return none; if (Array.isArray(f)) answer.findings = f.slice(0, 100);
        return { status: "ok", paymentId: id, verdict: answer.verdict, answer, more: Array.isArray(f) ? Math.max(0, f.length - 100) : 0, paid: p.price, ...(/^0x[0-9a-f]{64}$/i.test(p.tx || "") ? { explorer: `https://bscscan.com/tx/${p.tx}` } : {}) };
      } catch { return none; }
    },
    // Whoever is signed in to Binance or chose a wallet before is not asked which one.
    wallet: async () => { const r = due() ? { status: "refused", code: "wallet_missing" } : await x402("wallet"), k = kind(); return k || refused || (r.code === "wallet_missing" && existsSync(BAW)) || r.code === "wallet_outdated" || ["CONNECTED", "CREATING"].includes(r.wallet) ? { kind: "binance", ...r } : { status: "ok", wallet: "CHOOSE" }; },
    use: ({ kind: k }) => { need(k === "binance" || WALLETS.includes(k)); return x402("wallet", "use", k); },
    connect: async () => { const { qrImage, ...r } = await x402("wallet", "connect"); if (qrImage) { try { r.qr = "data:image/svg+xml;base64," + readFileSync(qrImage).toString("base64"); } catch {} } return r; },
    address: () => x402("wallet", "address"), // "Sign out" means all of it: a Binance sign-in from before the change of wallets ends too.
    disconnect: async () => { const k = kind(), r = await x402("wallet", "disconnect"); return WALLETS.includes(k) && r.status === "ok" && !due() && (await x402("wallet")).wallet === "CONNECTED" ? x402("wallet", "disconnect") : r; },
    verify: ({ id, code }) => x402("wallet", "verify", like(id, /^\w[\w-]{0,120}$/), ...(code ? ["--code", like(code, /^[A-Z0-9]{6}$/)] : [])),
    install,
    file: async ({ name, bytes }) => {
      need(typeof name === "string" && bytes instanceof Uint8Array && bytes.length >= 22 && bytes.length <= MAX_FILE); const b = Buffer.from(bytes); need(b.readUInt32LE(0) === 0x04034b50);
      const id = randomBytes(8).toString("hex"), dir = join(FILES, id), safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^[.\s-]+|[.\s]+$/g, "").slice(-80) || "package.skill";
      mkdirSync(dir, { recursive: true, mode: 0o700 }); const path = join(dir, safe); writeFileSync(path, b, { mode: 0o600 }); files.set(id, path); return { status: "ok", file: id };
    },
    open: async ({ url }) => { // only these addresses, in the user's own browser
      let u; try { u = new URL(url); } catch { throw new Bad(); }
      need(u.protocol === "https:" && !u.username && (u.hostname === "bscscan.com" || u.hostname === "binance.com" || u.hostname.endsWith(".binance.com") || PHONE.test(url) || ["https://web3.okx.com/download", "https://web3.bitget.com/en/wallet-download"].includes(url)));
      open(u.href); return { status: "ok" };
    },
  };
  return { home, busy: () => paying > 0, call: async (name, input = {}) => { try { need(Object.hasOwn(DO, name)); return await DO[name](input); } catch (e) { return { status: "stopped", code: e instanceof Bad ? "bad_input" : "error", message: e.message }; } } };
}
