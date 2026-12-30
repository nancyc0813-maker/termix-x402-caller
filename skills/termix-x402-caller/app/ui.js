import { LANGS, TEXT } from "./i18n.js";
import { icon, makeRing } from "./ring.js";
const $ = (id) => document.getElementById(id), tool = window.tool, SITE = "https://onchain-data-pass.nancy-c0813.workers.dev", STREAM = "wss://onchain-data-pass.nancy-c0813.workers.dev/stream", FREE = "free right now";
const stored = localStorage.getItem("lang"), wish = (navigator.languages || []).map((l) => LANGS.findIndex(([c]) => c.slice(0, 2) === l.slice(0, 2).toLowerCase())).find((i) => i >= 0), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let lang = stored !== null && LANGS[stored] ? Number(stored) : wish ?? 1, connected = false, own = {}, prices = {}, passes = [], openPayments = [], now = null, step = 0, dropping = false, flight = Promise.resolve();
const named = (k) => t(`w_${["okx", "bitget"].includes(k) ? k : "binance"}`), byScan = () => ["okx", "bitget"].includes(own.kind); // which wallet pays
// A name or number put into a Chinese or Japanese sentence gets a space where it meets a character of that language.
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/, LATIN = /[A-Za-z0-9]/, fill = (v, before, after) => `${CJK.test(before) && LATIN.test(v[0]) ? " " : ""}${v}${LATIN.test(v.at(-1)) && CJK.test(after) ? " " : ""}`;
const t = (k, ...a) => TEXT[k][lang].replace(/\{(\d)\}/g, (_, i, at, s) => { const v = String(a[i] ?? ""); return v && fill(v, s[at - 1] || "", s[at + 3] || ""); }).replace(/ {2,}/g, " "), W = (ms) => new Promise((d) => setTimeout(d, ms));
// Text always goes in as text, never as HTML: file names and API answers cannot add anything to the page.
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false && k !== "")); return e; };
const btn = (cls, label, onclick, extra) => el("button", { className: cls, type: "button", onclick }, el("span", {}, label), extra ? el("i", {}, extra) : null), h2 = (x, className = "") => el("h2", { className, tabIndex: -1 }, x), p = (x, className = "") => (x ? el("p", { className }, x) : null), go = (...b) => el("div", { className: "go" }, b), row = (k, v) => el("div", {}, el("dt", {}, k), el("dd", {}, v));
async function api(name, input) { try { return await tool.call(name, input || {}); } catch { return { status: "stopped", code: "engine" }; } }
const date = (v) => { const d = new Date(v); return isNaN(d) ? "" : d.toLocaleString(LANGS[lang][0], { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" }); };
const itemName = (what, file) => (what === "official" ? t("itemOfficial") : what === "hash" ? t("itemHash") : what === "file" ? `${t("itemFile")}${file ? `: ${file}` : ""}` : t("itemPass", t(`day${what}`))), sideOf = (what) => (["official", "file", "hash"].includes(what) ? 0 : 1);
const toast = (m) => { $("toast").textContent = m; $("toast").classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").classList.remove("show"), 1800); };
const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast(t("copied")); } catch { toast(t("e_other")); } };

// ---- the stage: one ring, words in it, under it or below it. Everything that happens is one scene after another.
const ring = makeRing($("ring"), still), STEPS = [["wallet", "r_wallet"], ["look", "r_price"], ["coin", "r_pay"], ["call", "r_call"], ["ok", "r_result"]]; $("rail").append(...STEPS.map(([i]) => el("li", {}, icon(i), el("span"))));
function place() { const w = innerWidth, h = innerHeight, k = Math.min(1.9, Math.max(0.8, Math.min(w / 1120, h / 760))), cy = 48 + (h - 148) * 0.44, up = 60 + 92 * k; for (const [n, v] of [["k", k], ["cx", `${w / 2}px`], ["cy", `${cy}px`], ["up", `${up}px`], ["r", `${92 * k}px`]]) document.documentElement.style.setProperty(`--${n}`, v); ring.place(w, h, k, w / 2, cy, up); }
const swap = (box, kids) => { for (const old of box.children) if (!old.inert) { old.inert = true; old.classList.add("off"); setTimeout(() => old.remove(), 420); } const list = (kids || []).flat().filter(Boolean); if (!list.length) return; const e = el("div", { className: "on off" }, ...list); box.append(e); void e.offsetWidth; e.classList.remove("off"); };
function paint(move) {
  const s = now.build(); for (const n of ["mid", "foot", "below"]) swap($(n), s[n]); $("records").disabled = $("wallet").disabled = $("update").disabled = now.locked;
  if (!move) return; const inside = (n) => $(n).querySelector(":scope>div:not([inert])"), f = inside("mid")?.querySelector("input") || inside("below")?.querySelector("h2"); if (f) f.focus({ preventScroll: true }); else if (now.mode !== "idle") $("live").textContent = [inside("mid"), inside("foot")].map((x) => x?.innerText || "").join(" ");
}
function scene(build, { mode = "think", side = null, pic = "none", big = 1, rail = -1, locked = false, plain = false, files = false, leave = null } = {}) {
  now = { build, mode, locked, leave, rail, files, at: performance.now() }; document.body.className = [mode === "idle" && "home", plain && "plain", mode === "bad" ? "red" : side === 1 && "amber"].filter(Boolean).join(" ");
  if (mode !== "pay" && mode !== "call") ring.clear(); ring.set(mode, side); ring.icon(pic, big); [...$("rail").children].forEach((e, i) => { e.classList.toggle("did", i <= rail); e.classList.toggle("now", i === rail); }); paint(true);
}
// A screen that just appeared may have put a paying button under a finger that was aiming at something else, such as Cancel. Such a press does nothing.
const REST = 700, rested = (f) => () => { if (performance.now() - now.at >= REST) f(); };
addEventListener("focus", () => { if (now) now.at = performance.now(); }); // the press that brings the window to the front does not pay either
const quit = () => { step++; home(); }, cancel = () => btn("sec", t("cancel"), quit), status = (title, sub, ...foot) => () => ({ mid: [el("div", { className: "status" }, h2(t(title)), p(typeof sub === "function" ? sub() : sub))], foot: foot.map((f) => f()) });
addEventListener("keydown", (e) => { if (e.repeat && (e.key === "Enter" || e.key === " ") && e.target.closest?.("button")) return e.preventDefault(); if (e.key === "Escape" && now.leave) return now.leave(); if (e.key === "Escape" && now.mode !== "idle" && !now.locked) quit(); }); addEventListener("resize", place);

// ---- the first screen
const has = (w) => { connected = w.wallet === "CONNECTED" || w.wallet === "READY"; own = connected ? { kind: w.kind, address: w.address } : {}; return connected; }; // READY = chosen, and it signs on the phone each time
function draw() {
  document.documentElement.lang = LANGS[lang][0]; document.title = t("name"); $("records").textContent = t("records"); $("wallet").textContent = connected ? named(own.kind) : t("connect"); $("lang").value = lang; $("lang").ariaLabel = t("language"); if ($("update").version) $("update").textContent = t("update", $("update").version);
  STEPS.forEach(([, k], i) => { $("rail").children[i].lastElementChild.textContent = t(k); }); const mine = passes.filter((x) => x.valid).sort((a, b) => Date.parse(b.expiresAt) - Date.parse(a.expiresAt))[0], same = JSON.stringify([lang, prices, mine]); if (draw.same === same) return; draw.same = same; $("data").dataset.drawn = performance.now(); const call = (cls, label, what) => { const shown = prices[what]; return Object.assign(btn(cls, label, () => now.mode === "idle" && begin(what, performance.now() - Math.max(now.at, $("data").dataset.drawn) < REST ? null : shown), shown === FREE ? t("free") : shown), { id: `call-${what}` }); }; // what the button says at the moment it is pressed is what may be paid. Buttons that just moved ask first: the press may have been meant for another one
  $("check").replaceChildren(el("h2", {}, t("itemOfficial")), p(t("checkLead")), call("pri", t("checkOfficial"), "official"), btn("sec", t("chooseFile"), () => $("pick").click()));
  $("data").replaceChildren(...[el("h2", {}, t("pass")), p(mine ? t("passUntil", date(mine.expiresAt)) : t("passLead")), mine && btn("sec", t("passView"), () => keyScene(mine)), ...["1", "3", "7"].map((d) => call("day", t(`day${d}`), d))].filter(Boolean)); for (const d of ["1", "3", "7"]) $(`call-${d}`).ariaLabel = [t("callDay", t(`day${d}`)), prices[d] === FREE ? t("free") : prices[d]].filter(Boolean).join(", ");
}
const homeScene = () => { const [a, b] = t(dropping ? "dropNow" : "hero").split("|"), o = openPayments[0]; return { mid: [el("h1", { tabIndex: -1 }, `${a} `, el("b", {}, b))], foot: o ? [p(t(o.lost ? "lostPay" : "openPay", o.price), "warn"), btn("sec", t("look"), () => recover(o.paymentId))] : [p(t("lead")), el("small", {}, t("unofficial"))] }; };
function home() { ring.clear(); scene(homeScene, { mode: "idle" }); draw(); const a = document.activeElement; if (!a || a === document.body || a.closest("[inert]")) document.querySelector("#mid>div:not([inert]) h1")?.focus({ preventScroll: true, focusVisible: false }); refresh(); } // never on a button that pays: a second Enter would press it
async function refresh() {
  const [l, k, w] = await Promise.all([api("list"), api("passes"), api("wallet")]), head = () => `${openPayments[0]?.paymentId} ${openPayments[0]?.lost}`, before = head();
  if (l.apis) { const price = (c) => l.apis.find((a) => a.command === c)?.price?.split(" or ")[0]; prices = { official: price("check") }; for (const d of ["1", "3", "7"]) prices[d] = price(`buy ${d}`); openPayments = [...(l.openPayments || []), ...(l.unanswered || []).map((o) => ({ ...o, lost: true }))].map((o) => ({ ...o, price: o.price ?? o.paid })); }
  if (k.passes) passes = k.passes; has(w); const id = document.activeElement?.id; draw(); if (id?.startsWith("call-")) $(id)?.focus({ preventScroll: true, focusVisible: false }); if (now.mode === "idle" && before !== head()) paint(false);
}

// ---- answers
const end = (...more) => go(btn("pri", t("done"), quit), ...more), receipt = (url) => url && btn("sec", t("receipt"), () => api("open", { url })), done = (price) => (price ? `${t("callDone", price)}${lang === 0 || lang === 3 ? "" : " "}` : "");
function keyScene(k, price, explorer) {
  const copyKey = async (forAI) => { const r = await api("passes", { reveal: true }), x = (r.passes || []).find((y) => y.valid && y.paymentId === k.paymentId); if (!x) return toast(t("e_other")); copy(forAI ? t("aiText", SITE, x.pass, STREAM, `${SITE}/openapi.json`) : x.pass); };
  step++; ring.clear(); ring.kick(1.6); scene(() => ({ below: [h2(t("gotPass")), p(done(price) + t("gotPassLead", date(k.expiresAt))), el("dl", {}, row(t("apiAddress"), SITE), row(t("apiStream"), STREAM), row(t("apiHeader"), "X-API-KEY")), go(btn("pri", t("copyPass"), () => copyKey(false)), btn("sec", t("copyAI"), () => copyKey(true)), receipt(explorer), btn("sec", t("done"), quit))] }), { mode: "done", side: 1, pic: "key", rail: 4 });
}
const word = (...v) => String(v.find((x) => typeof x === "string" || typeof x === "number") ?? ""); // answers can hold anything
function verdictScene(kind, r) {
  const a = r.answer || {}, release = word(a.package?.knownRelease || a.package?.version), f = (Array.isArray(a.findings) ? a.findings : []).filter((x) => x && typeof x === "object"), look = { clean: { mode: "done", side: 0, pic: "ok" }, unreviewed: { mode: "done", side: 1, pic: "ask" } }[kind] || { mode: "bad", side: 1, pic: "bad" };
  step++; ring.clear(); ring.kick(1.6); scene(() => ({ below: [h2(t(kind)), p(done(r.paid) + (kind === "clean" && !release ? t("cleanLeadPlain") : t(`${kind}Lead`, release))), end(receipt(r.explorer)),
    r.more || (r.savedIn && !r.answer) ? el("small", {}, [r.more ? t("more", r.more) : "", r.savedIn ? `${t("fullAnswer")} ${r.savedIn}` : ""].filter(Boolean).join(" ")) : null, f.length ? el("ul", { tabIndex: 0, ariaLabel: t("findings") }, ...f.map((x) => el("li", {}, el("b", {}, `${word(x.file)}${word(x.line) ? `:${word(x.line)}` : ""}`), word(x.why, x.rule)))) : null] }), { ...look, rail: 4 });
}
async function finish(r, id = r.paymentId) {
  const me = step;
  if (r.status !== "paid" && r.status !== "free") { refresh(); return askAbout(id, r.status === "paid-no-answer", r.httpStatus); }
  const paid = r.paid || r.price; if (r.pass?.saved === false) { refresh(); return askAbout(id, true); } if (r.pass) { refresh(); return keyScene({ expiresAt: r.pass.expiresAt, paymentId: r.paymentId }, paid, r.explorer); }
  const kept = r.status === "paid" ? await api("result", { id }) : {}; if (me !== step) return; if (kept.status === "ok") { refresh(); return verdictScene(kept.verdict, { explorer: r.explorer, savedIn: r.savedIn, ...kept }); }
  const v = r.verdict || r.answer?.verdict; if (["clean", "unreviewed", "suspicious", "malicious"].includes(v)) { refresh(); return verdictScene(v, { ...r, paid, savedIn: r.savedIn || r.fullAnswerIn }); }
  await refresh(); if (me !== step) return; const k = id && passes.find((x) => x.paymentId === id); if (k) return keyScene(k, paid, r.explorer); const where = r.savedIn || r.fullAnswerIn;
  scene(() => ({ below: [h2(t(r.status === "free" ? "r_result" : "s_paid"), "mild"), p(where ? `${t("fullAnswer")} ${where}` : t("e_noresult")), end(receipt(r.explorer))] }), { mode: "done", side: 1, pic: "ok", rail: 4 });
}

// ---- something is in the way. "Nothing was paid" is only said where that is certain.
const ERR = { over_limit: "over_limit", terms_changed: "terms_changed", bad_terms: "terms_changed", unreachable: "unreachable", not_402: "unreachable", sales_ended: "sales", no_quote: "no_quote", listing_lost: "listing", clock_wrong: "clock", quote_expired: "no_quote", file_changed: "file_changed", busy: "busy", signature_mismatch: "signature_mismatch", cannot_write: "cannot_write", records_unreadable: "records", wallet_error: "wallet", wallet_not_ready: "wallet", wallet_waiting: "wallet", bad_link: "wallet", wallet_outdated: "outdated", install_failed: "install", no_result: "noresult", notfound: "notfound", sign_in_expired: "expired", sign_in_cancelled: "cancelled", sign_in_locked: "locked", wallet_missing: "renew", relay_down: "relay", scan_expired: "scan_expired", scan_declined: "declined", wallet_changed: "changed" };
const says = (r) => [...new Set((r.walletSays || []).flatMap((x) => x.reasons || []))].filter((x) => x !== "INSUFFICIENT_BALANCE"); // the text above already says that
function stop(r, again, sure = true) {
  if (r.code === "must_update") { newest = r; return mustUpdate(); } if (r.code === "open_payment") return askAbout(r.paymentId); if (r.code === "scan_poor") return poor(r, again); step++; const key = ERR[r.code], why = key === "wallet" ? says(r).join(", ") || r.message : key ? "" : `${r.code || r.status}: ${r.message || ""}`;
  scene(() => ({ below: [h2(t(sure ? "stopped" : "notSure"), "mild"), p(r.code === "engine" ? t("engineGone") : t(`e_${key || "other"}`)), why && r.code !== "engine" ? el("small", {}, why) : null, r.code === "engine" ? null : go(again && retry(again), btn("sec", t("close"), quit))] }), sure ? { mode: "bad", side: 1, pic: "bad" } : { mode: "quiet", side: 1, pic: "ask", rail: now.rail });
}
// Not enough money: which coins would do, how much is missing, and where to send it
const poor = (r, again) => { step++; const to = /^0x[0-9a-fA-F]{40}$/.test(r.walletAddress || "") && r.walletAddress, why = says(r), price = r.price || [], short = r.short || []; scene(() => ({ below: [h2(t("cannotPay"), "mild"), p(t(short.length ? "poorLead" : "cannotPayLead", price.join(" / "))), short.length || to ? el("dl", {}, short.length ? row(t("lacks"), short.map((x) => `${x.missing} ${x.token}`).join(" / ")) : null, to ? row(t("yourWallet"), to) : null) : null, why.length ? el("small", {}, why.join(", ")) : null, go(retry(again), to && btn("sec", t("copyAddress"), () => copy(to)), btn("sec", t("close"), quit))] }), { mode: "quiet", side: 1, pic: "wallet", rail: 1 }); };
const askAbout = (id, moved, http) => { step++; watch(id, moved); scene(() => ({ below: [h2(t(moved ? "lost" : "unclear"), "mild"), p(moved ? t("lostLead", id) : t("unclearLead")), http ? el("small", {}, `API ${http}`) : null, go(btn("pri", t("look"), () => recover(id)), moved && btn("sec", t("copyDetails"), () => details(id)), btn("sec", t("close"), quit))] }), { mode: "quiet", side: 1, pic: "ask", rail: 3 }); };
const details = async (id) => { const x = ((await api("payments")).payments || []).find((y) => y.paymentId === id); if (!x) return toast(t("e_other")); copy([`TermiX X402 ${id}`, x.what, x.price, x.at, x.fromWallet, x.tx].filter(Boolean).join("\n")); }; // what the seller needs to find a payment
// The connection to the script broke during a payment: look at the records before saying anything about money.
async function unsure(from) {
  const l = await api("payments"); if (!l.payments) return stop(l, null, false); const x = [...l.payments].reverse().find((y) => Date.parse(y.at) >= from - 2000);
  if (!x) return stop({ code: "notfound" }, null, false); return x.status === "paid" || x.status === "paid-no-answer" ? recover(x.paymentId) : askAbout(x.paymentId);
}
// While that screen is open the tool looks by itself. It only ever looks; it never pays.
let probing = null;
async function watch(id, moved) {
  const me = step; for (let i = 0; ; i++) {
    await W(moved || i >= 15 ? 60_000 : 20_000); if (me !== step) return; probing = api("recover", { id }); const r = await probing; probing = null; if (me !== step) return;
    if (r.status === "not-charged" || r.status === "paid" || (r.status === "paid-no-answer" && !moved)) return settled(r, id);
  }
}
function settled(r, id) {
  if (r.status === "not-charged") { step++; refresh(); return scene(() => ({ below: [h2(t("notCharged"), "mild"), p(t("notChargedLead")), end()] }), { mode: "done", side: 0, pic: "ok" }); }
  if (r.status === "refused" || r.status === "stopped") return stop(r, null, false); if (r.status === "unclear" || r.status === "paid-no-answer") toast(t("notYet")); finish(r, id);
}
async function recover(id) {
  step++; scene(status("looking", () => t("lookingSub")), { mode: "think", side: 1, pic: "look", rail: 3, locked: true }); await probing; const [r] = await Promise.all([api("recover", { id }), W(700)]); settled(r, id);
}

// ---- a call. Always in this order: nothing left open from before, wallet, price, payment, API, result. The steps at the bottom only go forward.
const kindOf = (x) => (/official/.test(x.what) ? "official" : /hash/.test(x.what) ? "hash" : /file/.test(x.what) ? "file" : /(\d) days?/.exec(x.what)?.[1]);
const priced = (f, shown) => Object.assign(f, { shown }), retry = (again) => btn("pri", t("retry"), rested(again), again.shown === FREE ? t("free") : again.shown); // a button that may pay says how much
async function begin(what, shown, file, name) {
  const me = ++step, side = sideOf(what); scene(status("linking", "", cancel), { mode: "think", side, pic: "wallet", rail: 0 });
  const old = ((await api("payments")).payments || []).find((x) => sideOf(kindOf(x)) === side && (x.status === "sent" || x.status === "unclear" || (x.status === "paid-no-answer" && Date.now() - Date.parse(x.at) < 86400_000))); if (me !== step) return; if (old) return askAbout(old.paymentId, old.status === "paid-no-answer");
  connect(priced(() => quote(what, shown, file, name), shown), side, { seen: true });
}
async function quote(what, shown, file, name) {
  const me = ++step, side = sideOf(what), again = priced(() => begin(what, shown, file, name), shown); scene(status("asking", () => t("askingSub"), cancel), { mode: "think", side, pic: "look", rail: 1 });
  flight = flight.then(() => (me === step ? (probing || Promise.resolve()).then(() => (me === step ? api("quote", { what, file }) : {})) : {})); const [r] = await Promise.all([flight, W(900)]); if (me !== step) return;
  if (r.status === "wallet-needed") { has({}); draw(); return connect(priced(() => quote(what, shown, file, name), shown), side, { rail: 1 }); } // it ended in the last second
  if (r.status === "free") return finish(r);
  if (r.status === "cannot-pay-yet") return poor(r, again);
  const code = r.status === "confirm-required" && /pay ([0-9a-f]{8})/.exec(r.next)?.[1]; if (!code) return stop(r, again); 
  // shown = the price and token on the button when it was pressed. The same price, the same token, the same terms as on TermiX and nothing left open: pay. Anything else, and every file, is shown and asked first.
  const listing = /^Matches/.test(r.termix) ? "listed" : /^Not listed/.test(r.termix) ? "notListed" : "listingDown", at = Date.now(), [amount, token] = r.pay.split(" "); if (what !== "file" && listing === "listed" && shown && r.pay === shown && !r.warning) return pay(code, what, again, r);
  scene(() => ({ below: [h2(itemName(what, name), "mild"), el("div", { className: "amount" }, amount, el("i", {}, token)), el("dl", {}, row(t("payTo"), r.payTo), listing === "listed" ? null : row(t("listing"), t(listing)), r.willUpload ? row(t("upload"), `${r.willUpload.name} (${Math.ceil(r.willUpload.bytes / 1024)} KB) SHA-256 ${r.willUpload.sha256}`) : null), r.warning ? p(t("lost"), "warn") : null, go(btn("pri", t("confirm"), rested(() => (Date.now() - at > 9.5 * 60_000 ? begin(what, null, file, name) : pay(code, what, again, r))), r.pay), cancel())] }), { mode: "quiet", side, pic: "coin", rail: 1 });
}
async function pay(code, what, again, q) {
  step++; const side = sideOf(what), from = Date.now(), notes = [() => p(t("keepOn")), () => p(`${t("payTo")} ${q.payTo}`)]; let r = null, sentAt = 0, tags = 0, at = "";
  scene(byScan() ? status("making", q.pay) : status("paying", q.pay, ...notes), { mode: "pay", side, pic: "coin", rail: 2, locked: true });
  // OKX Wallet and Bitget Wallet: a code to scan, then the digits that both screens must show. Cancel only ends the wait; what was signed in the same second is still shown as it is
  const halt = () => { at = "halt"; api("halt"); scene(status("cancelling", q.pay), { mode: "pay", side, pic: "coin", rail: 2, locked: true }); }, no = () => btn("sec", t("cancel"), halt);
  const phone = (x) => { const next = x.match ? "match" : "scan"; if (at === next || at === "halt") return; at = next; const page = () => api("open", { url: x.link }); scene(() => (x.match ? { mid: [el("div", { className: "pair" }, h2(t("sameDigits")), el("div", { className: "digits" }, x.match))], foot: [p(t("sameLead")), no()] } : { mid: [el("div", { className: "scan" }, el("img", { src: x.qr, alt: t("scanPay", named(own.kind)) }))], foot: [h2(t("scanPay", named(own.kind))), p(t("scanPayLead", q.pay)), el("div", { className: "row" }, btn("sec", t("openHere"), page), no())] }), { mode: "scan", side, rail: 2, locked: true, leave: halt }); };
  const sent = () => { // the signed payment has left, together with the call
    sentAt = Date.now(); const b = $("rail").children[2].getBoundingClientRect(); ring.pack(b.x + b.width / 2, b.y + 13); setTimeout(() => now.mode === "call" && ring.tag(side ? -1.05 : Math.PI + 0.5, q.pay), 850);
    scene(status(side ? "opening" : "calling", () => t(side ? "openingSub" : "callingSub"), ...notes), { mode: "call", side, pic: "call", rail: 3, locked: true }); let i = 0; const at = side ? [0.35, -0.45, 2.7, 3.6, 0.05, 3.15] : [0.35, -0.45, 2.7]; tags = setInterval(() => { const w = t(side ? "tagsPass" : "tagsCheck").split("|"); if (i % 8 < w.length) ring.tag(at[i % 8], w[i % 8]); i++; }, 380);
  };
  api("pay", { code }).then((x) => { r = x; }); while (!r) { await W(120); if (!r && !sentAt && Date.now() - from > 700) { const s = await api("sent"); if (r) break; if (s.sent === true) sent(); else if (s.scan) phone(s.scan); } }
  if (!sentAt && r.status === "paid") { await W(Math.max(0, 700 - (Date.now() - from))); sent(); } if (sentAt) await W(Math.max(0, 1900 - (Date.now() - sentAt))); clearInterval(tags);
  if (r.status !== "refused" && r.status !== "stopped") return finish(r); if (r.code === "scan_cancelled") return quit(); if (r.code === "scan_poor") r.price = (r.short || []).map((x) => `${q.pay.split(" ")[0]} ${x.token}`);
  if (["engine", "no_answer", "error"].includes(r.code) || (r.code === "no_quote" && r.openPayments?.length)) return unsure(from); stop(r, r.code === "busy" ? null : again);
}

// ---- wallet
// Nothing to decide here: get the program if it is missing, show the code to scan, then go on with what the user pressed.
async function connect(then, side = 0, { seen = false, rail = 0, tries = 0, got = 0 } = {}) {
  const me = ++step, again = priced(() => connect(then, side, { rail }), then?.shown), next = () => connect(then, side, { rail, tries: tries + 1, got }), get = () => connect(then, side, { rail, tries, got: 1 }), wait = (title, sub, locked) => scene(status(title, sub, ...(locked ? [] : [cancel])), { mode: "think", side, pic: "wallet", rail, locked }); if (!seen) wait("linking"); let [w] = await Promise.all([api("wallet"), W(700)]); if (me !== step) return;
  if (w.code === "wallet_missing") { wait("installing", () => t("installingSub"), true); const r = await api("install"); if (r.status !== "ok") return stop(r, again); wait("linking"); w = await api("wallet"); if (me !== step) return; }
  if (w.wallet === "CHOOSE") return choose(then, side, rail, w); if (w.code === "engine" || w.code === "wallet_outdated") return stop(w, w.code === "engine" ? null : again);
  const linked = async (kind = "binance") => { has({ kind, wallet: "CONNECTED" }); draw(); ring.kick(1); scene(status("linked"), { mode: "think", side, pic: "ok", rail }); await W(1000); if (me === step) then ? then() : home(); }; if (has(w)) { draw(); return then ? then() : home(); } draw();
  const r = await api("connect"); if (me !== step) return; if (r.wallet === "CONNECTED") return linked(r.kind); if (r.code === "wallet_missing" && !got) return get(); // Binance wants a newer program: get it
  const id = r.status === "sign-in" && /verify (\w[\w-]{0,120})/.exec(r.next)?.[1]; if (!id) return stop(r.status === "waiting" ? { code: "wallet_waiting" } : r, again);
  const page = () => api("open", { url: r.link }), scan = { mode: "scan", side, rail }; if (!r.qr) page();
  scene(() => ({ mid: [r.qr ? el("div", { className: "scan" }, el("img", { src: r.qr, alt: t("scan") })) : el("div", { className: "pair" }, h2(t("scan")))], foot: [r.qr ? h2(t("scan")) : null, p(t("scanLead")), el("div", { className: "row" }, btn("sec", t("openAgain"), page), cancel())] }), scan);
  let phone = {}, wrong = false; const ask = () => scene(() => {
    const input = el("input", { type: "text", maxLength: 6, autocomplete: "off", spellcheck: false, ariaLabel: t("code") }); input.oninput = () => { if (/^[A-Za-z0-9]{6}$/.test(input.value)) { wait("linking"); verify(input.value.toUpperCase()); } };
    return { mid: [el("div", { className: "pair" }, h2(t("pairing")), input)], foot: [wrong ? el("p", { className: "warn", role: "alert" }, t("wrongCode")) : null, p(t("pairingLead", [phone.device, phone.location || phone.ip].filter(Boolean).join(", ") || "?")), cancel()] };
  }, scan);
  const verify = async (code) => { let told = false; for (;;) {
    const v = await api("verify", { id, code }); if (me !== step) return; if (v.wallet === "CONNECTED") return linked(); if (v.status === "waiting") { if (code && !told) { told = true; wait("linking", () => t("onPhone")); } await W(1500); if (me !== step) return; continue; }
    if (v.code === "wallet_missing" && !got) return get(); if (v.status === "sign-in-ended") { if (v.reason !== "expired" || tries) return stop({ code: `sign_in_${v.reason}` }, again); toast(t("newCode")); return next(); } // a new code by itself once, then only when asked
    if (v.status !== "wrong-code" && v.status !== "pairing-code-needed") return stop(v, again); if (v.signInFrom) phone = v.signInFrom; wrong = !!code; return ask();
  } }; verify();
}
// ---- which wallet: asked once, remembered, changed on the wallet page
const GET = { binance: "https://www.binance.com/en/download", okx: "https://web3.okx.com/download", bitget: "https://web3.bitget.com/en/wallet-download" };
function choose(then, side = 0, rail = 0, { kinds = Object.keys(GET) } = {}) {
  step++; const again = priced(() => choose(then, side, rail, { kinds }), then?.shown), take = async (kind) => {
    const me = ++step; scene(status("linking", "", cancel), { mode: "think", side, pic: "wallet", rail }); const [r] = await Promise.all([api("use", { kind }), W(500)]); if (me !== step) return; if (r.status !== "ok") return stop(r, again); if (kind === "binance" || then || r.wallet === "UNCONNECTED") return connect(then, side, { seen: true, rail });
    has({ kind, wallet: "READY", ...r }); draw(); ring.kick(1); scene(() => ({ below: [h2(t("chosen"), "mild"), p(named(kind)), p(t("chosenLead")), end()] }), { mode: "done", side, pic: "ok", plain: true });
  };
  scene(() => ({ below: [h2(t("pickWallet"), "mild"), el("div", { className: "pick" }, ...kinds.map((k) => btn("wal", named(k), () => take(k), k === own.kind ? t("inUse") : null))), p(t("pickLead")), go(btn("sec", t("noWallet"), () => noWallet(() => choose(then, side, rail, { kinds }))), btn("sec", t("close"), quit))] }), { mode: "quiet", side, pic: "wallet", rail, plain: !then });
}
function noWallet(back) { step++; scene(() => ({ below: [h2(t("threeSteps"), "mild"), el("ol", {}, ...["stepGet", "stepFill", "stepBack"].map((k) => el("li", {}, t(k)))), go(el("small", {}, t("getPage")), ...Object.entries(GET).map(([k, url]) => btn("sec", named(k), () => api("open", { url })))), go(btn("pri", t("close"), back))] }), { mode: "quiet", side: 0, pic: "wallet", plain: true }); }
// ---- the wallet: which one it is, and the way out
async function walletPage() {
  const me = ++step; let address = null; const show = () => scene(() => ({ below: [h2(named(own.kind), "mild"), address ? el("dl", {}, row(t("myWallet"), address)) : byScan() ? p(t("chosenLead")) : null, p(t("signOutLead")), go(btn("pri", t("signOut"), signOut), btn("sec", t("changeWallet"), () => choose(null)), address && !byScan() && btn("sec", t("copyAddress"), () => copy(address)), btn("sec", t("close"), quit))] }), { mode: "quiet", side: 1, pic: "wallet", plain: true });
  scene(status("looking", () => t("lookingSub"), cancel), { mode: "quiet", side: 1, pic: "wallet", plain: true }); const r = await api("address"); if (me !== step) return; if (/^0x[0-9a-f]{40}$/i.test(r.address || "")) address = r.address; show();
}
async function signOut() {
  step++; scene(status("signingOut", () => t("lookingSub")), { mode: "think", side: 1, pic: "wallet", locked: true, plain: true }); const [r] = await Promise.all([api("disconnect"), W(700)]);
  if (r.status !== "ok") return stop(r, null, false); has({}); draw(); if (r.warning) { scene(() => ({ below: [h2(t("signedOut"), "mild"), p(t("signedOutUnsure"), "warn"), end()] }), { mode: "quiet", side: 1, pic: "wallet", plain: true }); return; } toast(t("signedOut")); home();
}
// ---- what was paid
async function records() {
  const me = ++step; ring.clear(); scene(status("looking", () => t("lookingSub"), cancel), { mode: "quiet", pic: "list", plain: true }); const [r, k] = await Promise.all([api("payments"), api("passes")]); if (me !== step) return; if (!r.payments) return stop(r, null, false); const list = [...r.payments].reverse().slice(0, 50), keys = k.passes || [];
  const kind = kindOf, show = async (x) => { const mine = step, a = await api("result", { id: x.paymentId }); if (mine === step) a.status === "ok" ? verdictScene(a.verdict, { ...a, paid: null }) : toast(t("e_noresult")); };
  const last = (x) => { const key = keys.find((y) => y.valid && y.paymentId === x.paymentId); if (["sent", "unclear", "paid-no-answer"].includes(x.status)) return btn("mini", t("look"), () => recover(x.paymentId)); if (key) return btn("mini", t("passView"), () => keyScene(key)); return x.status === "paid" && ["official", "file", "hash"].includes(kind(x)) ? btn("mini", t("viewResult"), () => show(x)) : TEXT[`s_${x.status}`] ? t(`s_${x.status}`) : x.status; };
  scene(() => ({ below: [h2(t("records"), "mild"), list.length ? el("table", {}, el("tbody", {}, ...list.map((x) => el("tr", {}, el("td", {}, date(x.at)), el("td", {}, kind(x) ? itemName(kind(x)) : x.what), el("td", {}, x.price), el("td", {}, last(x)))))) : p(t("noRecords")), go(btn("sec", t("close"), quit))] }), { mode: "quiet", pic: "list", plain: true });
}
// ---- files
async function take(f) {
  if (!f) return; const me = ++step, no = () => scene(() => ({ below: [h2(t("stopped"), "mild"), p(t("e_file")), go(btn("pri", t("chooseFile"), () => $("pick").click()), btn("sec", t("close"), quit))] }), { mode: "bad", side: 1, pic: "bad", files: true });
  scene(status("looking", () => t("lookingSub"), cancel), { side: 0, pic: "look" }); let bytes = null; try { if (f.size >= 22 && f.size <= 10 * 1024 * 1024) bytes = new Uint8Array(await f.arrayBuffer()); } catch {} if (me !== step) return; // a folder or a lost drive cannot be read
  if (!bytes || new DataView(bytes.buffer).getUint32(0, true) !== 0x04034b50) return no(); const r = await api("file", { name: f.name, bytes }); if (me !== step) return; r.file ? begin("file", null, r.file, f.name) : r.code === "bad_input" ? no() : stop(r);
}
$("pick").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (!now.locked) take(f); };
const drop = (on) => { if (dropping === on) return; dropping = on; ring.kick(1.4); if (now.mode === "idle") paint(false); };
addEventListener("dragover", (e) => { e.preventDefault(); if ((now.mode === "idle" || now.files) && [...e.dataTransfer.types].includes("Files")) drop(true); }); addEventListener("dragleave", (e) => { if (!e.relatedTarget) drop(false); }); addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer.files[0], ok = now.mode === "idle" || now.files; drop(false); if (ok) take(f); });
// ---- a new version: a word in the title bar, installed only when pressed
let newest = {};
// this version may no longer pay; records, keys and the wallet stay within reach
function mustUpdate() { step++; scene(() => ({ below: [h2(t("mustUpdate"), "mild"), p(t("mustUpdateLead")), go(btn("pri", t("update", newest.latest), updateNow), btn("sec", t("openGithub"), () => api("update-page")))] }), { mode: "quiet", side: 0, pic: "look", plain: true }); }
async function updateNow() {
    step++; if (newest.reinstall) return scene(() => ({ below: [h2(t("reinstall"), "mild"), p(t("reinstallLead")), go(btn("pri", t("openGithub"), () => api("update-page")), btn("sec", t("close"), quit))] }), { mode: "quiet", side: 0, pic: "ask", plain: true });
    scene(status("updating", () => t("updatingSub")), { mode: "think", side: 0, pic: "look", locked: true, plain: true }); const r = await api("update-apply"); if (r.status !== "ok") stop(r);
}
async function lookForUpdate() {
  const u = await api("update-check"), b = $("update"); if (!u.latest) return; newest = u; b.hidden = false; b.version = u.latest; b.textContent = t("update", u.latest); b.onclick = updateNow; if (u.must && now.mode === "idle") mustUpdate();
}
setInterval(() => { if (now.mode === "idle") lookForUpdate(); }, 30 * 60_000);
// ---- start
$("lang").append(...LANGS.map(([, n], i) => el("option", { value: i }, n))); $("lang").onchange = (e) => { lang = Number(e.target.value); localStorage.setItem("lang", lang); draw(); paint(false); };
$("records").onclick = records; $("wallet").onclick = () => (connected ? walletPage() : connect()); place(); home(); lookForUpdate();
