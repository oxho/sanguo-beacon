/**
 * Compare the baseline cinderwatch build with dist/index.html.
 *
 *   node scripts/check-equiv.mjs
 *
 * Needs a prior `npm run build` (or it runs `vite build` when dist is missing),
 * Python 3, and Google Chrome on PATH for Playwright (channel: 'chrome').
 *
 * The playthrough uses __cw.tick(1/60), the same fixed step as tools/record.js.
 * The shipped game loop is still variable-step and shares one RNG with VFX,
 * so a wall-clock rAF session is not what this script compares.
 */
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const BASE = '6640b81286df8b1fd2e5a745b48211c4a9323f83';
const EXPECT_BYTES = 1110764;
const EXPECT_BLOB = '77b7d9db963a2f3cdf3475be5afac0fec4a41a27';
const RAW_BUDGET = 2 * 1024 * 1024;
const GZIP_BUDGET = 600 * 1024;
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs', 'm0');

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function gzip9(file) {
  const run = spawnSync('gzip', ['-9', '-c', file], { maxBuffer: 16 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(run.stderr.toString() || 'gzip failed');
  return run.stdout.length;
}

function gitBlob(file) {
  const run = spawnSync('git', ['hash-object', file], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout.trim();
}

function scriptsOf(html) {
  const out = [];
  const re = /<script>([\s\S]*?)<\/script>/g;
  let match;
  while ((match = re.exec(html))) out.push(match[1]);
  return out;
}

/** dist should be exactly the copyright header plus the baseline file. */
function wholeFileMatch(distHtml, baselineHtml) {
  const at = distHtml.toLowerCase().indexOf('<!doctype');
  if (at < 0) return { ok: false, reason: 'dist has no doctype' };
  const header = distHtml.slice(0, at);
  const ok = distHtml === header + baselineHtml;
  return { ok, headerBytes: Buffer.byteLength(header), at };
}

function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return { at: i, a: a.slice(Math.max(0, i - 20), i + 20), b: b.slice(Math.max(0, i - 20), i + 20) };
  }
  if (a.length !== b.length) return { at: n, aLen: a.length, bLen: b.length };
  return null;
}

function buildBaseline() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-base-'));
  const archived = spawnSync('git', ['archive', BASE], { maxBuffer: 64 * 1024 * 1024 });
  if (archived.status !== 0) throw new Error(archived.stderr.toString() || 'git archive failed');
  const unpacked = spawnSync('tar', ['-x', '-C', dir], { input: archived.stdout });
  if (unpacked.status !== 0) throw new Error(unpacked.stderr.toString() || 'tar failed');
  const built = spawnSync('python3', ['tools/build.py'], { cwd: dir, encoding: 'utf8' });
  if (built.status !== 0) throw new Error(built.stderr || built.stdout || 'baseline build failed');
  return path.join(dir, 'index.html');
}

function ensureDist() {
  const run = spawnSync('npx', ['vite', 'build'], { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) process.exit(run.status ?? 1);
  const file = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(file)) throw new Error('dist/index.html missing');
  return file;
}

function fileInfo(file) {
  const bytes = fs.statSync(file).size;
  return { file, bytes, sha256: sha256(file), gzip9: gzip9(file), gitBlob: gitBlob(file) };
}

function installHooks(page) {
  return page.evaluate(() => {
    window.__snap = () => {
      const G = window.__cw.G;
      const aliveT = G.towers.filter((t) => t.alive);
      const aliveM = G.mons.filter((m) => !m.dead);
      return {
        phase: G.phase,
        k: G.k,
        level: G.level,
        gold: G.gold,
        lives: G.lives,
        leaks: G.leaks,
        press: G.press,
        t: G.t,
        towers: aliveT.map((t) => t.kind + t.lvl).join(','),
        towerN: aliveT.length,
        monN: aliveM.length,
        boss: aliveM.some((m) => m.def && m.def.boss),
        best: G.best,
        spawning: !!G.spawning,
        bossWave: !!G.bossWave,
      };
    };
    window.__grab = () => {
      const gl = document.getElementById('gl');
      const hud = document.getElementById('hud');
      const cv = document.createElement('canvas');
      cv.width = gl.width;
      cv.height = gl.height;
      const c2 = cv.getContext('2d');
      c2.drawImage(gl, 0, 0);
      c2.drawImage(hud, 0, 0);
      return cv.toDataURL('image/png');
    };
  });
}

