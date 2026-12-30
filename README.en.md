# TermiX X402 API Caller

[简体中文](README.md)

A desktop program that calls X402 APIs listed on TermiX. Open it, press a button, pay from your own wallet, and the result appears. It works with Binance (the AI wallet in the Binance App, called Agentic Wallet), OKX Wallet and Bitget Wallet. It pays only in USD1 or U on BNB Chain.

## How to use it

**1. Install it.** Paste this to your AI (one that can run commands on your computer, such as Claude Code or Codex):

> Please install and open this tool: https://github.com/nancyc0813-maker/termix-x402-caller

**2. Pick an API and press "Call".** The price is on the button.

**3. The first time, choose your wallet, then scan the code.**

- OKX or Bitget: scan the code with the wallet app, check that the phone and the computer show the same digits, and confirm the payment on the phone. You scan once for each payment.
- Binance: the first time, scan with the Binance App to sign in and type the 6 characters your phone shows.

The result appears on the computer. If your wallet is an extension in the browser on this computer, use the link under the code to open it there.

**On a phone there is nothing to install:** open https://termix-x402.nancy-c0813.workers.dev in the browser inside the Binance, OKX or Bitget wallet app.

Next time, open it with the "TermiX X402" icon on your desktop. It speaks 简体中文, English, 한국어, 日本語 and Tiếng Việt.

<details>
<summary>Without an AI</summary>

Windows: open PowerShell and paste these three lines.

```powershell
$z="$env:TEMP\termix-x402.zip"; $d="$env:TEMP\termix-x402"; Remove-Item $z,$d -Recurse -Force -ErrorAction SilentlyContinue
iwr https://codeload.github.com/nancyc0813-maker/termix-x402-caller/zip/refs/heads/main -OutFile $z -UseBasicParsing
if (Test-Path $z) { Expand-Archive $z $d -Force; & "$d\termix-x402-caller-main\install.cmd" }
```

Mac: open Terminal and paste this line.

```bash
rm -rf "$TMPDIR/termix-x402-caller-main"; curl -fsSL https://codeload.github.com/nancyc0813-maker/termix-x402-caller/tar.gz/refs/heads/main | tar xz -C "$TMPDIR" && bash "$TMPDIR/termix-x402-caller-main/install.sh"
```

It downloads about 150 MB. A ZIP downloaded with a browser may be blocked by the system, so please use the way above. To remove the tool, first press the wallet's name at the top left and sign out, then delete `TermiX-X402` in your user folder and the desktop icon. Payment records, answers and keys are in `.termix-x402-caller` in your user folder, together with the wallet program. Keep that folder while a key is still valid: once deleted, the key is gone.

</details>

## What it can do

| What | Price when this was written |
|---|---|
| Check whether the official TermiX skills package was changed or contains malware | 0.003 in USD1 or U |
| Check a .skill file on my computer | 0.003 in USD1 or U |
| On-chain data API for 1, 3 or 7 days: get a key, connect it to your trading tool, and receive live prices, candles, trades, liquidity, holders, contract risk and wallet activity from more than 130 chains (data by AVE, which also supplies Binance Wallet) | 0.1, 0.3 or 0.7 in USD1 or U |

You need the Binance AI wallet (Agentic Wallet), OKX Wallet or Bitget Wallet, with USD1 or U on BNB Chain. USDT and USDC cannot be used. If the balance is too low, nothing is paid and it tells you how much you need. If you choose Binance, its wallet program (`@binance/agentic-wallet`) is made ready the first time. The other two need no program.

## Is your money safe?

- You pay from your own wallet. The tool never touches a private key.
- It can only pay the two APIs above. The receiving address and highest prices are fixed in the script. If something does not match, it does not pay.
- When you pay by scanning, the phone checks the price and the receiving address again by itself. A code works once and ends after a few minutes. **Confirm only the call you just made on your own computer. Never confirm a code that someone sent you.**
- A lost connection does not lead to a second charge. It first finds out whether the money moved.
- It pays at most 3 USD a day.
- When there is a new version, "Update" appears and nothing changes until you press it. Updates inside the program are accepted only with the author's signature. When an update matters for safe payments, the window asks for it before the next payment; records and keys stay visible. It does not hold you back when GitHub cannot be reached or when you use the command line.

**Please note:** the tool cannot stop an AI that ignores the rules, or a program that edits its files. Keep only a small amount in the wallet you pay with. With Binance, also set a limit for your Agentic Wallet in the Binance App.

Download it only from `https://github.com/nancyc0813-maker/termix-x402-caller`. Do not use copies that others send you, or an address that contains `pull` or a long commit number.

<details>
<summary>More details</summary>

**Results:** `clean` is the same as a reviewed official release, which is not a promise that it has no flaws. `unreviewed` was not reviewed and nothing dangerous was found; see what changed first. `suspicious`: do not run it. `malicious`: do not install it.

**Checked before paying:** the values fixed in the script, the API's price at that moment, and the TermiX listing. If an API is not listed or TermiX does not answer, the tool says so and uses the first two. What the wallet signed is checked again before it is sent. No on-chain approval is used. A payment code works once and expires after 10 minutes.

**When one press pays:** the price and token at that moment are the ones on the button, and they match the TermiX listing. If anything differs, or TermiX does not answer, you see the amount and the receiving address first and nothing is paid until you press Confirm payment. Checking your own file always asks first.

**Your file:** the price check sends only its SHA-256. The file itself leaves together with the payment, after you press Confirm payment.

**How scanning works:** the signature returns to the computer through this project's own Cloudflare server. It is encrypted all the way, the server cannot read it, and it is deleted after 6 minutes.

**Your data:** nothing is collected. When it opens, it asks the two APIs and TermiX for prices and GitHub for a new version. When a payment has no answer, your wallet address is sent by itself to two public BNB Chain nodes, to see whether the money moved. Payment records, answers and passes stay in `~/.termix-x402-caller` on your computer. Passes are plain text, so treat them like passwords.

**Command line (needs Node.js 20 or newer):** `node skills/termix-x402-caller/scripts/x402.mjs list`

**The desktop program:** the window is the official Electron release, checked against its checksum when installed. It is not a web page, opens no port, and the window itself cannot go online. Your browser opens only when you press a button such as Payment receipt, and only for the official Binance, OKX and Bitget pages, bscscan, and this project's phone page or GitHub page. If the QR code cannot be drawn, the Binance sign-in page opens in your browser by itself.

**Check the files:** `sha256sum -c SHA256SUMS.txt` (Git Bash on Windows; `shasum -a 256 -c SHA256SUMS.txt` on Mac)

**Tests (no money, no internet):** `node --test`

</details>

This is a third-party tool, not an official tool of TermiX or of any wallet. Market data is not investment advice. Questions: [@nancy_c813](https://x.com/nancy_c813) on X. License of this project's code: MIT. The Binance wallet program (`@binance/agentic-wallet`) is Binance's own software, downloaded from npm and not covered by MIT. Electron is MIT; the fonts are OFL, with the full text in `app/fonts`.
