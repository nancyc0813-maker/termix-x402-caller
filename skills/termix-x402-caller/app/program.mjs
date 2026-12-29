// The desktop program, started by main.mjs. Its own window with its own files: no browser, no web address and no open port.
import { app, BrowserWindow, Menu, ipcMain, nativeTheme, net, protocol, session, shell } from "electron";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeEngine } from "./engine.mjs";
import { makeUpdater } from "./updater.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)), mac = process.platform === "darwin", PAGE = "app://ui/ui.html", hidden = process.env.X402_HIDDEN === "1";
const TYPES = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", woff2: "font/woff2" };
const FILES = new Set(["ui.html", "ui.css", "ui.js", "ring.js", "i18n.js", ...readdirSync(join(HERE, "fonts")).filter((f) => f.endsWith(".woff2")).map((f) => `fonts/${f}`)]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// the same proxy as the rest of the computer, if one is set
const proxy = async () => { const m = /^(?:PROXY|HTTPS) ([\w.-]+:\d+)/.exec(await session.defaultSession.resolveProxy("https://www.binance.com")); return m ? `http://${m[1]}` : null; };
const get = (url, o) => net.fetch(url, o), browser = (url) => { if (!hidden) shell.openExternal(url); }, engine = makeEngine({ open: browser, proxy, fetch: get }), updater = makeUpdater({ root: join(HERE, ".."), fetch: get });
if (process.platform === "win32") app.setAppUserModelId("TermiX.X402.Caller");
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true } }]);

let win = null, updating = false;
const show = () => { if (!win || win.isDestroyed() || hidden) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); };
// ends the program, but never in the middle of a payment: its answer has to be written down first
const leave = () => { if (engine.busy()) setTimeout(leave, 300); else app.quit(); };
const relaunch = () => { app.relaunch(); app.quit(); };
const own = {
  "update-check": async () => updater.check(),
  "update-apply": async () => { if (engine.busy() || updating) return { status: "stopped", code: "busy" }; updating = true; try { const r = await updater.apply(); setTimeout(relaunch, 400); return { status: "ok", ...r }; } catch (e) { updating = false; throw e; } },
  "update-page": async () => { browser(updater.page); return { status: "ok" }; },
};

function open() {
  if (mac) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "windowMenu" }])); else Menu.setApplicationMenu(null);
  nativeTheme.themeSource = "dark";
  // only the program's own files, by name
  protocol.handle("app", (q) => {
    const u = new URL(q.url), f = u.pathname.slice(1); if (u.host !== "ui" || !FILES.has(f)) return new Response("", { status: 404 });
    return new Response(readFileSync(join(HERE, f)), { headers: { "content-type": TYPES[f.split(".").pop()], "content-security-policy": CSP, "x-content-type-options": "nosniff", "cache-control": "no-store" } });
  });
  const may = (p) => p === "clipboard-sanitized-write"; // copying a pass when the user presses "copy"; nothing else
  session.defaultSession.setPermissionRequestHandler((_w, p, done) => done(may(p))); session.defaultSession.setPermissionCheckHandler((_w, p) => may(p));
  session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: d.webContentsId !== undefined && !/^(app:\/\/ui\/|data:|devtools:)/.test(d.url) })); // the window itself never goes online
  win = new BrowserWindow({
    width: 1120, height: 760, minWidth: 880, minHeight: 640, show: false, backgroundColor: "#000000", title: "TermiX X402", ...(mac ? {} : { icon: join(HERE, "icon.ico") }),
    titleBarStyle: mac ? "hiddenInset" : "hidden", ...(mac ? {} : { titleBarOverlay: { color: "#00000000", symbolColor: "#ffffff", height: 48 } }),
    webPreferences: { preload: join(HERE, "preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, spellcheck: false, devTools: !app.isPackaged || hidden, backgroundThrottling: !hidden, offscreen: hidden },
  });
  win.once("ready-to-show", show);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" })); win.webContents.on("will-navigate", (e) => e.preventDefault()); win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  // Closing in the middle of a payment: the window goes away, the program ends when the payment has its answer.
  win.on("close", (e) => { if (!engine.busy()) return; e.preventDefault(); win.hide(); const t = setInterval(() => { if (win.isVisible()) return clearInterval(t); if (!engine.busy()) { clearInterval(t); app.quit(); } }, 500); });
  ipcMain.handle("tool", async (e, name, input) => {
    if (e.senderFrame !== win.webContents.mainFrame || !e.senderFrame.url.startsWith("app://ui/")) throw new Error("not this window");
    if (typeof name !== "string" || (input !== undefined && (input === null || typeof input !== "object"))) return { status: "stopped", code: "bad_input" };
    if (updating && (name === "pay" || name === "install")) return { status: "stopped", code: "busy" }; // the program is about to start again
    try { if (name === "quote" || name === "pay") { const old = await updater.gate(); if (old) return old; } return Object.hasOwn(own, name) ? await own[name](input || {}) : await engine.call(name, input || {}); } catch (x) { return { status: "stopped", code: "error", message: String(x.message || x).slice(0, 300) }; }
  });
  win.loadURL(PAGE);
}
app.on("second-instance", show); app.on("window-all-closed", leave); app.whenReady().then(open);