function writePng(dataUrl, file) {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return file;
}

async function openGame(browser, file, width, height) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: width < 700,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  const url = pathToFileURL(file).href + '#seed=4&manual=1&noscale=1';
  await page.goto(url, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__cw && window.__cw.G && window.__cw.G.phase, null, { timeout: 120000 });
  await installHooks(page);
  return { context, page, errors, url };
}

async function runScenario(browser, file, { width, height, shots, full }) {
  const opened = await openGame(browser, file, width, height);
  const { page } = opened;
  const title = await page.evaluate(() => {
    for (let i = 0; i < 119; i++) window.__cw.tick(1 / 60, false);
    window.__cw.tick(1 / 60, true);
    return { state: window.__snap(), png: window.__grab() };
  });
  const titlePng = title.png;

  const built = await page.evaluate(() => {
    const kinds = ['archer', 'bombard', 'spire', 'guard'];
    const placed = [];
    let ki = 0;
    const pads = window.__cw.G.B.pads;
    for (let i = 0; i < pads.length && ki < kinds.length; i++) {
      if (pads[i].tower) continue;
      placed.push({ pad: i, kind: kinds[ki], result: window.__cw.build(i, kinds[ki], 0) ?? null });
      ki++;
    }
    return { placed, state: window.__snap() };
  });

  const battle = await page.evaluate(() => {
    let n = 0;
    const fighting = () => {
      const G = window.__cw.G;
      return G.k >= 1 && G.mons.some((m) => !m.dead && (m.vis || m.fly));
    };
    while (n < 45 * 60 && !fighting()) {
      window.__cw.tick(1 / 60, false);
      n++;
    }
    window.__cw.tick(1 / 60, true);
    return { extraTicks: n, state: window.__snap(), png: window.__grab() };
  });
  const battlePng = battle.png;

  let end = null;
  if (full) {
    const maxTicks = 8 * 60 * 60;
    const wallCap = 8 * 60 * 1000;
    const t0 = Date.now();
    let ticks = 0;
    let state = battle.state;
    while (ticks < maxTicks && !['clear', 'defeat', 'crumble', 'rise'].includes(state.phase)) {
      if (Date.now() - t0 > wallCap) break;
      const chunk = Math.min(600, maxTicks - ticks);
      state = await page.evaluate((n) => {
        for (let i = 0; i < n; i++) window.__cw.tick(1 / 60, false);
        return window.__snap();
      }, chunk);
      ticks += chunk;
      console.log(
        `  ${shots || 'run'} ${width}x${height} t=${state.t.toFixed(1)} phase=${state.phase} wave=${state.k} gold=${state.gold} lives=${state.lives} towers=${state.towerN} mons=${state.monN} wall=${((Date.now() - t0) / 1000).toFixed(1)}s`,
      );
    }
    end = { ticks, state, finished: ['clear', 'defeat', 'crumble', 'rise'].includes(state.phase) };
  }

  const errors = opened.errors.slice();
  await opened.context.close();
  return {
    errors,
    title: title.state,
    built: { placed: built.placed, state: built.state },
    battle: { extraTicks: battle.extraTicks, state: battle.state },
    end,
    titlePng,
    battlePng,
    shots: [],
  };
}

function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function verdict(ok) {
  return ok ? '已验证' : '失败';
}

