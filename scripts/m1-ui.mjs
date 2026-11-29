/**
 * Chinese shell screenshots and a missing-glyph check.
 *   node scripts/m1-ui.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { build, launch, openGame, writeJson, OUT } from './m1-lib.mjs';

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
  const file = path.join(OUT, name);
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: file });
  return path.relative(process.cwd(), file);
}

async function main() {
  build();
  const browser = await launch();
  const report = { shots: [], sizes: {} };
  try {
    for (const size of [{ w: 1280, h: 800, tag: '1280x800' }, { w: 390, h: 844, tag: '390x844' }]) {
      const opened = await openGame(browser, { width: size.w, height: size.h });
      const { page } = opened;
      const requests = [];
      page.on('request', req => { if (!req.url().startsWith('file:')) requests.push(req.url()); });
      await page.evaluate(() => { localStorage.clear(); });
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('#btn-start');
      const glyph = await page.evaluate(() => {
        const h1 = document.querySelector('#shell h1');
        const font = getComputedStyle(h1).font;
        const c = document.createElement('canvas').getContext('2d');
        c.font = font;
        const han = c.measureText('汉').width;
        const missing = c.measureText('\uFFFD').width;
        const latin = c.measureText('M').width;
        c.font = '48px "Noto Sans CJK SC","Noto Sans SC","WenQuanYi Micro Hei",sans-serif';
        c.fillStyle = '#fff';
        c.fillText('汉', 0, 48);
        const data = c.getImageData(0, 0, 48, 48).data;
        let ink = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0 && data[i - 1] > 16) ink++;
        const box = h1.getBoundingClientRect();
        const btn = document.getElementById('btn-start').getBoundingClientRect();
        return { font, han, missing, latin, ink, title: h1.textContent, btnW: btn.width, btnH: btn.height, boxW: box.width };
      });
      await page.click('#btn-start');
      await page.waitForSelector('.level-btn');
      const levels = await page.evaluate(() => ({
        text: [...document.querySelectorAll('.level-btn')].map(b => ({ t: b.textContent, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height, disabled: b.disabled })),
      }));
      report.shots.push(await shot(page, 'levels-' + size.tag + '.png'));
      await page.click('#btn-levels-about');
      const about = await page.evaluate(() => ({
        text: document.getElementById('shell-about').innerText,
        href: document.querySelector('#shell-about a').href,
      }));
      report.shots.push(await shot(page, 'about-' + size.tag + '.png'));
      await page.evaluate(ops => { __cw.startLevel(1, { ops }); __cw.runTicks(20000); }, WIN_OPS);
      report.shots.push(await shot(page, 'settle-' + size.tag + '.png'));
      report.sizes[size.tag] = { glyph, levels, about, requests, errors: opened.errors };
      await opened.context.close();
    }
  } finally {
    await browser.close();
  }
  const ok = ['1280x800', '390x844'].every(tag => {
    const row = report.sizes[tag];
    const g = row.glyph;
    const buttonsOk = g.btnH >= 44 && g.btnW >= 44 && row.levels.text.every(b => b.h >= 44 && b.w >= 44);
    const hanOk = g.han > g.latin * 0.8 && g.ink > 20 && g.title === '三国烽火';
    const aboutOk = row.about.text.includes('基于') && row.about.text.includes('kevintngo/cinderwatch') && row.about.text.includes('MIT') && row.about.text.includes('three.js r170') && row.about.href.includes('https://github.com/kevintngo/cinderwatch');
    const locked = row.levels.text[1].disabled && row.levels.text[2].disabled && !row.levels.text[0].disabled;
    return buttonsOk && hanOk && aboutOk && locked && row.requests.length === 0 && row.errors.length === 0;
  });
  report.ok = ok;
  writeJson('ui.json', report);
  console.log(JSON.stringify({ ok, sizes: report.sizes }, null, 2).slice(0, 3000));
  if (!ok) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
