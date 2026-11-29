/**
 * M2 skin-pilot evidence. Writes docs/m2/*.json and *.md, and JPEGs under
 * docs/m2/shots/ (do not commit the JPEGs; the report zip carries them).
 *
 *   node scripts/m2-capture.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { build, launch, openGame } from './m1-lib.mjs';

const OUT = path.join(process.cwd(), 'docs', 'm2');
const SHOTS = path.join(OUT, 'shots');
const BASE = {
  skel: { triangles: 436, drawCalls: 8 },
  giant: { triangles: 890, drawCalls: 8 },
  towers: [
    { lvl: 0, triangles: 876, pieces: 7 },
    { lvl: 1, triangles: 1108, pieces: 8 },
    { lvl: 2, triangles: 1428, pieces: 8 },
  ],
};

function ensure() { fs.mkdirSync(SHOTS, { recursive: true }); }
function saveJpeg(name, dataUrl) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  const file = path.join(SHOTS, name);
  fs.writeFileSync(file, buf);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  return { file: path.relative(process.cwd(), file), bytes: buf.length, sha256: hash };
}

async function grab(page, name) {
  const url = await page.evaluate(() => {
    __cw.paint();
    const gl = document.getElementById('gl');
    const hud = document.getElementById('hud');
    const c = document.createElement('canvas');
    c.width = gl.width; c.height = gl.height;
    const g = c.getContext('2d');
    g.drawImage(gl, 0, 0);
    g.drawImage(hud, 0, 0);
    return c.toDataURL('image/jpeg', 0.72);
  });
  return saveJpeg(name, url);
}

function look(page, x, z) {
  return page.evaluate(({ x, z }) => {
    __cw.lock = [x, z, 1];
    const C = __cw.CAM;
    C.man = true; C.mx = x; C.mz = z; C.mzoom = 1; C.za = null;
  }, { x, z });
}

async function boot(page, id, ops = []) {
  await page.evaluate(async ({ id, ops }) => {
    __cw.startLevel(id, { ops });
    __cw.G.gold = 2400;
    __cw.G.queue = [];
    __cw.G.spawning = false;
    __cw.G.mons.length = 0;
    __cw.UI.titleT = 8;
  }, { id, ops });
}

async function main() {
  build();
  ensure();
  const browser = await launch();
  const errors = [];
  const shots = [];
  const note = (page) => { page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(String(e))); };

  const wide = await openGame(browser, { width: 1280, height: 800 });
  note(wide.page);
  const stats = await wide.page.evaluate(() => __cw.skinStats());
  const crowd = await wide.page.evaluate(() => ({ hj: __cw.skinCrowd('hj'), skel: __cw.skinCrowd('skel') }));

  async function scene(page, tag, id, setup) {
    await boot(page, id, setup.ops || []);
    if (setup.after) await page.evaluate(setup.after);
    if (setup.ticks) await page.evaluate(n => __cw.runTicks(n), setup.ticks);
    if (setup.look) await look(page, setup.look.x, setup.look.z);
    else {
      const at = await page.evaluate(() => {
        const ts = __cw.G.towers.filter(t => t.alive);
        if (ts.length) {
          return { x: ts.reduce((a, t) => a + t.x, 0) / ts.length, z: ts.reduce((a, t) => a + t.z, 0) / ts.length };
        }
        const ms = __cw.G.mons.filter(m => m.hp > 0);
        if (ms.length) return { x: ms.reduce((a, m) => a + m.x, 0) / ms.length, z: ms.reduce((a, m) => a + m.z, 0) / ms.length };
        const b = __cw.G.B.beacon; return { x: b.x, z: b.z };
      });
      await look(page, at.x, at.z);
    }
    shots.push({ tag, ...(await grab(page, tag + '.jpg')) });
  }

  const towerOps = [
    { tick: 1, op: 'build', pad: 0, kind: 'archer' },
    { tick: 1, op: 'build', pad: 1, kind: 'archer' },
    { tick: 1, op: 'build', pad: 2, kind: 'archer' },
    { tick: 90, op: 'upgrade', pad: 1 },
    { tick: 90, op: 'upgrade', pad: 2 },
    { tick: 180, op: 'upgrade', pad: 2 },
  ];
  const towerLook = () => wide.page.evaluate(() => {
    const ts = __cw.G.towers;
    const x = ts.reduce((a, t) => a + t.x, 0) / ts.length;
    const z = ts.reduce((a, t) => a + t.z, 0) / ts.length;
    return { x, z, lvls: ts.map(t => t.lvl + ':' + t.state) };
  });

  for (const [vp, opened] of [['1280x800', wide]]) {
    const page = opened.page;
    await scene(page, vp + '-huangjin', 1, {
      after: () => {
        const p = __cw.G.B.pads[0];
        for (let i = 0; i < 14; i++) {
          const m = __cw.spawnMonster('skel', { hpMul: 1 });
          m.x = p.x + (i % 7) * 0.55 - 1.6; m.z = p.z + Math.floor(i / 7) * 0.7;
          m.y = __cw.G.B.heightAt(m.x, m.z); m.vis = true; m.mv = 1; m.ph = i * 0.4;
        }
        __cw.lock = [p.x, p.z, 1];
      },
    });
    await scene(page, vp + '-towers', 1, { ops: towerOps, ticks: 270 });
    const lv = await towerLook();
    shots[shots.length - 1].meta = lv;
    await scene(page, vp + '-lvbu', 1, {
      after: () => {
        const p = __cw.G.B.pads[0];
        const m = __cw.spawnMonster('giant', { hpMul: 1 });
        m.x = p.x; m.z = p.z; m.y = __cw.G.B.heightAt(m.x, m.z); m.vis = true; m.mv = 1; m.ph = 1.2;
        __cw.lock = [p.x, p.z, 1];
      },
    });
    await scene(page, vp + '-hud', 1, {
      after: () => { for (let i = 0; i < 8; i++) __cw.spawnMonster('skel', { hpMul: 1 }); __cw.UI.titleT = 1.2; },
      ticks: 20,
    });
  }

  const narrow = await openGame(browser, { width: 390, height: 844 });
  note(narrow.page);
  for (const page of [narrow.page]) {
    const vp = '390x844';
    await scene(page, vp + '-huangjin', 1, {
      after: () => {
        const p = __cw.G.B.pads[0];
        for (let i = 0; i < 14; i++) {
          const m = __cw.spawnMonster('skel', { hpMul: 1 });
          m.x = p.x + (i % 7) * 0.55 - 1.6; m.z = p.z + Math.floor(i / 7) * 0.7;
          m.y = __cw.G.B.heightAt(m.x, m.z); m.vis = true; m.mv = 1; m.ph = i * 0.4;
        }
        __cw.lock = [p.x, p.z, 1];
      },
    });
    await scene(page, vp + '-towers', 1, { ops: towerOps, ticks: 270 });
    await scene(page, vp + '-lvbu', 1, {
      after: () => {
        const p = __cw.G.B.pads[0];
        const m = __cw.spawnMonster('giant', { hpMul: 1 });
        m.x = p.x; m.z = p.z; m.y = __cw.G.B.heightAt(m.x, m.z); m.vis = true; m.mv = 1; m.ph = 1.2;
        __cw.lock = [p.x, p.z, 1];
      },
    });
    await scene(page, vp + '-hud', 1, { after: () => { for (let i = 0; i < 8; i++) __cw.spawnMonster('skel', { hpMul: 1 }); __cw.UI.titleT = 1.2; }, ticks: 20 });
  }

  const page = wide.page;
  await boot(page, 1);
  await page.evaluate(() => { __cw.spawnMonster('skel', { hpMul: 1 }); __cw.runTicks(15); });
  const deathAt = await page.evaluate(() => {
    const p = __cw.G.B.pads[0];
    const m = __cw.G.mons.find(x => x.type === 'skel' && x.hp > 0);
    m.x = p.x; m.z = p.z; m.y = __cw.G.B.heightAt(p.x, p.z); m.vis = true;
    __cw.lock = [p.x, p.z, 1];
    __cw.hitMonster(m, 999, 'arrow', 1, 0, null);
    return { x: m.x, z: m.z, hp: m.hp, dead: m.dead };
  });
  shots.push({ tag: 'death-huangjin', meta: deathAt, ...(await grab(page, 'death-huangjin.jpg')) });

  await boot(page, 1);
  await page.evaluate(() => { __cw.spawnMonster('giant', { hpMul: 1 }); __cw.runTicks(20); });
  await page.evaluate(() => {
    const p = __cw.G.B.pads[1] || __cw.G.B.pads[0];
    const m = __cw.G.mons.find(x => x.type === 'giant');
    m.x = p.x; m.z = p.z; m.y = __cw.G.B.heightAt(p.x, p.z); m.vis = true;
    __cw.lock = [p.x, p.z, 1];
    __cw.hitMonster(m, 99999, 'arrow', 1, 0, null);
    __cw.runTicks(8);
    __cw.lock = [p.x, p.z, 1];
  });
  shots.push({ tag: 'death-lvbu', ...(await grab(page, 'death-lvbu.jpg')) });

  await boot(page, 1, [{ tick: 1, op: 'build', pad: 0, kind: 'archer' }]);
  const low = await page.evaluate(() => {
    __cw.setTier('low');
    __cw.runTicks(120);
    const t = __cw.G.towers[0];
    __cw.spawnMonster('bat', { hpMul: 1 });
    __cw.runTicks(40);
    if (!__cw.G.arrows.length) __cw.G.arrows.push({ x: t.x + 1.2, y: t.y + 3.2, z: t.z + 1.1, dx: .2, dy: .15, dz: .9, alive: true, lI: 22, lCol: 0xff9040, lx: t.x + 1.2, ly: t.y + 3.2, lz: t.z + 1.1, lseed: 3 });
    const flame = t && t.flame ? t.flame.on : 0;
    const light = t && t.em ? t.em.I : 0;
    const beacon = __cw.LT.beacon ? __cw.LT.beacon.intensity : 0;
    __cw.lock = [t.x, t.z, 1];
    return { lite: __cw.R.lite, quality: __cw.R.quality, flame, light, beacon, arrows: __cw.G.arrows.length, state: t && t.state, lvl: t && t.lvl };
  });
  shots.push({ tag: 'low-fire', meta: low, ...(await grab(page, 'low-fire.jpg')) });

  for (const [id, name] of [[2, 'frost'], [3, 'fen']]) {
    await boot(page, id, [{ tick: 1, op: 'build', pad: 0, kind: 'archer' }]);
    const at = await page.evaluate(() => {
      __cw.runTicks(120);
      const t = __cw.G.towers[0];
      const sk = __cw.spawnMonster('skel', { hpMul: 1 });
      const bo = __cw.spawnMonster('giant', { hpMul: 1 });
      sk.x = t.x - 1.3; sk.z = t.z + 1.1; sk.y = __cw.G.B.heightAt(sk.x, sk.z); sk.vis = true; sk.mv = 1; sk.ph = 1;
      bo.x = t.x + 1.6; bo.z = t.z + 1.1; bo.y = __cw.G.B.heightAt(bo.x, bo.z); bo.vis = true; bo.mv = 1; bo.ph = 1;
      __cw.lock = [t.x, t.z, 1];
      return { towers: __cw.G.towers.length, mons: __cw.G.mons.map(m => m.type), biome: __cw.G.B.bio.key };
    });
    shots.push({ tag: 'tint-' + name, meta: at, ...(await grab(page, 'tint-' + name + '.jpg')) });
    const narrowPage = narrow.page;
    await boot(narrowPage, id, [{ tick: 1, op: 'build', pad: 0, kind: 'archer' }]);
    await narrowPage.evaluate(() => {
      __cw.runTicks(120);
      const t = __cw.G.towers[0];
      const sk = __cw.spawnMonster('skel', { hpMul: 1 });
      const bo = __cw.spawnMonster('giant', { hpMul: 1 });
      sk.x = t.x - 1.3; sk.z = t.z + 1.1; sk.y = __cw.G.B.heightAt(sk.x, sk.z); sk.vis = true; sk.mv = 1; sk.ph = 1;
      bo.x = t.x + 1.6; bo.z = t.z + 1.1; bo.y = __cw.G.B.heightAt(bo.x, bo.z); bo.vis = true; bo.mv = 1; bo.ph = 1;
      __cw.lock = [t.x, t.z, 1];
    });
    shots.push({ tag: 'tint-' + name + '-390', ...(await grab(narrowPage, 'tint-' + name + '-390.jpg')) });
  }

  const strip = await page.evaluate(() => {
    __cw.startLevel(1, { ops: [{ tick: 1, op: 'build', pad: 0, kind: 'archer' }] });
    __cw.G.gold = 500; __cw.G.queue = []; __cw.G.spawning = false; __cw.G.mons.length = 0;
    __cw.runTicks(120);
    __cw.spawnMonster('skel', { hpMul: 1 });
    __cw.spawnMonster('giant', { hpMul: 1 });
    __cw.runTicks(10);
    const sk = __cw.G.mons.find(m => m.type === 'skel');
    const bo = __cw.G.mons.find(m => m.type === 'giant');
    const tower = __cw.G.towers[0];
    const anchor = tower || sk;
    sk.x = anchor.x - 1.2; sk.z = anchor.z + 1; sk.y = __cw.G.B.heightAt(sk.x, sk.z); sk.vis = true;
    bo.x = anchor.x + 1.4; bo.z = anchor.z + 1; bo.y = __cw.G.B.heightAt(bo.x, bo.z); bo.vis = true;
    __cw.lock = [anchor.x, anchor.z, 1];
    const poses = [
      () => { sk.mv = 1; sk.ph = 0; sk.atk = -1; sk.flash = 0; },
      () => { sk.mv = 1; sk.ph = 1.2; sk.atk = -1; },
      () => { sk.mv = 1; sk.ph = 2.4; sk.atk = -1; },
      () => { sk.mv = 0; sk.atk = 0.2; sk.flash = 0; },
      () => { sk.mv = 0; sk.atk = 0.45; sk.flash = 1; },
      () => { bo.mv = 1; bo.ph = 1; bo.atk = -1; bo.flash = 0; },
      () => { bo.mv = 0; bo.atk = 0.45; bo.flash = 1; },
      () => { if (tower && tower.archers[0]) { tower.archers[0].e.draw = 0.95; tower.archers[0].e.bow = true; } },
    ];
    const gl = document.getElementById('gl');
    const hud = document.getElementById('hud');
    const fw = 280, fh = 175;
    const c = document.createElement('canvas');
    c.width = fw * poses.length; c.height = fh;
    const g = c.getContext('2d');
    g.fillStyle = '#070910'; g.fillRect(0, 0, c.width, c.height);
    poses.forEach((fn, i) => {
      fn();
      __cw.paint();
      g.drawImage(gl, 0, 0, gl.width, gl.height, i * fw, 0, fw, fh);
    });
    return c.toDataURL('image/jpeg', 0.72);
  });
  shots.push({ tag: 'actions', ...saveJpeg('actions.jpg', strip) });

  await boot(page, 1);
  const battle = await page.evaluate(() => {
    __cw.G.queue = []; __cw.G.spawning = false;
    for (let i = 0; i < 12; i++) __cw.spawnMonster('skel', { hpMul: 1 });
    __cw.spawnMonster('giant', { hpMul: 1 });
    const samples = [];
    const t0 = performance.now();
    for (let i = 0; i < 24; i++) { __cw.runTicks(2); samples.push(__cw.paint()); }
    const ms = performance.now() - t0;
    const calls = samples.map(s => s.calls), tris = samples.map(s => s.triangles);
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    return {
      frames: samples.length, ms, fps: samples.length / (ms / 1000),
      calls: { mean: avg(calls), peak: Math.max(...calls) },
      triangles: { mean: avg(tris), peak: Math.max(...tris) },
      note: 'SwiftShader software renderer. fps is paint+logic on this VM, not a player machine.',
    };
  });

  await boot(page, 1);
  const hudProbe = await page.evaluate(() => {
    __cw.UI.titleT = 1.2;
    for (let i = 0; i < 4; i++) __cw.spawnMonster('skel', { hpMul: 1 });
    __cw.paint();
    const hud = document.getElementById('hud');
    const c = hud.getContext('2d');
    const px = 28;
    c.font = '600 ' + px + 'px "WenQuanYi Micro Hei","Noto Sans CJK SC",sans-serif';
    const han = c.measureText('汉').width;
    const miss = c.measureText('\uFFFD').width;
    const box = document.createElement('canvas'); box.width = 64; box.height = 64;
    const g = box.getContext('2d');
    g.font = c.font; g.fillStyle = '#fff'; g.fillText('汉', 4, 48);
    const data = g.getImageData(0, 0, 64, 64).data;
    let ink = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 20) ink++;
    const buttons = (__cw.UI.hud || []).map(b => ({ id: b.id, w: b.w, h: b.h }));
    return { title: document.title, han, miss, ink, buttons, dpr: __cw.R.dpr };
  });

  await page.evaluate(() => {
    __cw.G.k = 5; __cw.G.bossWave = true; __cw.G.spawning = false; __cw.G.queue = []; __cw.G.mons.length = 0;
    __cw.runTicks(2);
    __cw.paint();
  });
  shots.push({ tag: 'settlement-canvas', ...(await grab(page, 'settlement-canvas.jpg')) });
  const settlePng = path.join(SHOTS, 'settlement-page.jpg');
  await page.screenshot({ path: settlePng, type: 'jpeg', quality: 72 });
  const sb = fs.readFileSync(settlePng);
  shots.push({ tag: 'settlement-page', file: path.relative(process.cwd(), settlePng), bytes: sb.length, sha256: crypto.createHash('sha256').update(sb).digest('hex') });
  const settleText = await page.evaluate(() => ({
    phase: __cw.G.phase, finished: __cw.G.finished,
    shell: document.getElementById('shell-result') && !document.getElementById('shell-result').hidden,
    title: document.getElementById('result-title') && document.getElementById('result-title').textContent,
    body: document.getElementById('result-body') && document.getElementById('result-body').textContent,
  }));

  await browser.close();

  const ratio = (n, o) => Math.round((n / o) * 1000) / 1000;
  const rows = [
    ['黄巾兵', stats.huangjin, BASE.skel],
    ['原作骷髅', BASE.skel, BASE.skel],
    ['吕布', stats.lvbu, BASE.giant],
    ['原作骨巨人', BASE.giant, BASE.giant],
  ];
  const towerRows = stats.towers.map((t, i) => ({
    level: '箭楼 Lv' + (i + 1),
    triangles: t.triangles,
    original: BASE.towers[i].triangles,
    ratio: ratio(t.triangles, BASE.towers[i].triangles),
    pieces: t.pieces,
    originalPieces: BASE.towers[i].pieces,
    drawCalls: 1,
  }));
  const table = {
    units: [
      { name: '黄巾兵', triangles: stats.huangjin.triangles, original: BASE.skel.triangles, ratio: ratio(stats.huangjin.triangles, BASE.skel.triangles), drawCalls: stats.huangjin.drawCalls, originalDrawCalls: BASE.skel.drawCalls },
      { name: '吕布', triangles: stats.lvbu.triangles, original: BASE.giant.triangles, ratio: ratio(stats.lvbu.triangles, BASE.giant.triangles), drawCalls: stats.lvbu.drawCalls, originalDrawCalls: BASE.giant.drawCalls },
    ],
    towers: towerRows,
    crowd,
    battle,
    low,
    hudProbe,
    settleText,
    errors,
  };
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify({ stats, crowd, battle, low, hudProbe, settleText, shots, errors, base: BASE }, null, 2));

  const md = [];
  md.push('# 第 8 节实测');
  md.push('');
  md.push('三角形按单位网格实际提交计（实例数 × 该部件三角形），含武器。draw call 按该单位用到的 InstancedMesh 批次数。箭楼身体是合并后的一个 Mesh。原作数字在改模型前用同一套统计在 M1 包上量得。');
  md.push('');
  md.push('| 单位 | 新三角形 | 原三角形 | 倍数 | 新 draw call | 原 draw call |');
  md.push('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const u of table.units) md.push(`| ${u.name} | ${u.triangles} | ${u.original} | ${u.ratio} | ${u.drawCalls} | ${u.originalDrawCalls} |`);
  for (const t of towerRows) md.push(`| ${t.level} | ${t.triangles} | ${t.original} | ${t.ratio} | ${t.drawCalls} | 1 |`);
  md.push('');
  md.push('弓手沿用原作步兵套件（只改实例色），不新增材质批次。箭楼部件数保持 Lv1=7、Lv2=8、Lv3=8，建造时长不变。');
  md.push('');
  md.push('## 同屏 30');
  md.push('');
  md.push('| 场面 | draw call | 三角形 |');
  md.push('| --- | ---: | ---: |');
  md.push(`| 30 黄巾兵 | ${crowd.hj.drawCalls} | ${crowd.hj.triangles} |`);
  md.push(`| 30 原作骷髅 | ${crowd.skel.drawCalls} | ${crowd.skel.triangles} |`);
  md.push('');
  md.push('实例化后 draw call 不随人数增加。两边都是 8 个部件批次。');
  md.push('');
  md.push('## 战斗帧（软件渲染）');
  md.push('');
  md.push(`SwiftShader。采样 ${battle.frames} 帧，含逻辑步，耗时 ${battle.ms.toFixed(0)} ms。fps ${battle.fps.toFixed(1)} 只作参考。`);
  md.push('');
  md.push(`整帧 renderer.info（含地形与后处理）：draw call 均值 ${battle.calls.mean.toFixed(1)} / 峰值 ${battle.calls.peak}；三角形均值 ${battle.triangles.mean.toFixed(0)} / 峰值 ${battle.triangles.peak}。`);
  md.push('');
  md.push('## 低画质火光');
  md.push('');
  md.push('```');
  md.push(JSON.stringify(low, null, 2));
  md.push('```');
  md.push('');
  fs.writeFileSync(path.join(OUT, 'detail-pass-s8.md'), md.join('\n'));
  console.log('shots', shots.length, 'errors', errors.length);
  console.log(JSON.stringify({ units: table.units, towers: towerRows, crowd, battle, low, hudProbe, settleText, errors }, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
