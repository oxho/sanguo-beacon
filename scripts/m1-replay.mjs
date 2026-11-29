/**
 * A13 replay baseline. Same ops, three repeats, then 1x and 3x through the frame accumulator.
 * A scrambled effect RNG and a different viewport must not change the combat digest.
 *
 *   node scripts/m1-replay.mjs
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { build, launch, openGame, writeJson } from './m1-lib.mjs';

const EXPECTED = {
  1: 'f720ccbde6fdb5f86e79d373caff0098a8de1d413b6630c9fbbe782ded0dd119',
  2: 'f60258faeddef96381004877ef894349dbf274780aad6509b3ff8b4d22e4760b',
  3: '24935c37f4aa93b2b3fcd7079fbd399657002ad424f627f35d070748a2891990',
};
const OPS = {
  1: [
    { tick: 5, op: 'build', pad: 0, kind: 'archer' },
    { tick: 6, op: 'build', pad: 1, kind: 'guard' },
    { tick: 8, op: 'build', pad: 2, kind: 'bombard' },
    { tick: 310, op: 'upgrade', pad: 0 },
    { tick: 340, op: 'call' },
    { tick: 500, op: 'sell', pad: 2 },
    { tick: 700, op: 'auto', on: true },
  ],
  2: [
    { tick: 5, op: 'build', pad: 0, kind: 'archer' },
    { tick: 6, op: 'build', pad: 1, kind: 'guard' },
    { tick: 8, op: 'build', pad: 2, kind: 'bombard' },
    { tick: 300, op: 'upgrade', pad: 0 },
    { tick: 330, op: 'call' },
    { tick: 500, op: 'sell', pad: 2 },
    { tick: 700, op: 'auto', on: true },
  ],
  3: [
    { tick: 5, op: 'build', pad: 0, kind: 'archer' },
    { tick: 6, op: 'build', pad: 1, kind: 'guard' },
    { tick: 8, op: 'build', pad: 2, kind: 'bombard' },
    { tick: 340, op: 'upgrade', pad: 0 },
    { tick: 370, op: 'call' },
    { tick: 500, op: 'sell', pad: 2 },
    { tick: 700, op: 'auto', on: true },
  ],
};

function sha(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function countRng() {
  const dir = path.join(process.cwd(), 'src');
  const files = fs.readdirSync(dir).filter(n => n.endsWith('.js') || n.endsWith('.ts'));
  const tallies = [];
  let combat = 0;
  let fx = 0;
  let audio = 0;
  for (const name of files) {
    if (name.endsWith('.d.ts')) continue;
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    if (name.startsWith('80-audio')) {
      const n = (text.match(/\brnd\(/g) || []).length + (text.match(/\brr\(/g) || []).length;
      audio += n;
      tallies.push({ file: name, audioLocal: n });
      continue;
    }
    const b = (text.match(/\brndB\(/g) || []).length + (text.match(/\brrB\(/g) || []).length;
    const f = (text.match(/\brnd\(/g) || []).length + (text.match(/\brr\(/g) || []).length;
    const defs = name.startsWith('00-util') ? 4 : 0;
    const fxCalls = Math.max(0, f - defs);
    combat += b;
    fx += fxCalls;
    if (b || fxCalls) tallies.push({ file: name, combat: b, fx: fxCalls });
  }
  return { combat, fx, audioLocalMathRandom: audio, files: tallies };
}

async function play(page, id, extra) {
  return page.evaluate(async ({ id, ops, extra }) => {
    const opt = { ops: ops.map(op => ({ ...op })) };
    if (extra.seed !== undefined) opt.seed = extra.seed;
    if (extra.fxSeed !== undefined) opt.fxSeed = extra.fxSeed;
    __cw.startLevel(id, opt);
    if (extra.quality !== undefined) {
      __cw.R.quality = extra.quality;
      __cw.R.lite = extra.lite ? 1 : 0;
      __cw.resizeRenderer();
    }
    let seed = 0xA13F00D1;
    const lcg = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
    let frames = 0;
    const speed = extra.speed || 1;
    while (!__cw.G.finished && __cw.G.logicTick < 40000 && frames < 500000) {
      const u = lcg() / 4294967296;
      let dt;
      if (u < 0.08) dt = 0.1;
      else if (u < 0.28) dt = 1 / 30;
      else if (u < 0.62) dt = 1 / 60;
      else if (u < 0.88) dt = 1 / 120;
      else dt = 1 / 90 + (u - 0.88) * (1 / 40);
      __cw.frameStep(dt, speed);
      frames++;
    }
    const before = __cw.combatDigest();
    if (extra.present !== false) __cw.present(extra.present || 1 / 60);
    const after = __cw.combatDigest();
    const failed = __cw.G.opLog.filter(op => !op.ok).map(op => op.op + '@' + op.tick);
    return {
      digest: before,
      digestAfterPresent: after,
      presentChanged: before !== after,
      hash: null,
      tick: __cw.G.logicTick,
      frames,
      phase: __cw.G.phase,
      result: __cw.G.result,
      waves: __cw.G.waveStats,
      failed,
      starsOk: !__cw.G.result || __cw.G.result.stars === __cw.starsFor(__cw.G.result.lives),
    };
  }, { id, ops: OPS[id], extra });
}

async function main() {
  build();
  const rng = countRng();
  const browser = await launch();
  const report = { levels: {}, rng, checks: {} };
  try {
    for (const id of [1, 2, 3]) {
      const runs = [];
      for (const label of ['repeat-1', 'repeat-2', 'repeat-3']) {
        const opened = await openGame(browser, { width: 1280, height: 800 });
        const row = await play(opened.page, id, {});
        row.label = label;
        row.hash = sha(row.digest);
        row.errors = opened.errors;
        runs.push(row);
        await opened.context.close();
      }
      const speed = [];
      for (const mult of [1, 3]) {
        const opened = await openGame(browser, { width: 1280, height: 800 });
        const row = await play(opened.page, id, { mode: 'simulate', speed: mult });
        row.label = 'speed-' + mult;
        row.hash = sha(row.digest);
        speed.push(row);
        await opened.context.close();
      }
      const openedFx = await openGame(browser);
      const scrambled = await play(openedFx.page, id, { fxSeed: (id * 1000) ^ 0xBEEF });
      scrambled.hash = sha(scrambled.digest);
      await openedFx.context.close();
      const otherSeed = await openGame(browser);
      const alt = await play(otherSeed.page, id, { seed: 9000 + id });
      alt.hash = sha(alt.digest);
      await otherSeed.context.close();
      const hashes = runs.map(r => r.hash);
      const sameRepeats = hashes.every(h => h === hashes[0]);
      const sameSpeed = speed.every(r => r.hash === hashes[0]);
      const opsOk = runs.every(r => r.failed.length === 0) && speed.every(r => r.failed.length === 0);
      const fxOk = scrambled.hash === hashes[0] && !scrambled.presentChanged;
      const seedDiffers = alt.hash !== hashes[0];
      report.levels[id] = {
        hash: hashes[0],
        repeats: hashes,
        speed: speed.map(r => ({ label: r.label, hash: r.hash, tick: r.tick })),
        scrambledHash: scrambled.hash,
        otherSeedHash: alt.hash,
        result: runs[0].result,
        waves: runs[0].waves,
        tick: runs[0].tick,
        opsOk,
        sameRepeats,
        sameSpeed,
        fxOk,
        seedDiffers,
        starsOk: runs[0].starsOk,
        matchesBaseline: hashes[0] === EXPECTED[id],
      };
      console.log('level', id, report.levels[id].result, report.levels[id].hash.slice(0, 12), 'repeats', sameRepeats, 'speed', sameSpeed, 'fx', fxOk, 'seed', seedDiffers);
    }
    const wide = await openGame(browser, { width: 1280, height: 800 });
    const narrow = await openGame(browser, { width: 390, height: 844 });
    const a = await play(wide.page, 1, { quality: 1, lite: 0, present: 1 / 60 });
    const b = await play(narrow.page, 1, { quality: 0.55, lite: 1, present: 1 / 30 });
    a.hash = sha(a.digest);
    b.hash = sha(b.digest);
    report.viewport = {
      wide: { hash: a.hash, presentChanged: a.presentChanged, size: '1280x800', quality: 1 },
      narrow: { hash: b.hash, presentChanged: b.presentChanged, size: '390x844', quality: 0.55, lite: true },
      same: a.hash === b.hash && a.hash === report.levels[1].hash && !a.presentChanged && !b.presentChanged,
    };
    await wide.context.close();
    await narrow.context.close();
    const session = await openGame(browser);
    const again1 = await play(session.page, 1, {});
    const again2 = await play(session.page, 1, {});
    again1.hash = sha(again1.digest);
    again2.hash = sha(again2.digest);
    const buttonDrive = await session.page.evaluate(async () => {
      const lcgDrive = (until) => {
        let seed = 0xA13F00D1;
        const lcg = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
        let frames = 0;
        while (!__cw.G.finished && __cw.G.logicTick < until && frames < 200000) {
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
        return { digest: __cw.combatDigest(), tick: __cw.G.logicTick, frames, finished: !!__cw.G.finished };
      };
      document.getElementById('btn-retry').click();
      const retry = lcgDrive(900);
      while (!__cw.G.finished && __cw.G.logicTick < 20000) __cw.runTicks(40);
      const nextBtn = document.getElementById('btn-next');
      const nextEnabled = nextBtn instanceof HTMLButtonElement && !nextBtn.disabled;
      if (nextEnabled) nextBtn.click();
      const next = nextEnabled ? lcgDrive(900) : null;
      return { retry, next, nextEnabled, phase: __cw.G.phase };
    });
    const freshRetryPage = await openGame(browser);
    const freshRetry = await freshRetryPage.page.evaluate(async () => {
      __cw.startLevel(1);
      let seed = 0xA13F00D1;
      const lcg = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
      let frames = 0;
      while (!__cw.G.finished && __cw.G.logicTick < 900 && frames < 200000) {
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
      return { digest: __cw.combatDigest(), tick: __cw.G.logicTick };
    });
    const freshNextPage = await openGame(browser);
    const freshNext = await freshNextPage.page.evaluate(async () => {
      __cw.startLevel(2);
      let seed = 0xA13F00D1;
      const lcg = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
      let frames = 0;
      while (!__cw.G.finished && __cw.G.logicTick < 900 && frames < 200000) {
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
      return { digest: __cw.combatDigest(), tick: __cw.G.logicTick };
    });
    report.sameSession = {
      first: again1.hash,
      second: again2.hash,
      retryTick: buttonDrive.retry.tick,
      nextTick: buttonDrive.next && buttonDrive.next.tick,
      nextEnabled: buttonDrive.nextEnabled,
      retryMatchesFresh: buttonDrive.retry.digest === freshRetry.digest,
      nextMatchesFresh: !!(buttonDrive.next && buttonDrive.next.digest === freshNext.digest),
      matchesBaseline: again1.hash === EXPECTED[1] && again2.hash === EXPECTED[1],
    };
    console.log('same session', report.sameSession);
    await session.context.close();
    await freshRetryPage.context.close();
    await freshNextPage.context.close();
  } finally {
    await browser.close();
  }
  const ok = report.sameSession && report.sameSession.matchesBaseline && report.sameSession.retryMatchesFresh && report.sameSession.nextMatchesFresh && report.sameSession.nextEnabled && [1, 2, 3].every(id => {
    const L = report.levels[id];
    return L.sameRepeats && L.sameSpeed && L.opsOk && L.fxOk && L.seedDiffers && L.starsOk && L.matchesBaseline && L.result;
  }) && report.viewport.same;
  report.ok = ok;
  writeJson('replay.json', report);
  writeJson('rng-split.json', rng);
  if (!ok) {
    console.error(JSON.stringify(report, null, 2).slice(0, 4000));
    process.exit(1);
  }
  console.log('replay ok', rng);
}

main().catch(err => { console.error(err); process.exit(1); });
