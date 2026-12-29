If the user asks you to install or open this tool: run `install.cmd` (Windows) or `bash install.sh` (Mac). It opens the desktop program, and the user does the rest there.

To call the APIs from the chat instead, read `skills/termix-x402-caller/SKILL.md` and follow it. The script is `skills/termix-x402-caller/scripts/x402.mjs`. It has no dependencies.

If the user asks you to use this tool, do not change its files. If the user asks you to develop it: the APIs, receiving address, tokens and highest prices are the block at the top of the script. After a change, run `node --test`; the author signs `update.json` and renews `SHA256SUMS.txt`.
