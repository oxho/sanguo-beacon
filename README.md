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

`tools/build.py` 已废弃。它只拼接 `src/*.js`，不会编译 `src/*.ts`，不能用来打当前的游戏。正式产物只走 `npm run build`，输出 `dist/index.html`。

## 源码怎么放

游戏仍按文件名顺序拼进同一个 `'use strict'` 函数。`scripts/assemble.ts` 用 esbuild 去掉 `src/*.ts` 的类型，再和 `src/*.js` 一起拼接。`src/` 里除 `shell.html`、`.js`、`.ts`、`.d.ts` 以外的扩展名会让构建失败。`npm run build` 先跑 `tsc --noEmit`。新写的 TypeScript 在检查范围内；原来的 `.js` 还不要求通过检查。

## 规则壳（M1）

关卡模式的逻辑固定 30 Hz。1×/2×/3× 只是每个显示帧多跑几次 1/30 秒。Boss 阵亡后的 slowmo 只放慢镜头和特效时钟，不缩放逻辑步长。战斗随机数是 `rndB`/`rrB`，特效随机数是默认的 `rnd`/`rr`。每关开局按关卡种子重置，并调用 `resetLevelState()` 清掉上一局留下来的时钟：`G.t`、`G.slowmo`、`G.phaseT`、`G.trickle`、`G.trickleN`、`G.clearT`、`G.waveT`、`G.bossAlive`、`G.bossDown`、`G.advance`、`G.started`、`G.timeScale`、`G.waveKills`、`G.waveLeaks`、`G.slain`、`G.seen`、血条和半帧累加器。`G.run` 和 `G.best` 是生涯计数，不在这张清单里。同一页面里连打、点「重打」、点「下一关」的结果要和新开一个页面一致。上下文丢失的次数记在 sessionStorage；写不进去时把次数接在原来的 `window.name` 后面，不把原名清掉。连续丢失最多自动刷新一次，然后停在「点此重试」。只有连续大约 45 秒没有再丢失，才把计数清掉，所以启动后不久就丢上下文不会把次数抹掉。

## 换皮试点（M2）

只换了黄巾兵（原骷髅步兵）、箭楼 Lv1–Lv3、第 1 关步战吕布（沿用原作骨巨人的战斗数值）。建模仍是程序化网格，没有 glTF，也没有贴图文件。战斗 HUD 用系统字体画中文。战斗随机数和关卡哈希应与 M1 一致。

```bash
node scripts/m2-capture.mjs
```

测量表在 `docs/m2/detail-pass-s8.md`。截图脚本会把 JPEG 写到 `docs/m2/shots/`，这些图不进仓库。`docs/m2/shots.json` 记下每张实战图的哈希、拍摄 tick、在场单位数和屏幕坐标。脚本会检查目标单位落在画面内，并且单位周围的平均亮度过得去，不合格就失败。

## 核对

```bash
npm run check:repro
npm run check:m1
```

`npm run check:m1` 用固定种子混合 1/30、1/60、1/120、拖帧和抖动，并且每帧调用 `present()`。渲染在逻辑坐标之间按剩余时间插值，120 Hz 不再被 10.5 ms 跳帧压到 60 fps。`npm run check:m1:mutants` 会在临时副本里注入四类错误，确认回放能抓住渲染层改战斗状态。结果写在 `docs/m1/`。截图生成到 `docs/m1/shots/`（不入库），仓库里只留哈希。M0 的等价脚本还在 `scripts/m0-check-equiv.mjs`，也留在 M0 分支上。规则壳改了循环之后，它和现在的产物对不上是预期的，M1 的基准是带逻辑帧号的回放。
