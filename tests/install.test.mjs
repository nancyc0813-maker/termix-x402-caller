// The two installers. What needs the real 150 MB download runs only when ZIP names that file.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { t } from "./helper.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url)), win = process.platform === "win32", ZIP = process.env.ZIP;
const ps = (to, zip = "Z:\\none.zip", desk = t.home) => { const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(REPO, "install.ps1"), "-To", to, "-Desktop", desk, "-Zip", zip, "-NoStart"], { encoding: "utf8", windowsHide: true }); return { code: r.status, out: r.stdout + r.stderr }; };
const put = (dir, o) => { for (const [k, v] of Object.entries(o)) { mkdirSync(join(dir, k, ".."), { recursive: true }); writeFileSync(join(dir, k), v); } };

test("Windows: folders that hold something else are left alone and named", { skip: !win }, () => {
  for (const end of ["", ".new", ".old"]) { const to = join(t.home, `a${end.slice(1)}`), dir = to + end; put(dir, { "mine.txt": "mine" }); const r = ps(to); assert.equal(r.code, 1); assert.ok(r.out.replace(/\r?\n/g, "").includes(dir), r.out); assert.match(r.out, /Rename or move it/); assert.equal(readFileSync(join(dir, "mine.txt"), "utf8"), "mine"); }
  const to = join(t.home, "b"); put(`${to}.new`, { "termix-x402-setup": "1" }); put(`${to}.old`, { "resources/app/installed": "1" }); assert.match(ps(to).out, /download did not finish/); // ours: goes on
});
test("Windows: 32-bit is told so", { skip: !win }, () => { // Windows sets this variable for every new process, so it is changed inside
  const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `$env:PROCESSOR_ARCHITECTURE = 'x86'; $env:PROCESSOR_ARCHITEW6432 = ''; & '${join(REPO, "install.ps1")}' -To '${join(t.home, "c")}' -Desktop '${t.home}' -Zip 'Z:\\none.zip' -NoStart; exit $LASTEXITCODE`], { encoding: "utf8", windowsHide: true }); assert.equal(r.status, 1); assert.match(r.stdout + r.stderr, /needs 64-bit/);
});
test("Windows: installs into a folder with letters of other languages, icon included, and again over itself", { skip: !win || !ZIP }, () => {
  const to = join(t.home, "东 한 ễ é [1]", "TermiX-X402"); const desk = join(t.home, "바탕 ễ"); mkdirSync(join(to, "..")); mkdirSync(desk); put(`${to}.new`, { "termix-x402-setup": "1" });
  for (let i = 0; i < 2; i++) { const r = ps(to, ZIP, desk); assert.equal(r.code, 0, r.out); assert.match(r.out, /is on your desktop/); assert.ok(existsSync(join(to, "TermiX X402.exe")) && existsSync(join(to, "resources/app/installed"))); assert.ok(!existsSync(join(to, "termix-x402-setup")) && !existsSync(join(to, "resources/app/test-build"))); assert.deepEqual(readdirSync(join(to, "..")), ["TermiX-X402"]); }
  assert.ok(readFileSync(join(desk, "TermiX X402.lnk")).includes(Buffer.from(join(to, "TermiX X402.exe"), "utf16le")));
});
// The Mac script runs here against stand-ins for the Mac's own programs. A real Mac is still needed to see the program open.
const bash = win ? "C:/Program Files/Git/bin/bash.exe" : "/bin/bash";
function mac(to, running = "") {
  const bin = join(t.home, "bin"), sums = /arm64\) arch=arm64; sum=([0-9a-f]{64})/.exec(readFileSync(join(REPO, "install.sh"), "utf8"))[1], u = (p) => p.replaceAll("\\", "/").replace(/^([A-Z]):/i, (_, d) => (win ? `/${d.toLowerCase()}` : `${d}:`));
  put(bin, { uname: '#!/bin/bash\n[ "$1" = -m ] && echo arm64 || echo Darwin\n', curl: '#!/bin/bash\nwhile [ "$1" != -o ]; do shift; done; echo zip > "$2"\n', shasum: `#!/bin/bash\necho "${sums}  x"\n`, ditto: '#!/bin/bash\nmkdir -p "$3/Electron.app/Contents/MacOS"; echo x > "$3/Electron.app/Contents/MacOS/Electron"\n', ps: `#!/bin/bash\necho /sbin/launchd\necho "${running && u(running)}"\n` });
  const r = spawnSync(bash, ["-c", `chmod +x "${u(bin)}"/*; export PATH="${u(bin)}:$PATH" X402_TO="${u(to)}" X402_DESKTOP="${u(t.home)}" X402_NO_START=1; "$BASH" "${u(join(REPO, "install.sh"))}"`], { encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr };
}
test("Mac script: installs, installs again, and keeps what is not its own", { skip: !existsSync(bash) }, () => {
  const to = join(t.home, "m 1"); for (let i = 0; i < 2; i++) { const r = mac(to); assert.equal(r.code, 0, r.out); assert.ok(existsSync(join(to, "app/installed")) && existsSync(join(to, "TermiX X402.app/Contents/MacOS/Electron"))); assert.ok(!existsSync(`${to}.old`) && !existsSync(`${to}.new`) && !existsSync(join(to, "termix-x402-setup"))); }
  for (const end of ["", ".new", ".old"]) { const at = join(t.home, `n${end.slice(1)}`); put(at + end, { "mine.txt": "mine" }); const r = mac(at); assert.equal(r.code, 1); assert.match(r.out, /Rename or move it/); assert.equal(readFileSync(join(at + end, "mine.txt"), "utf8"), "mine"); }
});
test("Mac script: asks to close the program first", { skip: !existsSync(bash) }, () => { const to = join(t.home, "m2"); mac(to); writeFileSync(join(to, "app/seen"), ""); const r = mac(to, `${to}/TermiX X402.app/Contents/MacOS/Electron ${to}/app`); assert.equal(r.code, 1); assert.match(r.out, /close TermiX X402/); assert.ok(existsSync(join(to, "app/seen"))); });
