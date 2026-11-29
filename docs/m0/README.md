# M0 截图

同一时刻的原版画面和 Vite 产物画面逐字节相同，所以每种视口只留一张 PNG（`title-*.png`、`battle-*.png`）。`equiv-report.json` 里的 `screenshotSha256` 用 `original/` 和 `vite/` 两个键记下哈希；两边相等时才入库这一张。

更早的提交里曾有 `original-*` 和 `vite-*` 各一份。那些重复文件还在 git 历史中，本提交只是不再跟踪其中一半，没有改写已推送的历史。
