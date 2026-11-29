
const CAM = { yaw: PI / 4, elev: 38 * PI / 180, dist: 90, x: 0, y: 0, z: 0, zoom: 1, fx: 0, fz: 0, sx: 0, sz: 0, man: false, mx: 0, mz: 0, mzoom: 1, base: 27, aspect: 1.6, za: null };
const _cr = new THREE.Vector3(), _cu = new THREE.Vector3(), _cd = new THREE.Vector3(), _ct = new THREE.Vector3();
function applyCamera() {
  const cam = R.cam, e = CAM.elev, sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
  _cd.set(Math.cos(e) * sy, Math.sin(e), Math.cos(e) * cy); _cr.set(cy, 0, -sy); _cu.set(-Math.sin(e) * sy, Math.cos(e), -Math.sin(e) * cy);
  const aspect = R.dw / R.dh, base = Math.max(R.viewH, lerp(R.fitTall, R.fitW, smooth(.62, 1.15, aspect)) / aspect), vh = base / CAM.zoom;
  CAM.base = base; CAM.aspect = aspect;
  R.px = vh / R.ih; R.viewW = vh * aspect; R.dofScale = base / R.viewH / CAM.zoom;
  _ct.set(CAM.x, CAM.y, CAM.z).addScaledVector(_cr, FX.shakeX).addScaledVector(_cu, FX.shakeY - R.shiftY + (R.hudTop || 0) / R.dh * vh * .5);
  const u = _ct.dot(_cr), v = _ct.dot(_cu), us = Math.round(u / R.px) * R.px, vs = Math.round(v / R.px) * R.px;
  R.sub.set((u - us) / R.px, (v - vs) / R.px);
  R.ditherOfs.set(((Math.round(us / R.px) % 8) + 8) % 8, ((Math.round(vs / R.px) % 8) + 8) % 8);
  _ct.addScaledVector(_cr, us - u).addScaledVector(_cu, vs - v);
  cam.left = -vh * aspect / 2; cam.right = vh * aspect / 2; cam.top = vh / 2; cam.bottom = -vh / 2; cam.near = 1; cam.far = 210;
  cam.position.copy(_ct).addScaledVector(_cd, CAM.dist); cam.up.set(0, 1, 0); cam.lookAt(_ct);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  R.focusZ = CAM.dist;
  R.dofD = (BH - _ct.x) * _cd.x - _ct.y * _cd.y + (BH - _ct.z) * _cd.z;
}
function updateCamera(dt) {
  const B = G.B; let wx = 0, wz = 0, ws = 7, boss = false;
  if (G.phase === 'play' || G.phase === 'defeat') {
    for (const m of G.mons) {
      if (m.dead || (!m.vis && !m.fly)) continue;
      let w = 1 + 2.5 * m.prog; if (m.foe) w *= 2.4; if (m.flash > 0) w *= 1.5; if (m.def.boss) { w *= 16; boss = true; }
      wx += m.x * w; wz += m.z * w; ws += w;
    }
    for (const t of G.towers) if (t.recent > 5) { const w = Math.min(4, t.recent / 20); wx += t.x * w; wz += t.z * w; ws += w; }
  }
  let tx = wx / ws, tz = wz / ws; const l = Math.hypot(tx, tz), lim = lerp(10.5, 6.5, smooth(.62, 1.15, CAM.aspect)); if (l > lim) { tx *= lim / l; tz *= lim / l; }
  const away = G.phase === 'clear' || G.phase === 'crumble' || G.phase === 'rise';
  if (away) { tx = 0; tz = 0; }
  CAM.fx = damp(CAM.fx, tx, .9, dt); CAM.fz = damp(CAM.fz, tz, .9, dt);
  CAM.sx = damp(CAM.sx, CAM.fx, .8, dt); CAM.sz = damp(CAM.sz, CAM.fz, .8, dt);
  if (away) { CAM.man = false; CAM.za = null; }
  if (CAM.za) { const a = CAM.za, z0 = CAM.man ? CAM.mzoom : CAM.zoom, r = a.to / z0; camZoomAt(Math.pow(r, 1 - Math.exp(-dt * (a.rate || 9))), a.px, a.py); if (Math.abs(Math.log(a.to / CAM.mzoom)) < .012 || Math.abs(CAM.mzoom - z0) < 1e-5) CAM.za = null; }
  if (CAM.man) { CAM.x = CAM.sx = CAM.mx; CAM.z = CAM.sz = CAM.mz; CAM.zoom = CAM.mzoom; }
  else {
    CAM.x = CAM.sx; CAM.z = CAM.sz;
    const zt = away ? .62 : (G.phase === 'defeat' ? .92 : (boss ? 1.14 : 1));
    CAM.zoom = damp(CAM.zoom, zt, zt < CAM.zoom ? 1.1 : .7, dt);
  }
  CAM.y = damp(CAM.y, away ? -2.2 : .4, 1, dt);
  const lk = window.__cw && window.__cw.lock; if (lk) { CAM.x = lk[0]; CAM.z = lk[1]; CAM.zoom = lk[2] || 1; }
}

