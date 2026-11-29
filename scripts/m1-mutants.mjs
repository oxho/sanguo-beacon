/**
 * Temporary copies only. Each mutant must change the level-1 combat hash.
 *   npm run check:m1:mutants
 */
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, writeJson } from './m1-lib.mjs';

const EXPECTED = 'f720ccbde6fdb5f86e79d373caff0098a8de1d413b6630c9fbbe782ded0dd119';
const OPS = [
  { tick: 5, op: 'build', pad: 0, kind: 'archer' },
  { tick: 6, op: 'build', pad: 1, kind: 'guard' },
  { tick: 8, op: 'build', pad: 2, kind: 'bombard' },
  { tick: 310, op: 'upgrade', pad: 0 },
  { tick: 340, op: 'call' },
  { tick: 500, op: 'sell', pad: 2 },
  { tick: 700, op: 'auto', on: true },
];
const MUTANTS = {
  'm1-mathrandom': ['src/60-towers.js', 'rrB(.9, 1.12)', '(0.9 + 0.22 * Math.random())'],
  'm2-fxstream': ['src/60-towers.js', 'rrB(.9, 1.12)', 'rr(.9, 1.12)'],
  'm3-framedt': ['src/90-main.js', 'updateWaves(dt);', 'updateWaves(dt + (R.frameDt - 1 / 60) * 0.5);'],
  'm4-present': ['src/90-main.js', 'beginParts(); G.hbars.length = 0;', 'for (const mm of G.mons) if (!mm.dead) mm.hp -= 0.4 * frameDt; beginParts(); G.hbars.length = 0;'],
};

function copyTree(dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const archive = '/tmp/m1-mut-src.tar';
  const pack = spawnSync('tar', ['-C', process.cwd(), '--exclude', 'node_modules', '--exclude', '.git', '--exclude', 'dist', '-cf', archive, '.'], { stdio: 'inherit' });
  if (pack.status !== 0) throw new Error('tar pack failed');
  const unpack = spawnSync('tar', ['-C', dest, '-xf', archive], { stdio: 'inherit' });
  if (unpack.status !== 0) throw new Error('tar unpack failed');
  fs.symlinkSync(path.join(process.cwd(), 'node_modules'), path.join(dest, 'node_modules'));
}

async function hashLevel(dist) {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(dist).href);
    await page.waitForFunction(() => window.__cw && document.getElementById('btn-start'));
    const digest = await page.evaluate(async (ops) => {
      __cw.startLevel(1, { ops });
      let seed = 0xA13F00D1;
      const lcg = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
      let frames = 0;
      while (!__cw.G.finished && __cw.G.logicTick < 40000 && frames < 500000) {
        const u = lcg() / 4294967296;
        let dt;
        if (u < 0.08) dt = 0.1;
        else if (u < 0.28) dt = 1 / 30;
        else if (u < 0.62) dt = 1 / 60;
        else if (u < 0.88) dt = 1 / 120;
        else dt = 1 / 90 + (u - 0.88) * (1 / 40);
        __cw.frameStep(dt, 1);
        frames++;
      }
      return __cw.combatDigest();
    }, OPS);
    return crypto.createHash('sha256').update(digest).digest('hex');
  } finally {
    await browser.close();
  }
}

async function main() {
  const report = {};
  for (const [name, [file, from, to]] of Object.entries(MUTANTS)) {
    const dest = path.join('/tmp', 'm1-mut-' + name);
    copyTree(dest);
    const target = path.join(dest, file);
    const text = fs.readFileSync(target, 'utf8');
    if (!text.includes(from)) throw new Error(name + ' pattern missing in ' + file);
    fs.writeFileSync(target, text.replace(from, to));
    const built = spawnSync('npx', ['vite', 'build'], { cwd: dest, stdio: 'inherit' });
    if (built.status !== 0) {
      report[name] = { caught: true, reason: 'build failed' };
      continue;
    }
    const hash = await hashLevel(path.join(dest, 'dist', 'index.html'));
    report[name] = { caught: hash !== EXPECTED, hash };
    console.log(name, report[name].caught ? 'caught' : 'MISSED', hash.slice(0, 12));
  }
  report.ok = Object.values(report).every(row => row.caught);
  writeJson('mutants.json', report);
  if (!report.ok) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
