# Puts the program in one folder in your user folder, with an icon on the desktop. No administrator rights, nothing at startup.
# The window program is the official Electron release; its checksum must match the one written here.
param([string]$To = "$env:USERPROFILE\TermiX-X402", [string]$Desktop = [Environment]::GetFolderPath('Desktop'), [string]$Zip = '', [switch]$NoStart)
$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [Text.Encoding]::UTF8
$ver = '45.5.0'; $chip = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }; $arch = if ($chip -eq 'ARM64') { 'arm64' } else { 'x64' }
$sum = @{ x64 = '20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd'; arm64 = '5b00f9a9fb4dff9ce448b7ff33eae14af9318b3207f7a66170254cd541becd48' }[$arch]
$sys = "$env:SystemRoot\System32"; $exe = Join-Path $To 'TermiX X402.exe'; $src = Join-Path $PSScriptRoot 'skills\termix-x402-caller'; $new = "$To.new"; $old = "$To.old"; $mark = 'termix-x402-setup'
function Stop-Setup($text) { Write-Host $text; exit 1 }
# A folder is only ever removed or replaced when this installer made it.
function Test-Ours($d) { (Test-Path -LiteralPath "$d\$mark") -or (Test-Path -LiteralPath "$d\resources\app\installed") -or -not (Get-ChildItem -LiteralPath $d -Force | Select-Object -First 1) }
function Remove-Dir($d) { if (Test-Path -LiteralPath $d) { Remove-Item -LiteralPath $d -Recurse -Force } }
if ($chip -eq 'x86') { Stop-Setup '这台电脑是 32 位的 Windows，这个工具只能在 64 位的 Windows 上用。 / This computer has 32-bit Windows. The tool needs 64-bit Windows.' }
if (-not (Test-Path -LiteralPath "$src\app\main.mjs")) { Stop-Setup '文件不完整，请重新下载。 / Files are missing. Please download again.' }
if (Get-Process 'TermiX X402' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) { Stop-Setup '请先关掉 TermiX X402，再安装一次。 / Please close TermiX X402 and run this again.' }
foreach ($d in $To, $new, $old) { if ((Test-Path -LiteralPath $d) -and -not (Test-Ours $d)) { Stop-Setup "这个文件夹里有别的东西，没有动它。请把它改名或移走，再安装一次： / This folder holds something else, so it was left alone. Rename or move it, then run this again: $d" } }
# Windows' own tar and curl cannot take every letter in a path. They work inside the folder and are given plain names only.
$own = -not $Zip; if ($own) {
  $name = "electron-v$ver-win32-$arch.zip"; $Zip = Join-Path $env:TEMP "termix-x402-$name"
  Write-Host '正在下载程序（约 150 MB）... / Downloading the program (about 150 MB)...'; Push-Location -LiteralPath $env:TEMP
  foreach ($u in "https://github.com/electron/electron/releases/download/v$ver/$name", "https://registry.npmmirror.com/-/binary/electron/$ver/$name") {
    if ((Test-Path -LiteralPath $Zip) -and (Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash -eq $sum) { break }
    & "$sys\curl.exe" -fL --connect-timeout 20 --speed-limit 20000 --speed-time 30 --progress-bar -o "termix-x402-$name" $u
  }; Pop-Location
}
if (-not (Test-Path -LiteralPath $Zip) -or (Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash -ne $sum) { if ($own) { Remove-Item -LiteralPath $Zip -Force -ErrorAction SilentlyContinue }; Stop-Setup '下载没有完成，请检查网络后再试。 / The download did not finish. Check your connection and try again.' }
Write-Host '正在安装... / Installing...'
Remove-Dir $new; Remove-Dir $old; New-Item -ItemType Directory $new | Out-Null; [IO.File]::WriteAllText("$new\$mark", '1')
Copy-Item -LiteralPath $Zip "$new\e.zip"; if ((Get-FileHash -LiteralPath "$new\e.zip" -Algorithm SHA256).Hash -ne $sum) { Remove-Dir $new; Stop-Setup '文件被改动过，没有安装。请再试一次。 / The file was changed, so nothing was installed. Please try again.' }
Push-Location -LiteralPath $new; & "$sys\tar.exe" -xf e.zip; $bad = $LASTEXITCODE -ne 0; Pop-Location
if ($bad) { Remove-Dir $new; Stop-Setup '解压失败。请确认 C 盘还有 1 GB 以上的空间，再安装一次。 / Could not unpack. Make sure drive C has more than 1 GB free, then run this again.' }
Remove-Item -LiteralPath "$new\e.zip" -Force; Rename-Item -LiteralPath "$new\electron.exe" 'TermiX X402.exe'; Remove-Item -LiteralPath "$new\resources\default_app.asar" -Force -ErrorAction SilentlyContinue
Copy-Item -LiteralPath $src "$new\resources\app" -Recurse; Copy-Item -LiteralPath "$PSScriptRoot\LICENSE" "$new\resources\app\LICENSE"; [IO.File]::WriteAllText("$new\resources\app\installed", '1')
Get-ChildItem -LiteralPath "$new\resources\app" -Recurse -File | Unblock-File
if (Test-Path -LiteralPath $To) { Move-Item -LiteralPath $To $old }
try { Move-Item -LiteralPath $new $To } catch { if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old $To }; Stop-Setup "换成新版时失败，旧版没有动。请重开电脑再安装一次。 / Could not put the new version in place. The old one is unchanged. Restart the computer and run this again. ($_)" }
Remove-Item -LiteralPath "$To\$mark" -Force; Remove-Dir $old; if ($own) { Remove-Item -LiteralPath $Zip -Force -ErrorAction SilentlyContinue }
# The icon: an empty shortcut that Explorer itself fills in, because the usual script object loses letters that the system language does not have.
$link = Join-Path $Desktop 'TermiX X402.lnk'
try {
  [IO.File]::WriteAllBytes($link, [byte[]](@(0x4C, 0, 0, 0, 1, 0x14, 2, 0, 0, 0, 0, 0, 0xC0, 0, 0, 0, 0, 0, 0, 0x46) + @(0) * 40 + @(1) + @(0) * 15))
  $l = (New-Object -ComObject Shell.Application).NameSpace($Desktop).ParseName('TermiX X402.lnk').GetLink; $l.Path = $exe; $l.WorkingDirectory = $To; $l.SetIconLocation("$To\resources\app\app\icon.ico", 0); $l.Save()
  if ((New-Object -ComObject Shell.Application).NameSpace($Desktop).ParseName('TermiX X402.lnk').GetLink.Path -ne $exe) { throw 'link' }
  Write-Host '装好了。桌面有 TermiX X402 图标。 / Done. TermiX X402 is on your desktop.'
} catch {
  Remove-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
  Write-Host "装好了，但桌面图标没做成。以后打开这个文件就能用： / Done, but the desktop icon could not be made. Open the program here: $exe"
}
if (-not $NoStart) { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue; Start-Process -FilePath $exe -WorkingDirectory $To }