function camGrab() { if (!CAM.man) { CAM.man = true; CAM.mx = CAM.x; CAM.mz = CAM.z; CAM.mzoom = CAM.zoom; } }
function camZoomMin() { return Math.min(1, CAM.base * CAM.aspect / 56, CAM.base / 46); }
function camPan(dx, dy) {
  if (G.phase === 'crumble' || G.phase === 'rise' || G.phase === 'clear') return;
  camGrab(); const upp = CAM.base * CAM.aspect / CAM.mzoom / R.dw, se = Math.sin(CAM.elev), sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw), du = dx * upp, dv = -dy * upp;
  CAM.mx = clamp(CAM.mx - cy * du + sy * dv / se, -17, 17); CAM.mz = clamp(CAM.mz + sy * du + cy * dv / se, -17, 17);
}
function camZoomAt(f, px, py) {
  if (G.phase === 'crumble' || G.phase === 'rise' || G.phase === 'clear') return;
  camGrab(); const z0 = CAM.mzoom, z1 = clamp(z0 * f, camZoomMin(), 3), k = 1 - z0 / z1, upp = CAM.base * CAM.aspect / z0 / R.dw;
  const a = (px - R.dw / 2) * upp * k, b = -(py - R.dh / 2) * upp * k / Math.sin(CAM.elev), sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw);
  CAM.mx = clamp(CAM.mx + cy * a - sy * b, -17, 17); CAM.mz = clamp(CAM.mz - sy * a - cy * b, -17, 17); CAM.mzoom = z1;
}
function camReset() { CAM.man = false; CAM.za = null; }
function camZoomTo(z, px, py, rate) { CAM.za = { to: clamp(z, camZoomMin(), 3), px: px === undefined ? R.dw / 2 : px, py: py === undefined ? R.dh / 2 : py, rate }; }
function camZoomNow() { return CAM.za ? CAM.za.to : CAM.man ? CAM.mzoom : CAM.zoom; }
function camZoomBy(f) { camZoomTo(camZoomNow() * f); }

function sfx(name, x, z, gain = 1, p = 0) {
  if (!AU.ready) return;
  const dx = x - CAM.x, dz = z - CAM.z, u = dx * Math.cos(CAM.yaw) - dz * Math.sin(CAM.yaw);
  AU.play(name, clamp(u / ((R.viewW || 40) * .5), -1, 1) * .75, gain * clamp(1.12 - Math.hypot(dx, dz) / 46, .4, 1) * (.72 + .28 * CAM.zoom), p);
}

