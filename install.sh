#!/bin/bash
# Mac: puts the program in ~/TermiX-X402 with an icon on the desktop. The window program is the official Electron release; its checksum must match.
set -e; cd "$(dirname "$0")"; ver=45.5.0; to="${X402_TO:-$HOME/TermiX-X402}"; desk="${X402_DESKTOP:-$HOME/Desktop}"; mark=termix-x402-setup
case "$(uname -m)" in arm64) arch=arm64; sum=00d345b061064de7e6e2c02bec7ffa1adb7ef488fe4b673bd8ad3e059a182245;; x86_64) arch=x64; sum=9ce4b0e25ce95e743b2d8f04ebfbfd76027060ff8b47829de22334fbdbdd4cc4;; *) echo "This Mac is not supported."; exit 1;; esac
[ "$(uname -s)" = Darwin ] || { echo "This installer is for Mac."; exit 1; }
# A folder is only ever removed or replaced when this installer made it.
ours() { [ -e "$1/$mark" ] || [ -e "$1/app/installed" ] || [ -z "$(ls -A "$1")" ]; }
for d in "$to" "$to.new" "$to.old"; do if [ -e "$d" ] && ! ours "$d"; then echo "这个文件夹里有别的东西，没有动它。请把它改名或移走，再安装一次： / This folder holds something else, so it was left alone. Rename or move it, then run this again: $d"; exit 1; fi; done
if ps -axo command= | grep -F -- "$to/TermiX X402.app/Contents/MacOS/" | grep -vqF grep; then echo "请先关掉 TermiX X402，再安装一次。 / Please close TermiX X402 and run this again."; exit 1; fi
zip="$(mktemp -d)/electron.zip"; ok=""; for u in "https://github.com/electron/electron/releases/download/v$ver" "https://registry.npmmirror.com/-/binary/electron/$ver"; do
  echo "正在下载程序... / Downloading the program..."; curl -fL --connect-timeout 20 --progress-bar -o "$zip" "$u/electron-v$ver-darwin-$arch.zip" || continue
  [ "$(shasum -a 256 "$zip" | cut -d' ' -f1)" = "$sum" ] && ok=1 && break
done; [ -n "$ok" ] || { echo "下载没有完成，请检查网络后再试。 / The download did not finish."; exit 1; }
rm -rf "$to.new" "$to.old"; mkdir -p "$to.new"; echo 1 > "$to.new/$mark"; ditto -xk "$zip" "$to.new"; mv "$to.new/Electron.app" "$to.new/TermiX X402.app"; cp -R skills/termix-x402-caller "$to.new/app"; cp LICENSE "$to.new/app/"; echo 1 > "$to.new/app/installed"
if [ -e "$to" ]; then mv "$to" "$to.old"; fi; mv "$to.new" "$to" || { [ -e "$to.old" ] && mv "$to.old" "$to"; echo "换成新版时失败，旧版没有动。 / Could not put the new version in place. The old one is unchanged."; exit 1; }; rm -rf "$to.old" "$to/$mark"; rm -rf "$(dirname "$zip")"
printf '#!/bin/bash\nunset ELECTRON_RUN_AS_NODE\nnohup "%s/TermiX X402.app/Contents/MacOS/Electron" "%s/app" >/dev/null 2>&1 &\n' "$to" "$to" > "$desk/TermiX X402.command"; chmod +x "$desk/TermiX X402.command"
echo "装好了。桌面有 TermiX X402 图标。 / Done. TermiX X402 is on your desktop."; [ -n "$X402_NO_START" ] || "$desk/TermiX X402.command"
