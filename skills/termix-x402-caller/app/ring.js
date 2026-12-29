// The living ring. Every step of a call has its own shape, colour and speed, and the icon in the middle turns into the next one.
// Drawn here, with no library. It only shows what ui.js tells it; it decides nothing.
const N = 64, TAU = Math.PI * 2, NS = "http://www.w3.org/2000/svg", DOT = "M24 24h.01", OK = "M9 25l10.5 10.5L39.5 13";
const ICONS = {
  none: [DOT, DOT, DOT],
  wallet: ["M8 14h28a5 5 0 0 1 5 5v15a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5V13a4 4 0 0 1 4-4h22v5", "M41 22h-8a4.5 4.5 0 0 0 0 9h8", "M33.4 26.5h.2"],
  look: ["M21 8a13 13 0 1 1-.01 0", "M30.5 30.5L41 41", "M15.5 21l4 4 7-8"],
  coin: ["M24 6a18 18 0 1 1-.01 0", "M24 13v22", "M30 18.5c-1.5-2-3.5-2.5-6-2.5-3.5 0-6 1.5-6 4 0 5.5 12 2.5 12 8 0 2.5-2.5 4-6 4-2.5 0-4.8-.8-6.2-2.8"],
  call: ["M15 13L5 24l10 11", "M33 13l10 11-10 11", "M28 9l-8 30"],
  ok: [OK, OK, OK],
  bad: ["M12 12l24 24", "M36 12L12 36", DOT],
  ask: ["M16.5 17.5a7.5 7.5 0 1 1 11.5 6.3c-2.6 1.7-4 3-4 6.2", "M24 38.5h.01", "M24 38.5h.01"],
  key: ["M15 14a10 10 0 1 1-.01 0", "M25 24h9", "M34.5 31v-7h7.5v8"],
  list: ["M10 13h28", "M10 24h28", "M10 35h18"],
};
const path = (d) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); return p; };
export const icon = (name) => { const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 48 48"); s.setAttribute("aria-hidden", "true"); s.append(...ICONS[name].map(path)); return s; };
const POINTS = {}; for (const [k, v] of Object.entries(ICONS)) POINTS[k] = v.map((d) => { const p = path(d), l = p.getTotalLength(); return Array.from({ length: N }, (_, i) => { const q = p.getPointAtLength((l * i) / (N - 1)); return [q.x - 24, q.y - 24]; }); });

const mix = (a, b, t) => a + (b - a) * t, ease = (t) => 1 - (1 - t) ** 4, css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`, blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const TEAL = [52, 240, 200], AMBER = [255, 178, 56], RED = [255, 84, 66], BLUE = [66, 104, 220], WHITE = [255, 255, 255];
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// r radius, w stretch, amp how silky, v speed, on brightness, thin 1 = one clean circle, min the smallest radius, top 1 = moves up to make room below
const MODES = {
  idle: { r: 176, w: 1.14, amp: 1.05, v: 0.42, on: 1, thin: 0 }, think: { r: 150, w: 1.12, amp: 0.75, v: 1.5, on: 1.15, thin: 0.25 }, scan: { r: 206, w: 1.02, amp: 0.3, v: 0.8, on: 0.9, thin: 0.4, min: 186 },
  pay: { r: 138, w: 1.05, amp: 0.55, v: 2.6, on: 1.5, thin: 0.3 }, call: { r: 170, w: 1.2, amp: 1.5, v: 3.1, on: 1.35, thin: 0 },
  done: { r: 92, w: 1, amp: 0.1, v: 0.7, on: 1.2, thin: 1, top: 1 }, bad: { r: 92, w: 1, amp: 1.1, v: 1.5, on: 1.25, thin: 0.5, top: 1, red: 1 }, quiet: { r: 84, w: 1, amp: 0.7, v: 0.5, on: 0.8, thin: 0.3, top: 1 },
};
export function makeRing(canvas, still) {
  const g = canvas.getContext("2d"); let W = 1, H = 1, k = 1, cx = 0, cy = 0, topY = 0, mode = "idle", scale = 1;
  const s = { r: 176, w: 1.14, amp: 1.05, v: 0.42, on: 1, thin: 0, y: 0, side: 0.5, solo: 0, red: 0, iy: 0, size: 1 }, to = { ...s }, EASED = Object.keys(s); let ph = 0, kick = 0, shape = POINTS.none, from = shape, goal = shape, st = 1;
  const nodes = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * TAU, v: 0.25 + rnd() * 0.3, k: i % 4, u: rnd() })), dust = Array.from({ length: 260 }, () => ({ a: rnd() * TAU, v: 0.05 + rnd() * 0.2, k: (rnd() * 4) | 0, u: rnd(), z: 0.4 + rnd() * 0.9 }));
  let packs = [], tags = [];
  const pad = () => Object.assign(document.createElement("canvas"), { width: 128, height: 128 }), glow = pad(), tints = new Map(); { const q = glow.getContext("2d"), z = q.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [at, a] of [[0, 1], [0.12, 0.55], [0.4, 0.12], [1, 0]]) z.addColorStop(at, css(WHITE, a)); q.fillStyle = z; q.fillRect(0, 0, 128, 128); }
  const spark = (x, y, r, c, a) => { const key = c.map((v) => (v / 16) | 0).join(); let i = tints.get(key); if (!i) { i = pad(); const q = i.getContext("2d"); q.drawImage(glow, 0, 0); q.globalCompositeOperation = "source-in"; q.fillStyle = css(c, 1); q.fillRect(0, 0, 128, 128); tints.set(key, i); } g.globalAlpha = Math.min(1, a); g.drawImage(i, x - r, y - r, r * 2, r * 2); };
  const wave = (a, n, u) => { const x = 0.17 * Math.sin(2 * a + ph * 0.7 + n * 1.3) + 0.09 * Math.sin(3 * a - ph * 0.9 + n * 2.1), y = 0.2 * Math.sin(2 * a + ph * 0.45 + n * 1.7 + 0.9) + 0.07 * Math.sin(5 * a + ph * 1.1 + n); return x + (y - x) * u; };
  const at = (a, n, u) => { const j = s.red > 0.02 ? s.red * 0.05 * Math.sin(17 * a + ph * 5 + n) : 0, r = s.r * (1 + s.amp * wave(a, n, u) * (1 - s.thin * 0.86) + j + kick * 0.1); return [cx + Math.cos(a) * r * s.w, cy + s.y + Math.sin(a) * r * mix(0.94, 1, s.thin)]; };
  const hue = (a) => { const c = (Math.cos(a) + 1) / 2, two = c < 0.5 ? blend(TEAL, BLUE, (c * 2) ** 1.7) : blend(BLUE, AMBER, ((c - 0.5) * 2) ** 0.6); return blend(blend(two, blend(TEAL, AMBER, s.side), s.solo), RED, s.red); };
  // every thread lies on a straight line between the two edges of its band, so only the edges are worked out
  const M = 108, edge = Array.from({ length: 4 }, () => new Float32Array(M * 4)), edges = () => { for (let n = 0; n < 4; n++) for (let i = 0; i < M; i++) { const a = (i / M) * TAU; [edge[n][i * 4], edge[n][i * 4 + 1]] = at(a, n, 0); [edge[n][i * 4 + 2], edge[n][i * 4 + 3]] = at(a, n, 1); } };
  const loop = (n, u) => { const e = edge[n]; for (let i = 0; i < M * 4; i += 4) { const x = e[i] + (e[i + 2] - e[i]) * u, y = e[i + 1] + (e[i + 3] - e[i + 1]) * u; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); };
  const aim = () => { const m = MODES[mode]; Object.assign(to, { ...m, r: Math.max(m.r * k, m.min || 0), y: m.top ? topY - cy : 0, red: m.red || 0, iy: m.top ? 0 : -46 * k }); };
  function step(dt) {
    const f = 1 - Math.exp(-dt * 4.2); for (const n of EASED) s[n] += (to[n] - s[n]) * f; kick *= Math.exp(-dt * 5); ph += dt * s.v;
    for (const n of nodes) n.a += dt * n.v * (0.6 + s.v * 0.55); for (const n of dust) n.a += dt * n.v * (0.6 + s.v * 0.55);
    if (st < 1) { st = Math.min(1, st + dt / 0.62); const e = ease(st); shape = goal.map((p, i) => p.map((q, j) => [mix(from[i][j][0], q[0], e), mix(from[i][j][1], q[1], e)])); }
    for (const p of packs) { p.t += dt / 0.95; if (p.t >= 1 && !p.hit) { p.hit = true; kick = 1; } } for (const p of tags) p.t += dt / 1.9; packs = packs.filter((p) => p.t < 1.15); tags = tags.filter((p) => p.t < 1);
  }
  function draw() {
    g.setTransform(scale, 0, 0, scale, 0, 0); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.globalCompositeOperation = "lighter"; g.lineJoin = "round"; g.lineCap = "round"; const oy = cy + s.y, own = blend(TEAL, AMBER, s.side), wide = 250 * s.w * (1 - s.solo) * k;
    spark(cx - wide, oy, 430 * k, hue(Math.PI), 0.17 * s.on); spark(cx + wide, oy, 430 * k, hue(0), 0.17 * s.on);
    const c = g.createConicGradient(0, cx, oy); for (let i = 0; i <= 16; i++) c.addColorStop(i / 16, css(hue((i / 16) * TAU), 1)); g.strokeStyle = g.fillStyle = c; edges();
    for (let n = 0; n < 4; n++) {
      g.globalAlpha = 0.085 * s.on * (1 - s.thin * 0.6); g.beginPath(); loop(n, 0); loop(n, 1); g.fill("evenodd"); // the silk between two edges, then its threads
      g.globalAlpha = Math.min(1, 0.18 * s.on); g.lineWidth = 0.75; g.beginPath(); for (let j = 1; j < 15; j++) loop(n, j / 15); g.stroke(); g.globalAlpha = Math.min(1, 0.5 * s.on); g.lineWidth = 1.1; for (const u of [0, 1]) { g.beginPath(); loop(n, u); g.stroke(); }
    }
    if (s.thin > 0.5) { g.globalAlpha = Math.min(1, (s.thin - 0.5) * 1.6); g.lineWidth = 3; g.beginPath(); loop(1, 0.5); g.stroke(); }
    for (const d of dust) { const [x, y] = at(d.a, d.k, d.u); g.globalAlpha = 0.5 * d.z * Math.min(1, s.on); g.fillStyle = css(blend(hue(d.a), WHITE, 0.35), 1); g.fillRect(x, y, d.z * 1.5, d.z * 1.5); }
    for (const n of nodes) { const h = hue(n.a); for (let i = 22; i > 0; i--) { const [x, y] = at(n.a - i * 0.013 * (1 + s.v * 0.35), n.k, n.u); spark(x, y, 5.5 * (1 - i / 24), h, 0.5 * (1 - i / 22) * s.on); } const [x, y] = at(n.a, n.k, n.u), z = 0.6 + 0.4 * Math.min(1, s.r / 140); spark(x, y, 44 * z, h, 0.7 * s.on); spark(x, y, 11 * z, WHITE, 1); }
    for (const p of packs) { const e = p.t < 1 ? p.t * p.t * (3 - 2 * p.t) : 1; if (p.t < 1) for (let i = 30; i >= 0; i--) { const q = Math.max(0, e - i * 0.011), w = 1 - q, x = w * w * p.x + 2 * w * q * mix(p.x, cx, 0.12) + q * q * cx, y = w * w * p.y + 2 * w * q * (oy + 40) + q * q * (oy + s.r); spark(x, y, i ? 9 * (1 - i / 32) : 34, i ? own : [255, 246, 220], i ? 0.6 * (1 - i / 30) : 1); } if (p.t >= 0.96) { const z = (p.t - 0.96) / 0.19; spark(cx, oy, 60 + z * 260, own, 0.7 * (1 - z)); } }
    g.globalCompositeOperation = "source-over"; const seen = Math.min(1, Math.max(...shape[0].map((q) => Math.abs(q[0]))) / 5);
    if (seen > 0.03) { g.globalAlpha = seen; g.strokeStyle = "#fff"; g.lineWidth = 3.1; g.save(); g.translate(cx, oy + s.iy); g.scale(s.size, s.size); for (const p of shape) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); } g.restore(); }
    g.font = `600 15px ${getComputedStyle(document.body).fontFamily}`; for (const p of tags) { const c1 = Math.cos(p.a), n = Math.sin(p.a), r = s.r * 1.05 + 34 * k + ease(Math.min(1, p.t)) * 60 * k, x = cx + c1 * r * s.w, y = oy + n * r, room = c1 < 0 ? x - 16 : W - x - 16; g.globalAlpha = p.t < 0.75 ? 1 : (1 - p.t) * 4; g.strokeStyle = css(hue(p.a), 0.9); g.lineWidth = 1; g.beginPath(); g.moveTo(cx + c1 * (r - 40) * s.w, oy + n * (r - 40)); g.lineTo(x, y); g.stroke(); g.fillStyle = "#fff"; g.textAlign = c1 < 0 ? "right" : "left"; g.fillText(p.text, x + (c1 < 0 ? -8 : 8), y + 5, Math.max(20, room)); }
    g.globalAlpha = 1;
  }
  // Runs with the screen while something happens, at half that when it only waits. It comes to rest when nobody has touched the window for 20 seconds, and while the window is not in front.
  let last = performance.now(), busyUntil = last + 2000, touched = last, pace = 1; for (const e of ["pointermove", "pointerdown", "keydown", "focus"]) addEventListener(e, () => { touched = performance.now(); }, { passive: true }); const wake = (ms = 2500) => { touched = performance.now(); busyUntil = Math.max(busyUntil, touched + ms); pace = 1; if (still) { step(9); step(9); draw(); } };
  const calm = () => (mode === "idle" || MODES[mode].top) && !packs.length; const frame = (t) => { requestAnimationFrame(frame); const quiet = calm() && t > busyUntil; const rest = quiet && (!document.hasFocus() || t - touched > 20_000); if (rest && pace < 0.02) { last = t; return; } if (quiet && t - last < 38) return; const dt = Math.min(1, Math.max(0, (t - last) / 1000)); pace += ((rest ? 0 : 1) - pace) * (1 - Math.exp(-dt * 3)); for (let left = dt * pace; left > 0; left -= 0.05) step(Math.min(0.05, left)); last = t; draw(); }; // a busy computer draws less often, but the ring still arrives on time
  if (!still) requestAnimationFrame(frame);
  return {
    place(w, h, scaleBy, x, y, up) { W = w; H = h; k = scaleBy; cx = x; cy = y; topY = up; scale = Math.min(1.5, devicePixelRatio || 1); canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale); aim(); wake(); draw(); },
    set(name, side) { mode = name; aim(); if (side === null || side === undefined) to.solo = 0; else { to.solo = 1; to.side = side; if (s.solo < 0.05) s.side = side; } wake(); },
    icon(name, big = 1) { to.size = 1.5 * big * k; if (goal === POINTS[name]) return; if (from !== goal && goal === POINTS.none) { s.iy = to.iy; s.size = to.size; } from = shape; goal = POINTS[name]; st = 0; wake(); },
    kick(v = 1) { if (!still) kick = v; }, pack(x, y) { if (!still) packs.push({ x, y, t: 0 }); }, tag(a, text) { if (!still) tags.push({ a, text, t: 0 }); }, clear() { packs = []; tags = []; }, frames: () => ph,
  };
}