const LOGIC_DT = 1 / 30;
const _mm = new THREE.Matrix4(), _mq = new THREE.Quaternion(), _mv = new THREE.Vector3(), _ms = new THREE.Vector3(1, 1, 1), _torch = [];
let _logicAcc = 0;
function battleLive() { return G.phase === 'play' || G.phase === 'defeat' || G.phase === 'clear' || G.phase === 'result'; }
function snapActor(e) {
  if (!e || e.x === undefined) return;
  e.px = e.x; e.py = e.y; e.pz = e.z; e.pyaw = e.yaw || 0; e.pph = e.ph || 0;
}
function snapshotActors() {
  for (const m of G.mons) snapActor(m);
  for (const f of G.men) snapActor(f);
  for (const a of G.arrows) snapActor(a);
  for (const s of G.shells) snapActor(s);
  for (const t of G.towers) if (t.gunYaw !== undefined) t.pyaw = t.gunYaw;
}
function simTick(dt) {
  G.slowmo = Math.max(0, G.slowmo - dt);
  G.t += dt; SH.uTime.value = G.t;
  if (!G.B || G.phase !== 'play') { updatePhase(dt); return; }
  snapshotActors();
  updateWaves(dt); aiThink(dt);
  for (const t of G.towers) if (t.alive) t.update(dt);
  updateUnits(dt);
  for (let i = G.mons.length - 1; i >= 0; i--) if (G.mons[i].dead) swapRemove(G.mons, i);
  updateProjectiles(dt);
  updatePhase(dt);
}
function step(dt) { simTick(dt); }
function applyReplayOp(op) {
  const pads = G.B && G.B.pads;
  let ok = false;
  if (!pads) ok = false;
  else if (op.op === 'build') ok = !!buildTower(pads[op.pad], op.kind, true);
  else if (op.op === 'upgrade') ok = !!(pads[op.pad] && pads[op.pad].tower && upgradeTower(pads[op.pad].tower, true));
  else if (op.op === 'sell') ok = !!(pads[op.pad] && pads[op.pad].tower && sellTower(pads[op.pad].tower));
  else if (op.op === 'call') ok = !!callWaveEarly();
  else if (op.op === 'auto') { UI.setManual(!op.on); ok = (UI.manual === !op.on); }
  G.opLog.push({ tick: G.logicTick, op: op.op, pad: op.pad, kind: op.kind, on: op.on, ok });
  if (!ok && !G.replayOps && (op.op === 'build' || op.op === 'upgrade')) {
    const pad = pads && pads[op.pad];
    const why = op.op === 'build' && pad && pad.tower ? '这个塔位已经有塔' : '金不够';
    UI.banner(why, 1.6, false);
  }
}
function takeOps(list) {
  if (!list) return;
  while (list.length && list[0].tick <= G.logicTick) { const op = list.shift(); if (op.tick === G.logicTick) applyReplayOp(op); }
}
function queuePlayerOp(op) {
  if (G.replayOps || G.finished) return false;
  if (!G.pendingOps) G.pendingOps = [];
  if (!G.record) G.record = [];
  const rec = { tick: G.logicTick + 1, op: op.op, pad: op.pad, kind: op.kind, on: op.on };
  if (G.pendingOps.some(p => p.tick === rec.tick && p.op === rec.op && p.pad === rec.pad && p.kind === rec.kind)) return false;
  G.pendingOps.push(rec);
  G.record.push({ tick: rec.tick, op: rec.op, pad: rec.pad, kind: rec.kind, on: rec.on });
  return true;
}
function exportReplay() {
  const ops = (G.record || []).map(o => ({ tick: o.tick, op: o.op, pad: o.pad, kind: o.kind, on: o.on }));
  return JSON.stringify({ v: 1, level: G.campaign ? G.campaign.id : 1, ops });
}
function runLogicTick() {
  G.logicTick++;
  takeOps(G.replayOps);
  takeOps(G.pendingOps);
  simTick(LOGIC_DT);
}
function runTicks(n) {
  G.scripted = true;
  try { for (let i = 0; i < n; i++) { if (G.finished) break; runLogicTick(); } }
  finally { G.scripted = false; }
}
function simulate(frameDt, speed, untilTick) {
  G.scripted = true;
  try {
    _logicAcc = 0;
    let guard = 0;
    while (G.logicTick < untilTick && !G.finished && guard < 400000) {
      _logicAcc += frameDt;
      let steps = 0;
      while (_logicAcc >= LOGIC_DT && steps < 8 && G.logicTick < untilTick && !G.finished) {
        for (let i = 0; i < speed && G.logicTick < untilTick && !G.finished; i++) runLogicTick();
        _logicAcc -= LOGIC_DT;
        steps++;
      }
      if (steps >= 8) _logicAcc = 0;
      guard++;
    }
  } finally { G.scripted = false; }
  return G.logicTick;
}
function present(frameDt) {
  const B = G.B; if (!B) return;
  const vis = G.slowmo > 0 ? frameDt * lerp(1, .32, sat(G.slowmo / .35)) : frameDt;
  beginParts(); G.hbars.length = 0;
  const live = battleLive();
  if (live) {
    for (const m of G.mons) drawMonster(m, G.t);
    for (const f of G.men) if (!f.dead) drawFootman(f);
    if (G.phase === 'play') {
      const k0 = (G.gold >= 70 ? 1 : .5) * (UI.manual ? 1.25 : 1);
      for (let i = 0; i < B.pads.length; i++) {
        const p = B.pads[i]; if (p.tower) continue;
        _mm.compose(_mv.set(p.x, p.y, p.z), _mq.setFromAxisAngle(_upv, p.face + Math.sin(G.t * 1.3 + i * 2.1) * .3), _ms); KIT.marker.put(_mm, 0, null);
        const w = .5 + .5 * Math.sin(G.t * 2.1 + i * 1.7), sz = 3.7 + .25 * w, a = (.55 + .45 * w) * k0;
        FX.add.push(p.x, p.y + .07, p.z, sz, sz, 0, 0, 2.6, 1.6, .55, a, 4, 0, .52, 1);
      }
    }
  }
  const spray = B.bio.spray;
  if (live && B.fallAt && spray === 'lava') {
    const f = B.fallAt, ax = Math.abs(f.oz), az = Math.abs(f.ox);
    if (rnd() < vis * 9) { const tau = rr(.1, 1.1), o = f.ext + f.v0 * tau, sd = rr(-.8, .8) * f.w; fxPart(f.x + f.ox * o + ax * sd, f.y - 4.5 * tau * tau, f.z + f.oz * o + az * sd, f.ox * rr(.2, 1.2) + rr(-.4, .4), rr(.2, 1.6), f.oz * rr(.2, 1.2) + rr(-.4, .4), rr(.6, 1.3), rr(.045, .075), rr(1.8, 3), rr(.6, 1.1), .12, { grav: 2.5, drag: .4, wob: 1 }); }
    if (rnd() < vis * 5) { const tau = rr(.5, 1.2), o = f.ext + f.v0 * tau, sd = rr(-.7, .7) * f.w; fxSmoke(f.x + f.ox * o + ax * sd, f.y - 4.5 * tau * tau, f.z + f.oz * o + az * sd, f.ox * rr(.1, .4), rr(.5, 1.3), f.oz * rr(.1, .4), rr(1.6, 2.8), rr(.4, .7), 1.1, .16, .12, .11, .3, { drag: .5, rise: .2 }); }
  }
  if (live && B.fallAt && spray === 'water') {
    const f = B.fallAt, ax = Math.abs(f.oz), az = Math.abs(f.ox);
    if (rnd() < vis * 16) { const tau = rr(.7, 1.25), o = f.ext + f.v0 * tau, d = 4.5 * tau * tau, sd = rr(-.8, .8) * f.w; fxSmoke(f.x + f.ox * o + ax * sd, f.y - d, f.z + f.oz * o + az * sd, f.ox * rr(.1, .5), rr(-1.6, -.6), f.oz * rr(.1, .5), rr(.9, 1.7), rr(.3, .5), .8, .9, 1.15, 1.5, .14, { drag: .5 }); }
    if (rnd() < vis * 16) { const tau = rr(.05, .5), o = f.ext + f.v0 * tau, sd = rr(-.9, .9) * f.w; fxPart(f.x + f.ox * o + ax * sd, f.y - 4.5 * tau * tau, f.z + f.oz * o + az * sd, f.ox * rr(.8, 1.6) + rr(-.3, .3), rr(-1, .6) - 9 * tau, f.oz * rr(.8, 1.6) + rr(-.3, .3), rr(.5, .9), rr(.04, .065), .3, .42, .62, { grav: 9, drag: .2 }); }
  }
  updateFX(vis, G.t);
  if (live) drawCrewAndArrows();
  updateDebris(vis, FX.groundAt, d => { UI.coinFrom(d.p.x, d.p.y, d.p.z, d.value || 0); fxTimed(5, d.p.x, d.p.y, d.p.z, .5, .5, 2.4, 1.8, .6, .8, .12); });
  updateCamera(vis);
  updateLights(vis, G.t, CAM.x, CAM.z);
  _torch.length = 0;
  for (const m of G.mons) if ((m.torch || m.glowL) && !m.dead && m.vis) _torch.push(m);
  for (const f of G.men) if (f.torch && !f.dead) _torch.push(f);
  for (const a of G.arrows) _torch.push(a);
  updateTorchLights(vis, _torch, CAM.x, CAM.z);
  collectMistLights();
    if (live) {
      for (const s of G.shells) { const P = pose3(s); _tm.compose(_tv.set(P.x, P.y, P.z), _tq.setFromAxisAngle(_tz, (s.t || 0) * 9), _ts.set(1, 1, 1)); KIT.shell.put(_tm, 0, null); }
      const al = G.renderAlpha;
      if (al != null) for (const t of G.towers) if (t.carriage && t.pyaw !== undefined && t.gunYaw !== undefined) t.carriage.rotation.y = t.pyaw + angDiff(t.pyaw, t.gunYaw) * al - t.yaw;
    }
  endParts(); endFX();
  UI.update(frameDt);
  if (AU.ready) { let lit = 0; for (const t of G.towers) if (t.alive && t.em.on > .5 && t.kind !== 'spire') lit++; AU.setAmbience(sat((.3 + lit * .06) * LT.beaconOn + .05), sat((G.phase === 'play' ? .5 : .85) * B.bio.wind), G.bossAlive && G.phase === 'play' ? 1 : 0); AU.update(frameDt); }
}
function consumeLogic(frameDt) {
  if (G.scripted || G.mode !== 'battle' || G.paused || G.finished || !G.B) return;
  _logicAcc += frameDt;
  let guard = 0;
  const speed = G.speed || 1;
  while (_logicAcc >= LOGIC_DT && guard < 8) {
    for (let i = 0; i < speed; i++) { if (G.finished) break; runLogicTick(); }
    _logicAcc -= LOGIC_DT;
    guard++;
  }
  if (guard >= 8) _logicAcc = 0;
}

