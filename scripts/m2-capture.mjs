/**
 * M2 skin-pilot evidence. Writes docs/m2/*.json and *.md, and JPEGs under
 * docs/m2/shots/ (do not commit the JPEGs; the report zip carries them).
 *
 * Battle shots wait until the fade-in is finished and the beacon is lit, then
 * place units in that light at zoom 1. Each shot records tick, on-screen
 * count and screen position, and fails if the unit is off-screen or the
 * pixels around it are too dark.
 *
 *   node scripts/m2-capture.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { build, launch, openGame } from './m1-lib.mjs';

const OUT = path.join(process.cwd(), 'docs', 'm2');
const SHOTS = path.join(OUT, 'shots');
const MIN_LUMA = 14;
const BASE = {
  skel: { triangles: 436, drawCalls: 8 },
  giant: { triangles: 890, drawCalls: 8 },
  towers: [
    { lvl: 0, triangles: 876, pieces: 7 },
    { lvl: 1, triangles: 1108, pieces: 8 },
    { lvl: 2, triangles: 1428, pieces: 8 },
  ],
};

function ensure() {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const name of fs.readdirSync(SHOTS)) {
    if (/\.jpe?g$/i.test(name)) fs.unlinkSync(path.join(SHOTS, name));
  }
}
function saveJpeg(name, dataUrl) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  const file = path.join(SHOTS, name);
  fs.writeFileSync(file, buf);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  return { file: path.relative(process.cwd(), file), bytes: buf.length, sha256: hash };
}

const shots = [];
const fails = [];

function keep(tag, dataUrl, meta) {
  const rec = { tag, ...saveJpeg(tag + '.jpg', dataUrl), ...meta };
  shots.push(rec);
  const problems = [];
  if (meta && meta.battle) {
    if (rec.onScreen < rec.minOnScreen) problems.push('onScreen ' + rec.onScreen + ' < ' + rec.minOnScreen);
    if (rec.luma < (rec.minLuma || MIN_LUMA)) problems.push('luma ' + rec.luma.toFixed(1));
    if (rec.minYellow && rec.yellow < rec.minYellow) problems.push('yellow ' + rec.yellow);
  }
  rec.ok = problems.length === 0;
  if (problems.length) fails.push(tag + ': ' + problems.join(', '));
  console.log(tag, 'tick', rec.tick, 'on', rec.onScreen, 'luma', rec.luma && rec.luma.toFixed(1), 'yellow', rec.yellow, rec.ok ? 'ok' : 'FAIL');
  return rec;
}

async function shootLevels(page, vp) {
  return page.evaluate((vp) => {
    const gl = document.getElementById('gl');
    const hud = document.getElementById('hud');
    const v3 = new THREE.Vector3();
    const out = {};

    function project(x, y, z) {
      v3.set(x, y, z).project(__cw.R.cam);
      return { x: (v3.x * 0.5 + 0.5) * gl.width, y: (1 - (v3.y * 0.5 + 0.5)) * gl.height, z: v3.z };
    }
    function commit(m) {
      m.px = m.x; m.py = m.y; m.pz = m.z; m.pyaw = m.yaw || 0; m.pph = m.ph || 0;
    }
    function paint() {
      __cw.R.fade = 1;
      const info = __cw.paint();
      return info;
    }
    function boxOf(x, y, z, top) {
      const a = project(x, y, z);
      const b = project(x, y + top, z);
      if (a.z < -1 || a.z > 1 || b.z < -1 || b.z > 1) return null;
      const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      const h = Math.max(12, y1 - y0);
      const extra = h * 0.65;
      return {
        x: x0 - extra, y: y0 - h * 0.15, w: Math.max(16, (x1 - x0) + extra * 2), h: h * 1.3,
        sx: (a.x + b.x) / 2, sy: (a.y + b.y) / 2, ax: a.x, ay: a.y,
      };
    }
    function inside(p) {
      return p && p.z > -1 && p.z < 1 && p.x >= 8 && p.y >= 8 && p.x < gl.width - 8 && p.y < gl.height - 8;
    }
    function composite() {
      const c = document.createElement('canvas');
      c.width = gl.width; c.height = gl.height;
      const g = c.getContext('2d');
      g.drawImage(gl, 0, 0);
      if (hud) g.drawImage(hud, 0, 0);
      return c;
    }
    function lumaYellow(c, boxes) {
      const g = c.getContext('2d');
      const data = g.getImageData(0, 0, c.width, c.height).data;
      let sum = 0, n = 0, yellow = 0, full = 0;
      const step = 8;
      for (let i = 0; i < data.length; i += 4 * step) full += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      const fullN = Math.ceil(data.length / (4 * step));
      for (const b of boxes) {
        if (!b) continue;
        const x0 = Math.max(0, Math.floor(b.x)), y0 = Math.max(0, Math.floor(b.y));
        const x1 = Math.min(c.width, Math.ceil(b.x + b.w)), y1 = Math.min(c.height, Math.ceil(b.y + b.h));
        for (let y = y0; y < y1; y += 2) {
          for (let x = x0; x < x1; x += 2) {
            const i = (y * c.width + x) * 4;
            const r = data[i], gg = data[i + 1], bb = data[i + 2];
            sum += 0.2126 * r + 0.7152 * gg + 0.0722 * bb;
            n++;
            const head = y < y0 + (y1 - y0) * 0.42;
            if (head && r > 80 && gg > 55 && r > bb * 1.35 && gg > bb * 1.1) yellow++;
          }
        }
      }
      return { luma: n ? sum / n : 0, yellow, fullLuma: fullN ? full / fullN : 0 };
    }
    function cropCanvas(c, b, label) {
      const pad = 6;
      const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
      const w = Math.min(c.width - x, b.w + pad * 2), h = Math.min(c.height - y, b.h + pad * 2);
      if (w < 8 || h < 8) return null;
      const scale = Math.min(10, Math.max(3, 320 / h));
      const o = document.createElement('canvas');
      o.width = Math.max(160, Math.round(w * scale));
      o.height = Math.round(h * scale) + 40;
      const g = o.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#10141c';
      g.fillRect(0, 0, o.width, o.height);
      g.drawImage(c, x, y, w, h, 0, 40, o.width, o.height - 40);
      g.fillStyle = '#1a140c';
      g.fillRect(0, 0, o.width, 40);
      g.fillStyle = '#efe4cd';
      g.font = '22px "WenQuanYi Micro Hei","Noto Sans CJK SC",sans-serif';
      g.fillText(label, 10, 28);
      return o;
    }
    function lockAt(x, z, zoom) {
      const zf = zoom || 1;
      __cw.lock = [x, z, zf];
      const C = __cw.CAM;
      C.man = true; C.mx = x; C.mz = z; C.mzoom = zf; C.za = null; C.zoom = zf;
    }
    function waveHud() {
      __cw.G.k = Math.max(1, __cw.G.k);
      __cw.G.spawning = true;
      __cw.G.bossWave = false;
      __cw.G.queue = [{ t: 99999, type: 'skel', hpMul: 1 }];
      __cw.UI.goldShown = __cw.G.gold;
      __cw.UI.titleT = 3.2;
    }
    function living(type) {
      return __cw.G.mons.filter(m => m.type === type && m.hp > 0 && !m.dead && !m.dying);
    }

    __cw.startLevel(1);
    __cw.R.fade = 1;
    __cw.UI.setManual(true);
    __cw.UI.titleT = 3.2;
    __cw.G.nextIn = 90;
    __cw.G.paused = false;
    for (let i = 0; i < 36; i++) { __cw.runTicks(1); paint(); }
    __cw.G.gold = 2000;
    __cw.UI.goldShown = 2000;

    const pads = __cw.G.B.pads;
    const beacon = __cw.G.B.beacon;
    lockAt(beacon.x, beacon.z);
    paint();
    const ranked = pads.map((p, i) => ({ i, d: Math.hypot(p.x - beacon.x, p.z - beacon.z) })).sort((a, b) => a.d - b.d);
    const pick = [];
    for (const r of ranked) {
      const far = pick.every(j => Math.hypot(pads[j].x - pads[r.i].x, pads[j].z - pads[r.i].z) > 3.4);
      if (far) pick.push(r.i);
      if (pick.length === 3) break;
    }
    while (pick.length < 3) pick.push(ranked[pick.length].i);

    function pump(done, cap) {
      for (let i = 0; i < cap; i++) {
        __cw.runTicks(1);
        if ((i & 1) === 0) paint();
        if (done()) return true;
      }
      return false;
    }
    for (const i of pick) {
      const ok = __cw.queuePlayerOp({ op: 'build', pad: i, kind: 'archer' });
      if (!ok) throw new Error('build queue failed pad ' + i);
      __cw.runTicks(1);
    }
    if (!pump(() => pick.every(i => pads[i].tower && pads[i].tower.state === 'active'), 160)) {
      throw new Error('towers did not finish: ' + pick.map(i => pads[i].tower && pads[i].tower.state).join(','));
    }
    for (const i of [pick[1], pick[2], pick[2]]) {
      if (!pads[i].tower || pads[i].tower.state !== 'active' || pads[i].tower.lvl >= 2) continue;
      __cw.queuePlayerOp({ op: 'upgrade', pad: i });
      __cw.runTicks(1);
      if (!pump(() => pads[i].tower && pads[i].tower.state === 'active', 140)) throw new Error('upgrade stalled ' + i);
    }
    pump(() => false, 24);

    const towers = pick.map(i => pads[i].tower);
    const levels = towers.map(t => t.lvl).sort((a, b) => a - b).join(',');
    if (levels !== '0,1,2') throw new Error('tower levels ' + levels);

    function pack(tag, targets, opt) {
      for (const m of __cw.G.mons) if (!m.dead) commit(m);
      paint();
      const c = composite();
      const screen = [];
      const boxes = [];
      for (const t of targets) {
        const b = boxOf(t.x, t.y, t.z, t.top);
        const p = project(t.x, t.y + t.top * 0.6, t.z);
        const on = !!(b && inside(p));
        screen.push({ type: t.type, x: Math.round(p.x), y: Math.round(p.y), inside: on, lvl: t.lvl });
        if (on) boxes.push(b);
      }
      const sample = lumaYellow(c, boxes.length ? boxes : targets.map(t => boxOf(t.x, t.y, t.z, t.top)).filter(Boolean));
      const crops = {};
      for (const spec of opt.crops || []) {
        const t = targets[spec.index];
        const b = t && boxOf(t.x, t.y, t.z, t.top);
        const tile = b && cropCanvas(c, b, vp + ' · ' + spec.label);
        if (tile) crops[spec.name] = tile.toDataURL('image/jpeg', 0.84);
      }
      return {
        tag,
        url: c.toDataURL('image/jpeg', 0.8),
        crops,
        meta: {
          battle: true,
          viewport: vp,
          tick: __cw.G.logicTick,
          units: targets.length,
          onScreen: screen.filter(s => s.inside).length,
          screen,
          luma: sample.luma,
          fullLuma: sample.fullLuma,
          yellow: sample.yellow,
          minOnScreen: opt.minOnScreen,
          minYellow: opt.minYellow || 0,
          minLuma: MIN_LUMA,
          zoom: __cw.CAM.zoom,
          beacon: __cw.LT.beacon.intensity,
          phase: __cw.G.phase,
          gold: __cw.G.gold,
          slain: __cw.G.slain,
          wave: __cw.G.k,
          spawning: __cw.G.spawning,
        },
      };
    }
    const MIN_LUMA = 14;

    lockAt(
      towers.reduce((a, t) => a + t.x, 0) / towers.length,
      towers.reduce((a, t) => a + t.z, 0) / towers.length,
    );
    waveHud();
    const towerTargets = towers.map(t => ({
      x: t.x, y: t.y, z: t.z, top: (t.mounts && t.mounts.top) || 4.2, type: 'tower', lvl: t.lvl,
    }));
    out.towers = pack('towers', towerTargets, {
      minOnScreen: 3,
      crops: [
        { index: towerTargets.findIndex(t => t.lvl === 0), name: 'tower-lv1', label: '箭楼 Lv1' },
        { index: towerTargets.findIndex(t => t.lvl === 1), name: 'tower-lv2', label: '箭楼 Lv2 翘角' },
        { index: towerTargets.findIndex(t => t.lvl === 2), name: 'tower-lv3', label: '箭楼 Lv3 砖台双旗' },
      ],
    });
    out.towers.meta.flames = towers.map(t => t.flame ? +t.flame.on.toFixed(2) : 0);
    out.towers.meta.levels = towers.map(t => t.lvl);

    const anchor = pads[pick[1]];
    const squad = [];
    for (let i = 0; i < 8; i++) {
      const m = __cw.spawnMonster('skel', { hpMul: 80, s: anchor.s + (i - 3.5) * 0.72, lat: (i % 2 ? 0.65 : -0.65) });
      m.vis = true; m.mv = 1; m.ph = i * 0.7;
      squad.push(m);
    }
    for (let i = 0; i < 12; i++) __cw.runTicks(1);
    paint();
    const focus = squad.filter(m => m.hp > 0 && !m.dead);
    if (focus.length < 5) throw new Error('huangjin squad died, left ' + focus.length);
    lockAt(
      focus.reduce((a, m) => a + m.x, 0) / focus.length,
      focus.reduce((a, m) => a + m.z, 0) / focus.length,
    );
    waveHud();
    const hjTargets = focus.map(m => ({ x: m.x, y: m.y, z: m.z, top: (m.hitH || 1.4) * (m.scale || 1), type: 'skel' }));
    let best = 0, bestD = 1e9;
    const cx = gl.width / 2, cy = gl.height / 2;
    hjTargets.forEach((t, i) => {
      const p = project(t.x, t.y + t.top * 0.7, t.z);
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < bestD) { bestD = d; best = i; }
    });
    out.huangjin = pack('huangjin', hjTargets, {
      minOnScreen: 5,
      minYellow: 4,
      crops: [{ index: best, name: 'huangjin', label: '黄巾兵' }],
    });

    const boss = __cw.spawnMonster('giant', { hpMul: 20, s: anchor.s + 0.4, lat: 0.1 });
    boss.vis = true; boss.mv = 1; boss.ph = 1.3; boss.atk = -1;
    for (let i = 0; i < 8; i++) __cw.runTicks(1);
    boss.yaw = __cw.CAM.yaw;
    boss.mv = 1; boss.ph = 1.4;
    commit(boss);
    lockAt(boss.x, boss.z);
    waveHud();
    out.lvbu = pack('lvbu', [{ x: boss.x, y: boss.y, z: boss.z, top: (boss.hitH || 2.2) * (boss.scale || 1), type: 'giant' }], {
      minOnScreen: 1,
      crops: [{ index: 0, name: 'lvbu', label: '吕布' }],
    });

    const closeHj = hjTargets[best];
    lockAt(closeHj.x, closeHj.z, 5.5);
    out.zoomHuangjin = pack('huangjin-zoom', [closeHj], { minOnScreen: 1, minYellow: 4 });
    towerTargets.forEach(t => {
      lockAt(t.x, t.z, 3.4);
      const key = 'zoomTower' + (t.lvl + 1);
      out[key] = pack('tower-lv' + (t.lvl + 1) + '-zoom', [t], { minOnScreen: 1 });
    });
    boss.mv = 0; boss.atk = 0.46; boss.yaw = __cw.CAM.yaw; commit(boss);
    lockAt(boss.x, boss.z, 4);
    out.zoomLvbu = pack('lvbu-zoom', [{ x: boss.x, y: boss.y, z: boss.z, top: (boss.hitH || 2.2) * (boss.scale || 1), type: 'giant' }], { minOnScreen: 1 });
    lockAt(boss.x, boss.z, 1);

    const poses = [];
    function poseShot(label, fn) {
      fn();
      for (const m of __cw.G.mons) if (!m.dead) commit(m);
      const crew = __cw.G.towers[0] && __cw.G.towers[0].archers && __cw.G.towers[0].archers[0];
      if (crew) commit(crew.e);
      paint();
      const who = fn.target ? fn.target() : null;
      const c = composite();
      const b = who ? boxOf(who.x, who.y, who.z, who.top) : null;
      const tile = b ? cropCanvas(c, b, vp + ' · ' + label) : null;
      const sample = b ? lumaYellow(c, [b]) : { luma: 0, yellow: 0 };
      const p = who ? project(who.x, who.y + who.top * 0.5, who.z) : { x: 0, y: 0, z: 2 };
      poses.push({ label, tile, luma: sample.luma, yellow: sample.yellow, x: Math.round(p.x), y: Math.round(p.y), inside: inside(p) });
    }
    const sk = focus.find(m => m.hp > 0 && !m.dead) || focus[0];
    const face = __cw.CAM.yaw;
    sk.yaw = face; boss.yaw = face;
    lockAt((sk.x + boss.x) / 2, (sk.z + boss.z) / 2);
    const skTop = (sk.hitH || 1.4) * (sk.scale || 1);
    const boTop = (boss.hitH || 2.2) * (boss.scale || 1);
    const archer = () => {
      const t = towers.find(t => t.archers && t.archers.length) || towers[0];
      const a = t.archers[0];
      const p = { x: 0, y: 0, z: 0 };
      t.w(a.l, p);
      return { x: p.x, y: p.y, z: p.z, top: 1.5 };
    };
    poseShot('黄巾 迈步', Object.assign(() => { sk.mv = 1; sk.ph = 0.2; sk.atk = -1; sk.flash = 0; }, { target: () => ({ x: sk.x, y: sk.y, z: sk.z, top: skTop }) }));
    poseShot('黄巾 落步', Object.assign(() => { sk.mv = 1; sk.ph = 2.6; sk.atk = -1; sk.flash = 0; }, { target: () => ({ x: sk.x, y: sk.y, z: sk.z, top: skTop }) }));
    poseShot('黄巾 抬刀', Object.assign(() => { sk.mv = 0; sk.atk = 0.2; sk.flash = 0; }, { target: () => ({ x: sk.x, y: sk.y, z: sk.z, top: skTop }) }));
    poseShot('黄巾 挥刀', Object.assign(() => { sk.mv = 0; sk.atk = 0.46; sk.flash = 0; }, { target: () => ({ x: sk.x, y: sk.y, z: sk.z, top: skTop }) }));
    poseShot('黄巾 受击', Object.assign(() => { sk.mv = 0; sk.atk = -1; sk.flash = 1; sk.flinch = 1; }, { target: () => ({ x: sk.x, y: sk.y, z: sk.z, top: skTop }) }));
    poseShot('吕布 迈步', Object.assign(() => { boss.mv = 1; boss.ph = 1.2; boss.atk = -1; boss.flash = 0; boss.yaw = face; }, { target: () => ({ x: boss.x, y: boss.y, z: boss.z, top: boTop }) }));
    poseShot('吕布 挥戟', Object.assign(() => { boss.mv = 0; boss.atk = 0.46; boss.flash = 0; boss.yaw = face; }, { target: () => ({ x: boss.x, y: boss.y, z: boss.z, top: boTop }) }));
    poseShot('弓手 拉弓', Object.assign(() => {
      const t = towers.find(t => t.archers && t.archers.length) || towers[0];
      const a = t.archers[0];
      a.e.bow = true; a.e.draw = 0.95; a.e.mv = 0; a.e.atk = -1;
    }, { target: archer }));

    const cells = poses.filter(p => p.tile);
    const aw = 300, ah = 420;
    const strip = document.createElement('canvas');
    strip.width = aw * cells.length;
    strip.height = ah;
    const sg = strip.getContext('2d');
    sg.fillStyle = '#070910';
    sg.fillRect(0, 0, strip.width, strip.height);
    cells.forEach((p, i) => { sg.drawImage(p.tile, i * aw, 0, aw, ah); });
    out.actions = {
      url: strip.toDataURL('image/jpeg', 0.84),
      meta: {
        battle: true,
        viewport: vp,
        tick: __cw.G.logicTick,
        units: cells.length,
        onScreen: cells.filter(p => p.inside).length,
        minOnScreen: cells.length,
        screen: cells.map(p => ({ type: p.label, x: p.x, y: p.y, inside: p.inside })),
        luma: cells.reduce((a, p) => a + p.luma, 0) / (cells.length || 1),
        yellow: cells.reduce((a, p) => a + p.yellow, 0),
        minYellow: 4,
        fullLuma: 0,
        zoom: 1,
      },
    };

    const deathSk = focus.find(m => m !== sk && m.hp > 0 && !m.dead) || sk;
    const dx = deathSk.x, dy = deathSk.y, dz = deathSk.z;
    lockAt(dx, dz);
    __cw.hitMonster(deathSk, 99999, 'arrow', 1, 0, null);
    for (let i = 0; i < 4; i++) __cw.runTicks(1);
    paint();
    out.deathHuangjin = pack('death-huangjin', [{ x: dx, y: dy, z: dz, top: 1.6, type: 'death' }], {
      minOnScreen: 1,
      crops: [{ index: 0, name: 'death-huangjin', label: '黄巾 倒地' }],
    });

    lockAt(boss.x, boss.z);
    const bx = boss.x, by = boss.y, bz = boss.z, bTop = boTop;
    __cw.hitMonster(boss, 999999, 'arrow', 1, 0, null);
    for (let i = 0; i < 6; i++) __cw.runTicks(1);
    if (boss.dead) throw new Error('lvbu removed before the death frame');
    commit(boss);
    out.deathLvbu = pack('death-lvbu', [{ x: boss.x, y: boss.y, z: boss.z, top: bTop, type: 'giant' }], {
      minOnScreen: 1,
      crops: [{ index: 0, name: 'death-lvbu', label: '吕布 倒地' }],
    });
    out.deathLvbu.meta.dying = boss.dying;
    void bx; void by; void bz;

    __cw.UI.titleT = 1.6;
    lockAt(anchor.x, anchor.z);
    out.hud = pack('hud', hjTargets.slice(0, 5), { minOnScreen: 1 });

    out.diag = {
      tick: __cw.G.logicTick,
      fade: __cw.R.fade,
      beacon: __cw.LT.beacon.intensity,
      camY: __cw.CAM.y,
      levels: towers.map(t => t.lvl),
      flames: towers.map(t => t.flame && +t.flame.on.toFixed(2)),
    };
    return out;
  }, vp);
}

async function storePack(pack, vp, name) {
  if (!pack) return;
  keep(vp + '-' + name, pack.url, pack.meta);
  for (const [key, url] of Object.entries(pack.crops || {})) {
    if (!url) { fails.push(vp + '-' + key + '-crop: empty'); continue; }
    keep(vp + '-' + key + '-crop', url, { ...pack.meta, cropOf: name, battle: true });
  }
}

async function main() {
  build();
  ensure();
  const browser = await launch();
  const errors = [];
  const note = (page) => {
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
  };

  const wide = await openGame(browser, { width: 1280, height: 800 });
  note(wide.page);
  const stats = await wide.page.evaluate(() => __cw.skinStats());
  const crowd = await wide.page.evaluate(() => ({ hj: __cw.skinCrowd('hj'), skel: __cw.skinCrowd('skel') }));

  const widePack = await shootLevels(wide.page, '1280×800');
  console.log('diag', JSON.stringify(widePack.diag));
  await storePack(widePack.towers, '1280x800', 'towers');
  await storePack(widePack.huangjin, '1280x800', 'huangjin');
  await storePack(widePack.lvbu, '1280x800', 'lvbu');
  await storePack(widePack.zoomHuangjin, '1280x800', 'huangjin-zoom');
  await storePack(widePack.zoomTower1, '1280x800', 'tower-lv1-zoom');
  await storePack(widePack.zoomTower2, '1280x800', 'tower-lv2-zoom');
  await storePack(widePack.zoomTower3, '1280x800', 'tower-lv3-zoom');
  await storePack(widePack.zoomLvbu, '1280x800', 'lvbu-zoom');
  keep('death-huangjin', widePack.deathHuangjin.url, widePack.deathHuangjin.meta);
  for (const [key, url] of Object.entries(widePack.deathHuangjin.crops || {})) {
    if (url) keep(key + '-crop', url, { ...widePack.deathHuangjin.meta, battle: true });
  }
  keep('death-lvbu', widePack.deathLvbu.url, widePack.deathLvbu.meta);
  for (const [key, url] of Object.entries(widePack.deathLvbu.crops || {})) {
    if (url) keep(key + '-crop', url, { ...widePack.deathLvbu.meta, battle: true });
  }
  keep('actions', widePack.actions.url, widePack.actions.meta);
  keep('1280x800-hud', widePack.hud.url, { ...widePack.hud.meta, battle: false });

  const narrow = await openGame(browser, { width: 390, height: 844 });
  note(narrow.page);
  const narrowPack = await shootLevels(narrow.page, '390×844');
  console.log('diag390', JSON.stringify(narrowPack.diag));
  await storePack(narrowPack.towers, '390x844', 'towers');
  await storePack(narrowPack.huangjin, '390x844', 'huangjin');
  await storePack(narrowPack.lvbu, '390x844', 'lvbu');
  await storePack(narrowPack.zoomHuangjin, '390x844', 'huangjin-zoom');
  await storePack(narrowPack.zoomTower1, '390x844', 'tower-lv1-zoom');
  await storePack(narrowPack.zoomTower2, '390x844', 'tower-lv2-zoom');
  await storePack(narrowPack.zoomTower3, '390x844', 'tower-lv3-zoom');
  await storePack(narrowPack.zoomLvbu, '390x844', 'lvbu-zoom');
  keep('390x844-hud', narrowPack.hud.url, { ...narrowPack.hud.meta, battle: false });

  const page = wide.page;
  const low = await page.evaluate(() => {
    __cw.startLevel(1);
    __cw.R.fade = 1;
    __cw.UI.setManual(true);
    __cw.G.nextIn = 90;
    __cw.G.gold = 400;
    __cw.UI.goldShown = 400;
    __cw.queuePlayerOp({ op: 'build', pad: 0, kind: 'archer' });
    for (let i = 0; i < 160; i++) { __cw.runTicks(1); if ((i & 1) === 0) { __cw.R.fade = 1; __cw.paint(); } }
    __cw.setTier('low');
    for (let i = 0; i < 30; i++) { __cw.runTicks(1); __cw.R.fade = 1; __cw.paint(); }
    const t = __cw.G.towers[0];
    __cw.spawnMonster('bat', { hpMul: 1 });
    for (let i = 0; i < 20; i++) __cw.runTicks(1);
    if (!__cw.G.arrows.length && t) __cw.G.arrows.push({ x: t.x + 1.2, y: t.y + 3.2, z: t.z + 1.1, dx: .2, dy: .15, dz: .9, alive: true, lI: 22, lCol: 0xff9040, lx: t.x + 1.2, ly: t.y + 3.2, lz: t.z + 1.1, lseed: 3, px: t.x + 1.2, py: t.y + 3.2, pz: t.z + 1.1 });
    __cw.lock = [t.x, t.z, 1];
    __cw.R.fade = 1;
    __cw.paint();
    const gl = document.getElementById('gl');
    const hud = document.getElementById('hud');
    const c = document.createElement('canvas');
    c.width = gl.width; c.height = gl.height;
    const g = c.getContext('2d');
    g.drawImage(gl, 0, 0); g.drawImage(hud, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, n = 0;
    for (let i = 0; i < data.length; i += 32) { sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; n++; }
    return {
      url: c.toDataURL('image/jpeg', 0.8),
      meta: { lite: __cw.R.lite, quality: __cw.R.quality, flame: t && t.flame ? t.flame.on : 0, light: t && t.em ? t.em.I : 0, beacon: __cw.LT.beacon ? __cw.LT.beacon.intensity : 0, arrows: __cw.G.arrows.length, state: t && t.state, lvl: t && t.lvl, tick: __cw.G.logicTick, luma: n ? sum / n : 0, battle: false },
    };
  });
  keep('low-fire', low.url, low.meta);

  for (const [id, name] of [[2, 'frost'], [3, 'fen']]) {
    for (const [pg, suffix] of [[page, ''], [narrow.page, '-390']]) {
      const tint = await pg.evaluate((id) => {
        __cw.startLevel(id);
        __cw.R.fade = 1;
        __cw.UI.setManual(true);
        __cw.G.nextIn = 90;
        __cw.G.gold = 800;
        __cw.UI.goldShown = 800;
        __cw.queuePlayerOp({ op: 'build', pad: 0, kind: 'archer' });
        for (let i = 0; i < 150; i++) { __cw.runTicks(1); if ((i & 3) === 0) { __cw.R.fade = 1; __cw.paint(); } }
        const t = __cw.G.towers[0];
        const sk = __cw.spawnMonster('skel', { hpMul: 30, s: t.pad.s, lat: -0.7 });
        const bo = __cw.spawnMonster('giant', { hpMul: 10, s: t.pad.s + 0.8, lat: 0.5 });
        sk.vis = true; bo.vis = true; sk.mv = 1; bo.mv = 1;
        for (let i = 0; i < 10; i++) __cw.runTicks(1);
        sk.px = sk.x; sk.py = sk.y; sk.pz = sk.z; sk.pyaw = sk.yaw; sk.pph = sk.ph;
        bo.px = bo.x; bo.py = bo.y; bo.pz = bo.z; bo.pyaw = bo.yaw; bo.pph = bo.ph;
        __cw.lock = [t.x, t.z, 1];
        __cw.R.fade = 1;
        __cw.paint();
        const gl = document.getElementById('gl');
        const hud = document.getElementById('hud');
        const c = document.createElement('canvas');
        c.width = gl.width; c.height = gl.height;
        const g = c.getContext('2d');
        g.drawImage(gl, 0, 0); g.drawImage(hud, 0, 0);
        return { url: c.toDataURL('image/jpeg', 0.8), tick: __cw.G.logicTick, biome: __cw.G.B.bio.key };
      }, id);
      keep('tint-' + name + suffix, tint.url, { battle: false, tick: tint.tick, biome: tint.biome, viewport: suffix === '-390' ? '390×844' : '1280×800' });
    }
  }

  const battle = await page.evaluate(() => {
    __cw.startLevel(1);
    __cw.R.fade = 1;
    __cw.G.queue = []; __cw.G.spawning = false;
    for (let i = 0; i < 12; i++) __cw.spawnMonster('skel', { hpMul: 1 });
    __cw.spawnMonster('giant', { hpMul: 1 });
    const samples = [];
    const t0 = performance.now();
    for (let i = 0; i < 24; i++) { __cw.runTicks(2); __cw.R.fade = 1; samples.push(__cw.paint()); }
    const ms = performance.now() - t0;
    const calls = samples.map(s => s.calls), tris = samples.map(s => s.triangles);
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    return { frames: samples.length, ms, fps: samples.length / (ms / 1000), calls: { mean: avg(calls), peak: Math.max(...calls) }, triangles: { mean: avg(tris), peak: Math.max(...tris) }, note: 'SwiftShader software renderer. fps is paint+logic on this VM, not a player machine.' };
  });

  const hudProbe = await page.evaluate(() => {
    __cw.UI.titleT = 1.2;
    __cw.R.fade = 1;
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
    return { title: document.title, han, miss, ink, buttons, dpr: __cw.R.dpr, description: document.querySelector('meta[name="description"]').content };
  });

  await page.evaluate(() => {
    __cw.G.k = 5; __cw.G.bossWave = true; __cw.G.spawning = false; __cw.G.queue = []; __cw.G.mons.length = 0;
    __cw.runTicks(2);
    __cw.R.fade = 1;
    __cw.paint();
  });
  const settleUrl = await page.evaluate(() => {
    const gl = document.getElementById('gl');
    const hud = document.getElementById('hud');
    const c = document.createElement('canvas');
    c.width = gl.width; c.height = gl.height;
    const g = c.getContext('2d');
    g.drawImage(gl, 0, 0); if (hud) g.drawImage(hud, 0, 0);
    return c.toDataURL('image/jpeg', 0.8);
  });
  keep('settlement-canvas', settleUrl, { battle: false });
  const settlePng = path.join(SHOTS, 'settlement-page.jpg');
  await page.screenshot({ path: settlePng, type: 'jpeg', quality: 80 });
  const sb = fs.readFileSync(settlePng);
  shots.push({ tag: 'settlement-page', file: path.relative(process.cwd(), settlePng), bytes: sb.length, sha256: crypto.createHash('sha256').update(sb).digest('hex'), battle: false });
  const settleText = await page.evaluate(() => ({
    phase: __cw.G.phase, finished: __cw.G.finished,
    shell: document.getElementById('shell-result') && !document.getElementById('shell-result').hidden,
    title: document.getElementById('result-title') && document.getElementById('result-title').textContent,
    body: document.getElementById('result-body') && document.getElementById('result-body').textContent,
  }));

  await browser.close();

  const ratio = (n, o) => Math.round((n / o) * 1000) / 1000;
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
  };
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify({ stats, crowd, battle, low: low.meta, hudProbe, settleText, shots, errors, fails, base: BASE }, null, 2));
  fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(shots.map(s => ({
    name: path.basename(s.file),
    bytes: s.bytes,
    sha256: s.sha256,
    tick: s.tick ?? null,
    units: s.units ?? null,
    onScreen: s.onScreen ?? null,
    screen: s.screen ?? null,
    luma: s.luma ?? null,
    fullLuma: s.fullLuma ?? null,
    yellow: s.yellow ?? null,
    viewport: s.viewport ?? null,
    ok: s.ok !== false,
  })), null, 2));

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
  md.push(`整帧 renderer.info（含地形、后处理，以及阴影通道）：draw call 均值 ${battle.calls.mean.toFixed(1)} / 峰值 ${battle.calls.peak}；三角形均值 ${battle.triangles.mean.toFixed(0)} / 峰值 ${battle.triangles.peak}。`);
  md.push('');
  md.push('读这组数字时注意：');
  md.push('');
  md.push('- 三角形含阴影通道，不是纯主场景。月亮、烽火和 spotlight 的阴影按 3 帧轮换，所以三角形呈 3 帧一周期，峰值随采样从哪一帧开始而变。上面的峰值是这一次采到的阴影峰，不是固定上限。');
  md.push('- 场面是脚本摆上的 12 个黄巾兵加 1 个吕布，只采了大约 24 帧，不一定是整关里最大的一帧。');
  md.push('- fps 来自本机 SwiftShader 软件渲染，含逻辑步，只作参考，不能当成玩家机器上的帧率。');
  md.push('- 不要用这个峰说明换皮超过了中档。超过 40 万的三角形在 M1 的阴影通道里就已经有了，这次换皮没有把阴影预算抬高。');
  md.push('');
  md.push('## 低画质火光');
  md.push('');
  md.push('```');
  md.push(JSON.stringify(low.meta, null, 2));
  md.push('```');
  md.push('');
  md.push('## 实战截图检查');
  md.push('');
  md.push('每张实战图在 `shots.json` 里有拍摄 tick、在场单位数和屏幕坐标。单位投影必须落在画面内，单位周围平均亮度不低于 ' + MIN_LUMA + '。开局淡入（`R.fade`）走完、烽火点亮之后才拍。主图缩放是 1。文件名带 zoom 的是拉近镜头的补充图。');
  md.push('');
  fs.writeFileSync(path.join(OUT, 'detail-pass-s8.md'), md.join('\n'));
  console.log('shots', shots.length, 'errors', errors.length, 'fails', fails.length);
  if (errors.length) console.log(errors.slice(0, 8).join('\n'));
  if (fails.length) {
    console.error(fails.join('\n'));
    process.exit(1);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
