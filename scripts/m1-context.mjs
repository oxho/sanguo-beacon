/**
 * A21: earn a star, enter a battle, lose the WebGL context, expect a reload into level select.
 *   node scripts/m1-context.mjs
 */
import { pathToFileURL } from 'node:url';
import { build, launch, openGame, writeJson, shotPath, fileHash, DIST } from './m1-lib.mjs';

const WIN_OPS = [
  { tick: 5, op: 'build', pad: 0, kind: 'archer' },
  { tick: 6, op: 'build', pad: 1, kind: 'guard' },
  { tick: 8, op: 'build', pad: 2, kind: 'bombard' },
  { tick: 310, op: 'upgrade', pad: 0 },
  { tick: 340, op: 'call' },
  { tick: 500, op: 'sell', pad: 2 },
  { tick: 700, op: 'auto', on: true },
];

async function main() {
  build();
  const browser = await launch();
  const report = { shots: [] };
  try {
    for (const size of [{ w: 1280, h: 800, name: '1280x800' }, { w: 390, h: 844, name: '390x844' }]) {
      const opened = await openGame(browser, { width: size.w, height: size.h });
      const { page } = opened;
      await page.evaluate((ops) => {
        localStorage.clear();
        sessionStorage.clear();
        __cw.startLevel(1, { ops });
        __cw.runTicks(20000);
      }, WIN_OPS);
      const before = await page.evaluate(() => JSON.parse(localStorage.getItem('sanguo-beacon.progress')).stars['1']);
      const mid = await page.evaluate(() => {
        __cw.startLevel(2);
        __cw.runTicks(30);
        return { mode: __cw.G.mode, level: __cw.G.campaign && __cw.G.campaign.id, tick: __cw.G.logicTick, gold: __cw.G.gold };
      });
      const reloaded = page.waitForNavigation({ waitUntil: 'load', timeout: 15000 }).catch(() => null);
      await page.evaluate(() => {
        const gl = __cw.R.renderer.getContext();
        const ext = gl.getExtension('WEBGL_lose_context');
        ext.loseContext();
      });
      await reloaded;
      await page.waitForFunction(() => document.getElementById('shell-notice') && !document.getElementById('shell-levels').hidden);
      const after = await page.evaluate(() => {
        const note = document.getElementById('shell-notice');
        const hi = document.querySelector('.level-btn.is-hi');
        const prog = __cw.loadProgress();
        return {
          note: note.textContent,
          hi: hi && hi.dataset.level,
          hiText: hi && hi.textContent,
          mode: __cw.G.mode,
          phase: __cw.G.phase,
          hasBoard: !!__cw.G.B,
          tick: __cw.G.logicTick,
          stars: prog.stars,
          unlocked: prog.unlocked,
          resumeLeft: sessionStorage.getItem('sanguo-beacon.resume'),
        };
      });
      const file = shotPath('context-' + size.name + '.png');
      await page.screenshot({ path: file });
      const ignored = opened.errors.filter(e => /context lost/i.test(e));
      const unexpected = opened.errors.filter(e => !/context lost/i.test(e));
      await page.waitForTimeout(1800);
      const cleared = await page.evaluate(() => ({
        storage: sessionStorage.getItem('sanguo-beacon.ctxloss'),
        name: window.name,
      }));
      report[size.name] = { before, mid, after, unexpected, ignored, cleared, shot: { name: 'context-' + size.name + '.png', ...fileHash(file) } };
      await opened.context.close();
    }
    const looped = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let loads = 0;
    await looped.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, opts) {
        const gl = orig.call(this, type, opts);
        if (gl && /webgl/.test(String(type)) && !this.__loseHook) {
          this.__loseHook = 1;
          setTimeout(() => { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }, 800);
        }
        return gl;
      };
    });
    const loopPage = await looped.newPage();
    loopPage.on('load', () => { loads += 1; });
    await loopPage.goto(pathToFileURL(DIST).href);
    await loopPage.waitForFunction(() => {
      const btn = document.getElementById('btn-context-retry');
      return !!(btn && !btn.hidden && (btn.textContent || '').includes('点此重试'));
    }, null, { timeout: 20000 });
    await loopPage.waitForTimeout(3000);
    report.limit = await loopPage.evaluate((n) => {
      const btn = document.getElementById('btn-context-retry');
      return { loads: n, text: btn ? btn.textContent : '', hidden: btn ? btn.hidden : true };
    }, loads);
    report.limit.loads = loads;
    await looped.close();

    const blocked = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let blockedLoads = 0;
    await blocked.addInitScript(() => {
      const deny = () => { throw new DOMException('disabled', 'SecurityError'); };
      const ss = window.sessionStorage;
      ss.getItem = deny;
      ss.setItem = deny;
      ss.removeItem = deny;
      ss.clear = deny;
      ss.key = deny;
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, opts) {
        const gl = orig.call(this, type, opts);
        if (gl && /webgl/.test(String(type)) && !this.__loseHook) {
          this.__loseHook = 1;
          setTimeout(() => { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }, 800);
        }
        return gl;
      };
    });
    const blockedPage = await blocked.newPage();
    blockedPage.on('load', () => { blockedLoads += 1; });
    await blockedPage.goto(pathToFileURL(DIST).href);
    await blockedPage.waitForFunction(() => {
      const btn = document.getElementById('btn-context-retry');
      return !!(btn && !btn.hidden && (btn.textContent || '').includes('点此重试'));
    }, null, { timeout: 20000 });
    await blockedPage.waitForTimeout(2500);
    report.storageBlocked = await blockedPage.evaluate((n) => {
      const btn = document.getElementById('btn-context-retry');
      return {
        loads: n,
        text: btn ? btn.textContent : '',
        hidden: btn ? btn.hidden : true,
        name: window.name,
      };
    }, blockedLoads);
    report.storageBlocked.loads = blockedLoads;
    await blocked.close();
  } finally {
    await browser.close();
  }
  const ok = ['1280x800', '390x844'].every(name => {
    const row = report[name];
    return row.before === 2 && row.mid.level === 2 && row.mid.tick === 30
      && row.after.note === '上次战斗已中断，可从头再打'
      && row.after.hi === '2'
      && row.after.mode === 'shell'
      && row.after.hasBoard === false
      && row.after.tick === 0
      && row.after.stars['1'] === 2
      && row.after.unlocked === 2
      && row.after.resumeLeft === null
      && row.unexpected.length === 0;
  }) && ['1280x800', '390x844'].every(name => report[name].cleared && report[name].cleared.storage == null && String(report[name].cleared.name || '').indexOf('sanguo-beacon.ctxloss:') !== 0)
    && report.limit && report.limit.loads === 2 && report.limit.hidden === false && String(report.limit.text).includes('点此重试')
    && report.storageBlocked && report.storageBlocked.loads === 2 && report.storageBlocked.hidden === false
    && String(report.storageBlocked.text).includes('点此重试')
    && String(report.storageBlocked.name || '').indexOf('sanguo-beacon.ctxloss:2') === 0;
  report.ok = ok;
  writeJson('context.json', report);
  console.log(JSON.stringify(report, null, 2).slice(0, 2500));
  if (!ok) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