function frameStep(rawSeconds, speed) {
  const frameDt = Math.min(.05, Math.max(.001, rawSeconds));
  R.frameDt = frameDt;
  const prevSpeed = G.speed;
  if (speed) G.speed = speed;
  if (G.mode === 'battle' && G.B && !G.paused && !G.finished) consumeLogic(frameDt);
  else if (G.B) { updateCamera(frameDt); UI.update(frameDt); }
  G.renderAlpha = sat(_logicAcc / LOGIC_DT);
  if (G.B) { R.fade = Math.min(1, R.fade + frameDt * 1.6); present(frameDt); }
  const alpha = G.renderAlpha;
  G.renderAlpha = null;
  if (speed) G.speed = prevSpeed;
  return { tick: G.logicTick, alpha, frameDt };
}
let _last = 0, _fpsAcc = 0, _frames = 0, _slow = 0, _fast = 0, _hold = 0, _back = 12, _ctxClearAt = 0, _ctxCleared = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (!_ctxCleared && !G.contextLost && _ctxClearAt && performance.now() > _ctxClearAt) {
    _ctxCleared = true;
    clearCtxRec();
  }
  if (G.contextLost) return;
  const raw = _last ? (now - _last) / 1000 : LOGIC_DT;
  _last = now;
  if (G.mode === 'battle' && G.B) {
    frameStep(raw);
    if (glContextLost()) return;
    applyCamera();
    try { renderFrame(); } catch (err) { if (!glContextLost()) throw err; }
    if (!glContextLost()) UI.draw();
  }
  if (document.hidden || raw > .25) { _fpsAcc = 0; _frames = 0; return; }
  _fpsAcc += raw; _frames++;
  if (_fpsAcc >= 1 && HASH.fps) {
    const ms = _fpsAcc / _frames * 1000;
    R.fpsText = (1000 / ms).toFixed(0) + ' fps  logic ' + (G.speed || 1) + 'x  ' + R.iw + 'x' + R.ih + '  calls ' + (R.renderer ? R.renderer.info.render.calls : 0) + '  mons ' + G.mons.length + '  tick ' + G.logicTick;
    if (ms > 22.5) { _slow++; _fast = 0; } else { _slow = 0; _fast = ms < 18.6 ? _fast + 1 : 0; }
    _hold -= _fpsAcc;
    if (!HASH.noscale && G.mode === 'battle') {
      if (_slow >= 3 && R.quality <= .55 && !R.lite) { R.lite = 1; _slow = 0; LT.moon.shadow.mapSize.set(1024, 1024); if (LT.moon.shadow.map) { LT.moon.shadow.map.dispose(); LT.moon.shadow.map = null; } }
      if (_slow >= 2 && R.quality > .55) { R.quality = Math.max(.55, R.quality - .15); resizeRenderer(); _slow = 0; _hold = _back; _back = Math.min(480, _back * 2); }
      else if (_fast >= 3 && R.quality < 1 && _hold <= 0) { R.quality = Math.min(1, R.quality + .15); resizeRenderer(); _fast = 0; }
    }
    _fpsAcc = 0; _frames = 0;
  }
}

