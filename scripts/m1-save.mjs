/**
 * Settlement, star write, refresh, bak recovery, and a throwing localStorage.
 *   node scripts/m1-save.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { build, launch, openGame, writeJson, shotPath, fileHash } from './m1-lib.mjs';

const WIN_OPS = [
  { tick: 5, op: 'build', pad: 0, kind: 'archer' },
  { tick: 6, op: 'build', pad: 1, kind: 'guard' },
  { tick: 8, op: 'build', pad: 2, kind: 'bombard' },
  { tick: 310, op: 'upgrade', pad: 0 },
  { tick: 340, op: 'call' },
  { tick: 500, op: 'sell', pad: 2 },
  { tick: 700, op: 'auto', on: true },
];

async function shot(page, name) {
  const file = shotPath(name);
  await page.screenshot({ path: file });
  return { name, ...fileHash(file) };
}

async function main() {
  build();
  const browser = await launch();
  const report = { shots: [] };
  try {
    const slots = await openGame(browser, { width: 1280, height: 800 });
    report.slots = await slots.page.evaluate(() => {
      const mk = (stars, savedAt, seq) => JSON.stringify({ v: 1, seq, stars: { '1': stars, '2': 0, '3': 0 }, unlocked: stars ? 2 : 1, muted: false, lastPlayedLevel: 1, savedAt });
      localStorage.clear();
      localStorage.setItem('sanguo-beacon.progress', mk(1, 1, 1));
      localStorage.setItem('sanguo-beacon.progress.tmp', mk(3, 3, 4));
      const newestSeq = __cw.loadProgress().stars['1'];
      localStorage.clear();
      localStorage.setItem('sanguo-beacon.progress', mk(1, 1, 0));
      localStorage.setItem('sanguo-beacon.progress.tmp', mk(3, 8, 0));
      const newestTime = __cw.loadProgress().stars['1'];
      localStorage.clear();
      localStorage.setItem('sanguo-beacon.progress', '{bad');
      localStorage.setItem('sanguo-beacon.progress.bak', mk(1, 1, 1));
      localStorage.setItem('sanguo-beacon.progress.tmp', mk(3, 9, 2));
      const corruptMain = __cw.loadProgress().stars['1'];
      localStorage.clear();
      const v2 = JSON.stringify({ v: 2, stars: { '1': 3, '2': 3, '3': 2 }, unlocked: 3, muted: false, lastPlayedLevel: 3, savedAt: 9 });
      localStorage.setItem('sanguo-beacon.progress', v2);
      const loaded = __cw.loadProgress();
      __cw.saveProgress({ v: 1, stars: { '1': 1, '2': 0, '3': 0 }, unlocked: 1, muted: false, lastPlayedLevel: 1, savedAt: 1 });
      const main = localStorage.getItem('sanguo-beacon.progress');
      const parked = !!localStorage.getItem('sanguo-beacon.progress.v2');
      localStorage.clear();
      localStorage.setItem('sanguo-beacon.progress', '{bad');
      localStorage.setItem('sanguo-beacon.progress.bak', 'nope');
      localStorage.setItem('sanguo-beacon.progress.tmp', '{"v":1,"stars":1}');
      const toast = document.getElementById('shell-toast');
      if (toast) toast.hidden = true;
      const wiped = __cw.loadProgress();
      const allCorrupt = wiped.stars['1'] === 0 && !!toast && !toast.hidden && (toast.textContent || '').includes('三份存档都已损坏');
      return { newestSeq, newestTime, corruptMain, loadedStars: loaded.stars['1'], keptV2: !!(main && main.includes('"v":2')), parked, allCorrupt };
    });
    await slots.context.close();
    const win = await openGame(browser, { width: 1280, height: 800 });
    const saved = await win.page.evaluate(async (ops) => {
      __cw.startLevel(1, { ops });
      __cw.runTicks(20000);
      const raw = localStorage.getItem('sanguo-beacon.progress');
      const keys = raw ? Object.keys(JSON.parse(raw)).sort() : [];
      return {
        result: __cw.G.result,
        shell: document.getElementById('shell-result') && !document.getElementById('shell-result').hidden,
        title: document.getElementById('result-title') && document.getElementById('result-title').textContent,
        raw,
        keys,
        nextDisabled: document.getElementById('btn-next').disabled,
      };
    }, WIN_OPS);
    report.win = saved;
    report.shots.push(await shot(win.page, 'settle-win-1280x800.png'));
    await win.page.reload({ waitUntil: 'load' });
    await win.page.waitForFunction(() => window.__cw && document.getElementById('btn-start'));
    report.afterRefresh = await win.page.evaluate(() => {
      const p = __cw.loadProgress();
      return { stars: p.stars, unlocked: p.unlocked, onTitle: !document.getElementById('shell-title').hidden };
    });
    await win.page.evaluate(() => {
      const p = __cw.loadProgress();
      p.muted = !p.muted;
      p.savedAt = 1;
      __cw.saveProgress(p);
      localStorage.setItem('sanguo-beacon.progress', '{not json');
    });
    await win.page.reload({ waitUntil: 'load' });
    await win.page.waitForFunction(() => window.__cw);
    report.fromBak = await win.page.evaluate(() => __cw.loadProgress());
    const kept = await win.page.evaluate(() => {
      __cw.startLevel(1, { ops: [] });
      __cw.runTicks(20000);
      return { result: __cw.G.result.result, stars: __cw.loadProgress().stars['1'], unlocked: __cw.loadProgress().unlocked };
    });
    report.defeatKeepsStars = kept;
    await win.context.close();
    const lose = await openGame(browser, { width: 390, height: 844 });
    const lost = await lose.page.evaluate(() => {
      localStorage.clear();
      __cw.startLevel(1, { ops: [] });
      __cw.runTicks(20000);
      return {
        result: __cw.G.result,
        title: document.getElementById('result-title').textContent,
        nextDisabled: document.getElementById('btn-next').disabled,
        stars: JSON.parse(localStorage.getItem('sanguo-beacon.progress')).stars,
      };
    });
    report.lose = lost;
    report.shots.push(await shot(lose.page, 'settle-lose-390x844.png'));
    await lose.context.close();

    const boom = await openGame(browser);
    const thrown = await boom.page.evaluate(() => {
      const errors = [];
      window.addEventListener('error', e => errors.push(String(e.message)));
      Storage.prototype.setItem = function () { throw new Error('quota'); };
      try {
        __cw.startLevel(1, { ops: [] });
        __cw.runTicks(20000);
      } catch (err) {
        errors.push('threw ' + err);
      }
      return {
        errors,
        title: document.getElementById('result-title') && document.getElementById('result-title').textContent,
        toast: document.getElementById('shell-toast') && !document.getElementById('shell-toast').hidden && document.getElementById('shell-toast').textContent,
        finished: __cw.G.finished,
      };
    });
    report.thrown = thrown;
    await boom.context.close();
  } finally {
    await browser.close();
  }
  const winOk = report.win.result && report.win.result.result === 'win' && report.win.result.stars === 2
    && report.win.shell && report.win.title === '胜利' && !report.win.nextDisabled
    && report.win.keys.join() === 'lastPlayedLevel,muted,savedAt,seq,stars,sum,unlocked,v'
    && !JSON.stringify(report.win.raw).includes('托管');
  const refreshOk = report.afterRefresh.stars['1'] === 2 && report.afterRefresh.unlocked === 2 && report.afterRefresh.onTitle;
  const bakOk = report.fromBak.stars['1'] === 2 && report.fromBak.unlocked === 2;
  const loseOk = report.lose.result.result === 'lose' && report.lose.result.stars === 0 && report.lose.title === '失败'
    && report.lose.nextDisabled && report.lose.stars['1'] === 0
    && report.defeatKeepsStars.result === 'lose' && report.defeatKeepsStars.stars === 2 && report.defeatKeepsStars.unlocked === 2;
  const throwOk = report.thrown.finished && report.thrown.title === '失败' && report.thrown.toast === '进度可能无法保存' && report.thrown.errors.length === 0;
  const slotsOk = report.slots.newestSeq === 3 && report.slots.newestTime === 3 && report.slots.corruptMain === 3 && report.slots.keptV2 && report.slots.parked && report.slots.allCorrupt;
  report.ok = winOk && refreshOk && bakOk && loseOk && throwOk && slotsOk;
  writeJson('save.json', report);
  console.log({ winOk, refreshOk, bakOk, loseOk, throwOk });
  if (!report.ok) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
