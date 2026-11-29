/**
 * Record a played level, export the op file, import it, and match the combat hash.
 *   node scripts/m1-record.mjs
 */
import crypto from 'node:crypto';
import { build, launch, openGame, writeJson } from './m1-lib.mjs';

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

async function play(page, mode, ops) {
  return page.evaluate(async ({ mode, ops }) => {
    if (mode === 'record') __cw.startLevel(1, {});
    else __cw.startLevel(1, { ops });
    let seed = 0xA13F00D1;
    const lcg = () => (seed = Math.imul(seed, 1664525) + 1013904223) >>> 0;
    let qi = 0;
    let frames = 0;
    while (!__cw.G.finished && __cw.G.logicTick < 40000 && frames < 500000) {
      if (mode === 'record') {
        while (qi < ops.length && ops[qi].tick === __cw.G.logicTick + 1) { __cw.queuePlayerOp(ops[qi]); qi++; }
      }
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
    const digest = __cw.combatDigest();
    return { digest, exported: mode === 'record' ? __cw.exportReplay() : null, qi, tick: __cw.G.logicTick, failed: __cw.G.opLog.filter(op => !op.ok).length };
  }, { mode, ops });
}

async function main() {
  build();
  const browser = await launch();
  const report = {};
  try {
    const recorded = await play((await openGame(browser)).page, 'record', OPS);
    const file = JSON.parse(recorded.exported);
    const replayed = await play((await openGame(browser)).page, 'replay', file.ops);
    const hash = text => crypto.createHash('sha256').update(text).digest('hex');
    report.recordHash = hash(recorded.digest);
    report.replayHash = hash(replayed.digest);
    report.tick = recorded.tick;
    report.ops = file.ops.length;
    report.failed = recorded.failed + replayed.failed;
    report.ok = report.recordHash === report.replayHash && report.recordHash === EXPECTED && report.failed === 0 && file.ops.length === OPS.length;
  } finally {
    await browser.close();
  }
  writeJson('record.json', report);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