const CTX_KEY = 'sanguo-beacon.ctxloss';
const CTX_NAME = 'sanguo-beacon.ctxloss:';
function splitWindowName(name) {
  const s = String(name || '');
  const i = s.indexOf(CTX_NAME);
  if (i < 0) return { base: s, rec: null };
  const parts = s.slice(i + CTX_NAME.length).split(':');
  const n = parseInt(parts[0], 10);
  const t = parseInt(parts[1], 10);
  return { base: s.slice(0, i), rec: n === n ? { n: n, t: t === t ? t : 0 } : null };
}
function readCtxRec() {
  try {
    const raw = sessionStorage.getItem(CTX_KEY);
    if (raw) {
      const rec = JSON.parse(raw);
      if (rec && typeof rec.n === 'number') return rec;
    }
  } catch (err) { /* storage blocked; fall through to window.name */ }
  try {
    const parsed = splitWindowName(window.name);
    if (parsed.rec) return parsed.rec;
  } catch (err) { /* ignore */ }
  return { n: 0, t: 0 };
}
function writeCtxRec(rec) {
  let storage = false;
  let name = false;
  try { sessionStorage.setItem(CTX_KEY, JSON.stringify({ n: rec.n, t: rec.t })); storage = true; } catch (err) { storage = false; }
  try {
    const base = splitWindowName(window.name).base;
    window.name = base + CTX_NAME + rec.n + ':' + rec.t;
    const back = splitWindowName(window.name);
    name = !!(back.rec && back.rec.n === rec.n);
  } catch (err) { name = false; }
  return { storage: storage, name: name };
}
function clearCtxRec() {
  try { sessionStorage.removeItem(CTX_KEY); } catch (err) { /* storage blocked */ }
  try {
    const parsed = splitWindowName(window.name);
    if (parsed.rec) window.name = parsed.base;
  } catch (err) { /* ignore */ }
}
function noteContextLoss() {
  let rec = readCtxRec();
  const now = Date.now();
  if (!rec || typeof rec.n !== 'number' || now - (rec.t || 0) > 60000) rec = { n: 0, t: now };
  rec.n += 1; rec.t = now;
  const saved = writeCtxRec(rec);
  if (!saved.storage && !saved.name) return 2;
  return rec.n;
}
function resetLogicClock() { _logicAcc = 0; G.renderAlpha = null; }
function boot() {
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches && !HASH.noscale) R.quality = .85;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) FX.shakeK = .25;
  initRenderer(); initMaterials(); resizeRenderer(); initLights(); initFX(); initWeather(); initKits(); UI.init();
  KIT.marker = new PartBatch(S => {
    const gold = mulC(COL.gold, .85), amber = C(0xc9682a);
    S.box(.08, 1.15, .08, 0, .57, 0, COL.woodD, { l: L_WOOD, r: [0, 0, .05] }); S.cone(.07, .14, .03, 1.2, 0, COL.brass, { n: 4, l: L_METAL, emis: .05 });
    for (const [order, nz] of [[[0, 1, 2, 0, 2, 3], 1], [[0, 3, 2, 0, 2, 1], -1]]) { const q = [[.06, 1.1, 0], [.06, .68, 0], [.44, .78, 0], [.62, .89, 0]], cols = [gold, amber, amber, gold]; for (const k of order) S.v(q[k][0], q[k][1], q[k][2], 0, 0, nz, cols[k][0], cols[k][1], cols[k][2], q[k][0] * .5, q[k][1] * .5, L_CLOTH, .9, 0, .05); }
    S.rock(.12, -.2, .04, .15, C(0x767b88), {}); S.rock(.09, .22, .03, -.12, C(0x4c505c), {});
  }, 14, { rad: .1 });
  window.addEventListener('resize', resizeRenderer);
  window.addEventListener('orientationchange', () => setTimeout(resizeRenderer, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeRenderer);
  let reloading = false;
  R.canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    G.paused = true;
    G.contextLost = true;
    const n = noteContextLoss();
    if (n >= 2) { showContextRetry(); return; }
    showInterrupt('画面中断，正在恢复…');
    if (G.mode === 'battle') { try { sessionStorage.setItem('sanguo-beacon.resume', JSON.stringify({ reason: 'contextlost', level: G.campaign ? G.campaign.id : 1 })); } catch (err) { noteSaveFailed(); } }
    reloading = true;
    location.reload();
  });
  R.canvas.addEventListener('webglcontextrestored', () => { if (!reloading && !G.contextLost) location.reload(); });
  document.addEventListener('visibilitychange', () => { AU.setPaused(document.hidden); UI.dropTouches(); if (!document.hidden) { _last = performance.now(); UI.keepAwake(); } });
  window.addEventListener('blur', () => UI.dropTouches());
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => setTimeout(resizeRenderer, 60));
  function combatDigest() {
    pushWaveStat();
    const waves = G.waveStats.map(w => [w.wave, w.leaks, w.kills, w.gold, w.lives].join(',')).join(';');
    const stars = G.result ? G.result.stars : '';
    const outcome = G.result ? G.result.result : '';
    return [G.logicTick, G.phase, G.k, G.gold, G.lives, G.leaks, waves, stars, outcome].join('|');
  }
  function meshTris(mesh) {
    const g = mesh && mesh.geometry; if (!g) return 0;
    return g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
  }
  function skinUnit(kit, weapon) {
    const slots = [['pelvis', 1], ['torso', 1], ['head', 1], ['uArm', 2], ['lArm', 2], ['uLeg', 2], ['lLeg', 2]];
    let triangles = 0; const parts = [];
    for (const [name, n] of slots) { const t = meshTris(kit[name].mesh); triangles += t * n; parts.push({ name, tris: t, n }); }
    const w = weapon ? meshTris(weapon.mesh) : 0; triangles += w; if (weapon) parts.push({ name: 'weapon', tris: w, n: 1 });
    return { triangles, drawCalls: slots.length + (weapon ? 1 : 0), parts };
  }
  function skinStats() {
    const tower = lvl => {
      const bp = blueprint('archer', lvl); let triangles = 0;
      for (const p of bp.pieces) triangles += p.soup.verts / 3;
      return { lvl, triangles, pieces: bp.pieces.length, drawCalls: 1 };
    };
    return {
      huangjin: skinUnit(KIT.hj, KIT.item.dao), skel: skinUnit(KIT.skel, KIT.item.sword),
      lvbu: skinUnit(KIT.lvbu, KIT.item.ji), giant: skinUnit(KIT.giant, KIT.item.greatsword),
      archer: skinUnit(KIT.foot, KIT.item.bow), towers: [0, 1, 2].map(tower),
    };
  }
  function skinCrowd(which) {
    const kit = which === 'skel' ? KIT.skel : KIT.hj;
    const weapon = which === 'skel' ? KIT.item.sword : KIT.item.dao;
    const spec = SPEC.skel;
    beginParts();
    for (let i = 0; i < 30; i++) rigHuman(kit, spec, { x: i * .4, y: -80, z: 0, yaw: 0, scale: 1, ph: i * .4, mv: 1, atk: -1, flash: 0, weapon });
    endParts();
    const keys = ['pelvis', 'torso', 'head', 'uArm', 'lArm', 'uLeg', 'lLeg'];
    let drawCalls = 0, triangles = 0;
    for (const key of keys) { const m = kit[key].mesh; if (m.visible && m.count > 0) { drawCalls++; triangles += meshTris(m) * m.count; } }
    const w = weapon.mesh; if (w.visible && w.count > 0) { drawCalls++; triangles += meshTris(w) * w.count; }
    beginParts(); endParts();
    return { n: 30, drawCalls, triangles };
  }
  function setTier(name) {
    if (name === 'low') { R.lite = 1; R.quality = .55; if (LT.moon) LT.moon.castShadow = false; resizeRenderer(); }
    return { lite: R.lite, quality: R.quality };
  }
  window.__cw = {
    G, R, CAM, UI, LT, FX, AI, PX, MON, step, simTick, present, setPhase, spawnMonster, hitMonster, MAT, LOGIC_DT, resizeRenderer,
    runLogicTick, runTicks, simulate, frameStep, combatDigest, starsFor, startLevel: startCampaignLevel, loadProgress, saveProgress,
    queuePlayerOp, exportReplay, skinStats, skinCrowd, setTier,
    paint() { if (!G.B) return null; G.renderAlpha = sat(_logicAcc / LOGIC_DT); present(LOGIC_DT); G.renderAlpha = null; applyCamera(); renderFrame(); UI.draw(); const i = R.renderer.info.render; return { calls: i.calls, triangles: i.triangles }; },
    tick(dt, render) { R.frameDt = LOGIC_DT; runLogicTick(); R.fade = 1; if (render && G.B) { present(LOGIC_DT); applyCamera(); renderFrame(); UI.draw(); } },
  };
  initShell();
  _ctxClearAt = performance.now() + 45000;
  const resume = takeResumeFlag();
  const ld = document.getElementById('load'); if (ld) ld.remove();
  if (resume && resume.reason === 'contextlost') showLevelSelect(resume.level, '上次战斗已中断，可从头再打');
  else showTitle();
  _last = performance.now();
  requestAnimationFrame(frame);
}
function start() {
  try { boot(); }
  catch (e) { const ld = document.getElementById('load'); if (ld) ld.innerHTML = '三国烽火无法启动。<br><small>需要打开 WebGL 2 的浏览器。</small>'; throw e; }
}
if (HASH.manual || HASH.ff) start(); else requestAnimationFrame(() => setTimeout(start, 0));
