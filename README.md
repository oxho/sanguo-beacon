# 三国烽火

网页试玩版的工程底座（M0）。这一版只把改造基底收成 Vite + TypeScript，并打出一份可直接打开的单 HTML。玩法、数值和渲染仍是原作，没有固定步长、关卡结算或中文界面。

## 来源与许可证

基于 [kevintngo/cinderwatch](https://github.com/kevintngo/cinderwatch) 提交 [`6640b81286df8b1fd2e5a745b48211c4a9323f83`](https://github.com/kevintngo/cinderwatch/commit/6640b81286df8b1fd2e5a745b48211c4a9323f83)（MIT）改造。

- 原作代码：MIT，`Copyright (c) 2026 kevintngo`，全文见 [LICENSE](LICENSE)。
- 本作改动：同一份 MIT 下增加 `Copyright (c) 2026 oxho`。
- 运行时内联 [three.js](https://threejs.org) **r170**（MIT），许可证全文在 [vendor/LICENSE-three.txt](vendor/LICENSE-three.txt)。

`media/` 里的预览视频 `media/gameplay-20s.mp4` 和同目录截图都是**原作画面**。

打好的 `dist/index.html` 文件头有一段 HTML 注释，写明上述两行版权、three.js r170 和 `SPDX-License-Identifier: MIT`。

## 环境

Node.js 22 或更新。生产包不需要网络：页面里是两段内联脚本（three.js 和游戏）加在同一个 HTML 里。

```bash
npm ci
npm run dev      # http://localhost:5173 ，改完 src 后刷新页面
npm run build    # 类型检查 + dist/index.html + 文件头署名检查
```

用浏览器直接打开 `dist/index.html`（`file://`）即可玩。网页托管方式（GitHub Pages 或只发 zip）待定，本仓库没有部署脚本。

`tools/build.py` 仍按原作方式拼接 `src/shell.html`。在当前源码上它应和 `npm run build` 写出同一份 HTML（根目录的 `index.html` 只是这条兼容路径的产物，正式产物是 `dist/index.html`）。

## 源码怎么放

`src/*.js` 保持原作的经典脚本，按文件名顺序拼进同一个 `'use strict'` 函数，互相看得见彼此的顶层名字。M0 不把它们拆成 ES module，以免改动词法作用域和玩法。TypeScript 用在构建侧：`vite.config.ts`、`scripts/assemble.ts`、`src/entry.ts`。`tsconfig.json` 开了 `allowJs`，游戏脚本先不逐个收紧类型。

## 核对

```bash
npm run check:repro    # 连续两次干净构建，SHA-256 必须相同
node scripts/check-equiv.mjs
```

`scripts/check-equiv.mjs` 优先用本机 Google Chrome，没有就用 Playwright 自带的 Chromium。它会：

1. 用基线提交里的 `tools/build.py` 打出原版 `index.html`（应为 1,110,764 字节，git blob `77b7d9db…`）。
2. 对比原版和 `dist/index.html` 的原始字节、`gzip -9` 字节（预算 ≤ 2 MB / ≤ 600 KB），以及两边 `<script>` 正文是否一致。
3. 用本机 Chrome（Playwright，`file://`）把两份产物都打开。无控制台 error；以 `#seed=4&manual=1&noscale=1` 进入，用原作的 `__cw.tick(1/60)` 固定步长（与 `tools/record.js` 相同）放塔、打到一局结束，对比波次、金币、烽火值（`lives`）和胜负。
4. 把标题出现时和战斗中的画面写到 `docs/m0/`（390×844 与 1280×800，两版各一组）。

原作正式循环是变步长，而且战斗和特效共用一个 RNG。墙钟下的 `requestAnimationFrame` 不能逐帧对齐。上面的对比是**同一份固定步长操作脚本**下的状态，不是随便打开页面的墙钟轨迹。
