// Starts the program. An update that was cut off is undone first, before any other file of the program is read.
import { app, dialog } from "electron";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanEnv, restore } from "./boot.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."); cleanEnv(process.env, ROOT);
const home = process.env.X402_HOME || join(homedir(), ".termix-x402-caller"); mkdirSync(home, { recursive: true, mode: 0o700 });
app.setPath("userData", join(home, "window"));
// one at a time: a second start must not undo an update that the first one is just installing
if (!app.requestSingleInstanceLock()) app.quit();
else try { restore(ROOT); await import("./program.mjs"); }
catch (e) { if (process.env.X402_HIDDEN !== "1") dialog.showErrorBox("TermiX X402", `文件不完整，请重新安装。付款记录和密钥不受影响。\nSome files are damaged. Please install again. Your payment records and keys are not affected.\n\n${e.message}`); else console.error(e); app.exit(1); }
