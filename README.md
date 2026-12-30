# TermiX X402 API 调用工具

[English](README.en.md)

调用上架在 TermiX 的 X402 API 的桌面程序。打开，按一下，用你自己的钱包付款，结果直接显示出来。支持币安（App 里的 AI 钱包，也叫 Agentic Wallet）、欧易 OKX 钱包、Bitget 钱包。只收 BNB Chain 上的 USD1 或 U。

## 怎么用

**1. 安装。** 把这句话贴给你的 AI（要能在电脑上运行命令，例如 Claude Code 或 Codex）：

> 请安装并打开这个工具：https://github.com/nancyc0813-maker/termix-x402-caller

**2. 选一个 API，按“调用”。** 按钮上写着价格。

**3. 第一次用，先选钱包，再扫码。**

- 欧易 OKX、Bitget：用钱包 App 扫二维码，看手机和电脑是不是同一组数字，一样就在手机上确认付款。每次付款扫一次。
- 币安：第一次用时，用币安 App 扫码登录，再输入手机上显示的 6 位码。

结果直接显示在电脑上。钱包装在电脑浏览器里（扩展程序）的，按二维码下面的“点这里打开”。

**手机不用安装：** 用币安、欧易 OKX 或 Bitget 钱包 App 里的浏览器打开 https://termix-x402.nancy-c0813.workers.dev

以后双击桌面的 “TermiX X402” 图标就能打开。有简体中文、English、한국어、日本語、Tiếng Việt。

<details>
<summary>没有 AI，自己安装</summary>

Windows：打开 PowerShell，贴上这三行。

```powershell
$z="$env:TEMP\termix-x402.zip"; $d="$env:TEMP\termix-x402"; Remove-Item $z,$d -Recurse -Force -ErrorAction SilentlyContinue
iwr https://codeload.github.com/nancyc0813-maker/termix-x402-caller/zip/refs/heads/main -OutFile $z -UseBasicParsing
if (Test-Path $z) { Expand-Archive $z $d -Force; & "$d\termix-x402-caller-main\install.cmd" }
```

Mac：打开“终端”，贴上这一行。

```bash
rm -rf "$TMPDIR/termix-x402-caller-main"; curl -fsSL https://codeload.github.com/nancyc0813-maker/termix-x402-caller/tar.gz/refs/heads/main | tar xz -C "$TMPDIR" && bash "$TMPDIR/termix-x402-caller-main/install.sh"
```

会下载约 150 MB。用浏览器下载的 ZIP 可能会被系统拦下，请用上面的方法。不想用了，先点左上角的钱包名称，按“退出钱包”，再删掉用户文件夹里的 `TermiX-X402` 和桌面图标。付款记录、答案和密钥在用户文件夹的 `.termix-x402-caller`（钱包程序也在里面）；密钥还没到期就先留着，删掉就找不回来。

</details>

## 可以做什么

| 功能 | 价格（写这份说明时） |
|---|---|
| 检查 TermiX 官方技能包有没有被人改过、有没有毒 | 0.003 USD1 或 U |
| 检查我电脑里的 .skill 文件 | 0.003 USD1 或 U |
| 全链数据 API，买 1、3 或 7 天：拿到一把密钥，接上你的交易工具，即时收到 130 多条链的价格、K 线、成交、流动性、持有人、合约风险和钱包动向（数据来自 AVE，币安钱包的链上行情也用它） | 0.1、0.3 或 0.7 USD1 或 U |

需要：币安的 AI 钱包（Agentic Wallet）、欧易 OKX 钱包或 Bitget 钱包，里面有 BNB Chain 上的 USD1 或 U。USDT、USDC 不能付；余额不够就不会付款，会告诉你需要多少。选币安时，币安钱包程序（`@binance/agentic-wallet`）第一次会自动准备好；选另外两个不用装程序。

## 你的钱安全吗

- 钱从你自己的钱包付，工具不碰私钥。
- 只能付给上面这两个 API。收款地址和最高价写死在程序里，对不上就不付。
- 用手机扫码付款时，手机会自己再核对一次价格和收款地址。二维码只能用一次，几分钟就失效。**只确认你自己刚在电脑上按的那一笔，别人发来的二维码不要确认。**
- 断线不会重复扣款，会先查清楚钱有没有动。
- 每天最多 3 USD。
- 工具有新版时会显示“更新”，你按了才更新。关系到付款安全的更新，窗口会请你先更新再付款；记录和密钥照样看得到。连不上 GitHub，或用命令行时，不会拦。程序内的更新只接受作者签名。

**请注意：** 工具挡不住不守规则的 AI，也挡不住会改文件的程序。付款的钱包只放少量的钱；用币安的，再到币安 App 里给 Agentic Wallet 设上限。

只从 `https://github.com/nancyc0813-maker/termix-x402-caller` 下载，别用别人转发的压缩包。网址里带 `pull` 或一长串编号的，也不要装。

<details>
<summary>更多说明</summary>

**检查结果：** `clean` 和审查过的官方版本一样，不保证没有漏洞。`unreviewed` 没审查过，没发现危险内容，先看改了什么。`suspicious` 不要运行。`malicious` 不要安装。

**付款前比对：** 程序里写死的值、API 当场的报价、TermiX 的上架资料。没上架或查不到 TermiX 时会明说，只靠前两样。钱包签完也会先核对再送出，不用链上授权。付款码只能用一次，10 分钟失效。

**按下去就付的情况：** 当场的价格、代币和按钮上写的一样，而且和 TermiX 上架资料一致。只要有一样不同，或查不到 TermiX，就先给你看金额和收款地址，按“确认付款”才付。检查自己的文件一定会先问。

**你的文件：** 查价格时只送出文件的 SHA-256。你按“确认付款”后，文件才和付款一起送出。

**手机扫码怎么传：** 签名经过本项目自己的 Cloudflare 服务器传回电脑，全程加密，服务器看不到内容，6 分钟后删除。

**资料：** 不收集数据。打开时会向两个 API 和 TermiX 查价格，向 GitHub 查有没有新版；付款没有结果时，会自动用你的钱包地址问两个公共的 BNB Chain 节点，看钱有没有动。付款记录、答案和通行证存在你电脑的 `~/.termix-x402-caller`。通行证是明文，请当作密码保管。

**自己用命令行（要有 Node.js 20 以上）：** `node skills/termix-x402-caller/scripts/x402.mjs list`

**桌面程序：** 窗口用官方 Electron，安装时核对校验值。不是网页，不开连接端口，窗口本身不能上网。只有你按“付款凭证”“在浏览器打开”这类按钮，才会用浏览器打开币安、欧易和 Bitget 的官方页、bscscan、本项目的手机页或 GitHub。二维码图做不出来时，会自动用浏览器打开币安的登录页。

**核对文件：** `sha256sum -c SHA256SUMS.txt`（Windows 用 Git Bash，Mac 用 `shasum -a 256 -c SHA256SUMS.txt`）

**测试（不花钱、不上网）：** `node --test`

</details>

这是第三方工具，不是 TermiX 或任何钱包的官方工具。行情数据不是投资建议。有问题在 X 找 [@nancy_c813](https://x.com/nancy_c813)。本项目的代码授权：MIT。币安钱包程序（`@binance/agentic-wallet`）是币安的软件，从 npm 下载，不在 MIT 范围内；Electron 是 MIT；字体是 OFL，授权全文在 `app/fonts`。
