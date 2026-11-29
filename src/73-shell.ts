let aboutBack: 'title' | 'levels' = 'title';

function shellEl(): HTMLElement {
  const el = document.getElementById('shell');
  if (!el) throw new Error('missing #shell');
  return el;
}
function showOnly(id: string): void {
  for (const name of ['shell-title', 'shell-levels', 'shell-result', 'shell-about']) {
    const node = document.getElementById(name);
    if (node) node.hidden = name !== id;
  }
  shellEl().hidden = false;
}
function hideShell(): void {
  shellEl().hidden = true;
}
function showTitle(): void {
  showOnly('shell-title');
}
function showAbout(back: 'title' | 'levels'): void {
  aboutBack = back;
  showOnly('shell-about');
}
function showInterrupt(text: string): void {
  const node = document.getElementById('shell-interrupt');
  const label = document.getElementById('shell-interrupt-text');
  const retry = document.getElementById('btn-context-retry');
  if (label) label.textContent = text;
  else if (node) node.textContent = text;
  if (retry) retry.hidden = true;
  if (node) node.hidden = false;
}
function showContextRetry(): void {
  const node = document.getElementById('shell-interrupt');
  const label = document.getElementById('shell-interrupt-text');
  const retry = document.getElementById('btn-context-retry');
  if (label) label.textContent = '图形设备不稳定，请关闭其他页面后';
  if (retry) retry.hidden = false;
  if (node) node.hidden = false;
}
function starText(n: number): string {
  if (n <= 0) return '无星';
  return '★'.repeat(n) + '☆'.repeat(3 - n);
}
function showLevelSelect(highlight?: number, notice?: string): void {
  const prog = loadProgress();
  const list = document.getElementById('level-list');
  const note = document.getElementById('shell-notice');
  if (note) {
    note.hidden = !notice;
    note.textContent = notice || '';
  }
  if (list) {
    list.textContent = '';
    for (const level of LEVELS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-btn' + (highlight === level.id ? ' is-hi' : '');
      btn.dataset.level = String(level.id);
      const locked = level.id > prog.unlocked;
      btn.disabled = locked;
      const stars = prog.stars[String(level.id) as '1' | '2' | '3'];
      btn.textContent = locked
        ? '第' + level.id + '关 ' + level.name + '（锁定）'
        : '第' + level.id + '关 ' + level.name + '  ' + starText(stars);
      btn.addEventListener('click', () => { if (!btn.disabled) startCampaignLevel(level.id); });
      list.appendChild(btn);
    }
  }
  showOnly('shell-levels');
}
function showSettlement(runStars: number, progress: Progress): void {
  if (!G.campaign || !G.result) return;
  const title = document.getElementById('result-title');
  const body = document.getElementById('result-body');
  const next = document.getElementById('btn-next');
  const id = G.campaign.id;
  const won = G.result.result === 'win';
  if (title) title.textContent = won ? '胜利' : '失败';
  if (body) {
    body.textContent = G.campaign.name + '  烽火值 ' + G.result.lives + '  本局' + starText(runStars)
      + '  最高' + starText(progress.stars[String(id) as '1' | '2' | '3']);
  }
  if (next instanceof HTMLButtonElement) {
    const locked = id >= 3 || progress.unlocked < id + 1;
    next.disabled = locked;
  }
  showOnly('shell-result');
}
function initShell(): void {
  const license = document.getElementById('about-license');
  if (license && !license.textContent) {
    license.textContent = [
      'MIT License',
      '',
      'Copyright (c) 2026 kevintngo',
      'Copyright (c) 2026 oxho',
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction, including without limitation the rights',
      'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
      'copies of the Software, and to permit persons to whom the Software is',
      'furnished to do so, subject to the following conditions:',
      '',
      'The above copyright notice and this permission notice shall be included in all',
      'copies or substantial portions of the Software.',
      '',
      'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
      'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
      'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
      'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
      'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
      'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
      'SOFTWARE.',
      '',
      'three.js r170',
      '',
      'The MIT License',
      '',
      'Copyright (c) 2010-2024 three.js authors',
      '',
      'Permission is hereby granted, free of charge, to any person obtaining a copy',
      'of this software and associated documentation files (the "Software"), to deal',
      'in the Software without restriction, including without limitation the rights',
      'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
      'copies of the Software, and to permit persons to whom the Software is',
      'furnished to do so, subject to the following conditions:',
      '',
      'The above copyright notice and this permission notice shall be included in all',
      'copies or substantial portions of the Software.',
      '',
      'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
      'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
      'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
      'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
      'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
      'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
      'SOFTWARE.',
    ].join('\n');
  }
  document.getElementById('btn-start')?.addEventListener('click', () => showLevelSelect());
  document.getElementById('btn-about')?.addEventListener('click', () => showAbout('title'));
  document.getElementById('btn-levels-about')?.addEventListener('click', () => showAbout('levels'));
  document.getElementById('btn-about-back')?.addEventListener('click', () => {
    if (aboutBack === 'levels') showLevelSelect();
    else showTitle();
  });
  document.getElementById('btn-retry')?.addEventListener('click', () => { if (G.campaign) startCampaignLevel(G.campaign.id); });
  document.getElementById('btn-next')?.addEventListener('click', () => {
    const btn = document.getElementById('btn-next');
    if (btn instanceof HTMLButtonElement && btn.disabled) return;
    if (G.campaign && G.campaign.id < 3) startCampaignLevel(G.campaign.id + 1);
  });
  document.getElementById('btn-back')?.addEventListener('click', () => showLevelSelect(G.campaign ? G.campaign.id : undefined));
  document.getElementById('btn-context-retry')?.addEventListener('click', () => {
    try { sessionStorage.removeItem('sanguo-beacon.ctxloss'); } catch { /* reload anyway */ }
    location.reload();
  });
}
