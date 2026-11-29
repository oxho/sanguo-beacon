# M1 记录

`npm run check:m1` 生成这些文件。

- `replay.json` / `rng-split.json`：三关回放、1×/3×、打乱特效随机数、换种子、换分辨率。
- `save.json`：胜负结算、刷新、bak、localStorage 抛错。
- `context.json`：WebGL 上下文丢失后的重载。
- `ui.json`：选关、关于的文字和按钮尺寸。
- `*.png`：结算、选关、关于、中断提示。

规则：

- 逻辑固定 30 Hz。倍速只是每个显示帧多跑几次 1/30 秒。
- slowmo 只放慢镜头和特效时钟，不缩放逻辑步长。
- `rndB`/`rrB` 是战斗流，`rnd`/`rr` 默认是特效流。
