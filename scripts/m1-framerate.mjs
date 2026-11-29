/**
 * 60 Hz step smoothness and 120 Hz render rate. Screenshots are not written.
 *   node scripts/m1-framerate.mjs
 */
import { build, launch, openGame, writeJson } from './m1-lib.mjs';

function zeros(xs) {
  let n = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - xs[i - 1]) < 1e-5) n++;
  return n;
}

async function sample(page, dt, frames) {
  return page.evaluate(async ({ dt, frames }) => {
    __cw.startLevel(1, { ops: [] });
    __cw.G.queue = [];
    __cw.G.spawning = false;
    __cw.G.mons.length = 0;
    __cw.spawnMonster('skel', { hpMul: 1 });
    const xs = [];
    let sim = 0;
    for (let i = 0; i < frames; i++) {
      const step = __cw.frameStep(dt, 1);
      sim += step.frameDt;
      const m = __cw.G.mons.find(u => u.type === 'skel' && u.hp > 0);
      const a = step.alpha;
      xs.push(m && m.px !== undefined ? m.px + (m.x - m.px) * a : (m ? m.x : 0));
    }
    return { frames, sim, fps: frames / sim, xs, tick: __cw.G.logicTick };
  }, { dt, frames });
}

async function main() {
  build();
  const browser = await launch();
  const report = {};
  try {
    const page = (await openGame(browser)).page;
    const hz60 = await sample(page, 1 / 60, 24);
    const hz120 = await sample(page, 1 / 120, 48);
    report.hz60 = { fps: hz60.fps, zeroSteps: zeros(hz60.xs), tick: hz60.tick, frames: hz60.frames };
    report.hz120 = { fps: hz120.fps, zeroSteps: zeros(hz120.xs), tick: hz120.tick, frames: hz120.frames };
    report.ok = report.hz60.fps > 55 && report.hz60.fps < 65 && report.hz60.zeroSteps <= 2
      && report.hz120.fps > 110 && report.hz120.fps < 130 && report.hz120.zeroSteps <= 4;
  } finally {
    await browser.close();
  }
  writeJson('framerate.json', report);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