async function main() {
  const dist = ensureDist();
  const baseline = buildBaseline();
  const original = fileInfo(baseline);
  const vite = fileInfo(dist);
  const py = spawnSync('python3', ['tools/build.py'], { cwd: ROOT, encoding: 'utf8' });
  if (py.status !== 0) throw new Error(py.stderr || py.stdout || 'tools/build.py failed');
  const pyFile = path.join(ROOT, 'index.html');
  const pyBytes = fs.readFileSync(pyFile);
  const distBytes = fs.readFileSync(dist);
  const pythonMatchesVite = pyBytes.equals(distBytes);
  fs.rmSync(pyFile, { force: true });

  const origHtml = fs.readFileSync(baseline, 'utf8');
  const viteHtml = distBytes.toString('utf8');
  const whole = wholeFileMatch(viteHtml, origHtml);
  const origScripts = scriptsOf(origHtml);
  const viteScripts = scriptsOf(viteHtml);
  const scriptDiffs = origScripts.map((src, i) => firstDiff(src, viteScripts[i] || ''));
  const scriptsIdentical = origScripts.length === viteScripts.length && scriptDiffs.every((d) => d === null);

  const sizeOk = vite.bytes <= RAW_BUDGET && vite.gzip9 <= GZIP_BUDGET;
  const baselineOk = original.bytes === EXPECT_BYTES && original.gitBlob === EXPECT_BLOB;

  console.log('baseline', original);
  console.log('vite', vite);
  console.log('scriptsIdentical', scriptsIdentical, 'wholeFile', whole.ok, 'pythonMatchesVite', pythonMatchesVite, 'baselineOk', baselineOk);
  if (!whole.ok) console.error('whole-file mismatch', whole);

  const chromeArgs = [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--disable-gpu-sandbox',
    '--mute-audio',
  ];
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: chromeArgs });
  } catch (err) {
    console.log('system Chrome unavailable, using Playwright Chromium:', err instanceof Error ? err.message : err);
    browser = await chromium.launch({ headless: true, args: chromeArgs });
  }

  const runs = {};
  try {
    console.log('play original 1280x800');
    runs.original1280 = await runScenario(browser, baseline, { width: 1280, height: 800, shots: 'original', full: true });
    console.log('play vite 1280x800');
    runs.vite1280 = await runScenario(browser, dist, { width: 1280, height: 800, shots: 'vite', full: true });
    console.log('shots original 390x844');
    runs.original390 = await runScenario(browser, baseline, { width: 390, height: 844, shots: 'original', full: false });
    console.log('shots vite 390x844');
    runs.vite390 = await runScenario(browser, dist, { width: 390, height: 844, shots: 'vite', full: false });
  } finally {
    await browser.close();
  }

  const pairs = [
    ['title1280', runs.original1280.title, runs.vite1280.title],
    ['built1280', runs.original1280.built, runs.vite1280.built],
    ['battle1280', runs.original1280.battle, runs.vite1280.battle],
    ['end1280', runs.original1280.end, runs.vite1280.end],
    ['title390', runs.original390.title, runs.vite390.title],
    ['built390', runs.original390.built, runs.vite390.built],
    ['battle390', runs.original390.battle, runs.vite390.battle],
  ];
  const stateMatch = {};
  let statesOk = true;
  for (const [name, a, b] of pairs) {
    const ok = same(a, b);
    stateMatch[name] = ok;
    if (!ok) statesOk = false;
    console.log(name, ok ? 'match' : 'DIFFER');
  }

  const consoleOk = runs.original1280.errors.length === 0 && runs.vite1280.errors.length === 0
    && runs.original390.errors.length === 0 && runs.vite390.errors.length === 0;
  const finished = !!(runs.original1280.end && runs.original1280.end.finished && runs.vite1280.end && runs.vite1280.end.finished);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const name of fs.readdirSync(OUT_DIR)) {
    if (name.endsWith('.png')) fs.rmSync(path.join(OUT_DIR, name));
  }
  const pngPairs = [
    ['title-1280x800.png', runs.original1280.titlePng, runs.vite1280.titlePng],
    ['battle-1280x800.png', runs.original1280.battlePng, runs.vite1280.battlePng],
    ['title-390x844.png', runs.original390.titlePng, runs.vite390.titlePng],
    ['battle-390x844.png', runs.original390.battlePng, runs.vite390.battlePng],
  ];
  const shotSha = {};
  const pngIdentical = {};
  const shotFiles = [];
  let pngOk = true;
  for (const [name, aUrl, bUrl] of pngPairs) {
    const aBuf = Buffer.from(String(aUrl).slice(String(aUrl).indexOf(',') + 1), 'base64');
    const bBuf = Buffer.from(String(bUrl).slice(String(bUrl).indexOf(',') + 1), 'base64');
    const ha = crypto.createHash('sha256').update(aBuf).digest('hex');
    const hb = crypto.createHash('sha256').update(bBuf).digest('hex');
    const samePng = ha === hb && aBuf.length > 0;
    pngIdentical[name] = samePng;
    shotSha['original/' + name] = ha;
    shotSha['vite/' + name] = hb;
    if (!samePng) {
      pngOk = false;
      const origName = 'original-' + name;
      const viteName = 'vite-' + name;
      fs.writeFileSync(path.join(OUT_DIR, origName), aBuf);
      fs.writeFileSync(path.join(OUT_DIR, viteName), bBuf);
      shotFiles.push('docs/m0/' + origName, 'docs/m0/' + viteName);
    } else {
      fs.writeFileSync(path.join(OUT_DIR, name), aBuf);
      shotFiles.push('docs/m0/' + name);
    }
  }

  const report = {
    baselineCommit: BASE,
    timestep:
      '正式循环仍是变步长，战斗与特效共用 rnd。本脚本两边都用 __cw.tick(1/60)（同 tools/record.js），对比的是同一固定步长操作脚本，不是墙钟 rAF 逐帧。',
    playScript:
      'URL #seed=4&manual=1&noscale=1。标题画面是 tick(1/60) 120 次后的一帧。然后对空塔位依次 __cw.build(archer, bombard, spire, guard)（该钩子加 999 金并 step(1/30)×90，用来走完脚手架）。再 tick 到有可见敌人时截战斗画面。1280×800 继续 tick 到 phase 为 clear、defeat、crumble 或 rise。',
    original: { ...original, file: 'baseline index.html from tools/build.py' },
    vite: { ...vite, file: 'dist/index.html' },
    budget: { rawMax: RAW_BUDGET, gzip9Max: GZIP_BUDGET, rawOk: vite.bytes <= RAW_BUDGET, gzipOk: vite.gzip9 <= GZIP_BUDGET },
    baselineOk,
    wholeFileIdentical: whole.ok,
    headerBytes: whole.headerBytes,
    scriptsIdentical,
    scriptDiffs: scriptDiffs.map((d) => d && { at: d.at, aLen: d.aLen, bLen: d.bLen }),
    pythonMatchesVite,
    consoleErrors: {
      original1280: runs.original1280.errors,
      vite1280: runs.vite1280.errors,
      original390: runs.original390.errors,
      vite390: runs.vite390.errors,
    },
    stateMatch,
    originalEnd: runs.original1280.end,
    viteEnd: runs.vite1280.end,
    screenshots: shotFiles.map((file) => path.relative(ROOT, file)),
    screenshotSha256: shotSha,
    pngIdentical,
    checks: {
      baselineBuild: verdict(baselineOk),
      wholeFile: verdict(whole.ok),
      sizeBudget: verdict(sizeOk),
      scriptBytes: verdict(scriptsIdentical),
      pythonEqualsVite: verdict(pythonMatchesVite),
      console: verdict(consoleOk),
      placedTowers: verdict(runs.vite1280.built.placed.length > 0 && stateMatch.built1280),
      waves: verdict(stateMatch.battle1280 && runs.vite1280.battle.state.k >= 1),
      endState: finished && stateMatch.end1280 ? '已验证' : (stateMatch.end1280 ? '未验证' : '失败'),
      screenshots: verdict(pngOk),
    },
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'equiv-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.checks, null, 2));
  const failed = Object.values(report.checks).some((v) => v === '失败') || !baselineOk || !whole.ok || !scriptsIdentical || !statesOk || !consoleOk || !pngOk;
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
