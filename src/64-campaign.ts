const LEVELS: LevelDef[] = [
  { id: 1, name: '虎牢关', biome: 'ashen', seed: 1101, gold: 300, lives: 20, waves: 5, boss: 'giant' },
  { id: 2, name: '辽东雪原', biome: 'frost', seed: 2202, gold: 380, lives: 20, waves: 5, boss: 'jotun' },
  { id: 3, name: '南中瘴泽', biome: 'fen', seed: 3303, gold: 460, lives: 20, waves: 5, boss: 'queen' },
];
const SAVE_KEY = 'sanguo-beacon.progress';
const SAVE_TMP = 'sanguo-beacon.progress.tmp';
const SAVE_BAK = 'sanguo-beacon.progress.bak';
const RESUME_KEY = 'sanguo-beacon.resume';

function defaultProgress(): Progress {
  return { v: 1, stars: { '1': 0, '2': 0, '3': 0 }, unlocked: 1, muted: false, lastPlayedLevel: 1, savedAt: 0 };
}
function starNum(value: unknown): number | null {
  return value === 0 || value === 1 || value === 2 || value === 3 ? value : null;
}
function validProgress(value: unknown): value is Progress {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (o.v !== 1) return false;
  if (!o.stars || typeof o.stars !== 'object') return false;
  const stars = o.stars as Record<string, unknown>;
  if (starNum(stars['1']) === null || starNum(stars['2']) === null || starNum(stars['3']) === null) return false;
  if (o.unlocked !== 1 && o.unlocked !== 2 && o.unlocked !== 3) return false;
  if (typeof o.muted !== 'boolean') return false;
  if (o.lastPlayedLevel !== 1 && o.lastPlayedLevel !== 2 && o.lastPlayedLevel !== 3) return false;
  if (typeof o.savedAt !== 'number' || !Number.isFinite(o.savedAt)) return false;
  return true;
}
function packProgress(p: Progress): string {
  return JSON.stringify({
    v: 1,
    stars: { '1': p.stars['1'], '2': p.stars['2'], '3': p.stars['3'] },
    unlocked: p.unlocked,
    muted: p.muted,
    lastPlayedLevel: p.lastPlayedLevel,
    savedAt: p.savedAt,
  });
}
function noteSaveFailed(): void {
  G.saveWarn = '进度可能无法保存';
  const toast = document.getElementById('shell-toast');
  if (toast) {
    toast.textContent = '进度可能无法保存';
    toast.hidden = false;
  }
}
function readStored(key: string): unknown {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  return JSON.parse(raw) as unknown;
}
function loadProgress(): Progress {
  try {
    for (const key of [SAVE_KEY, SAVE_BAK, SAVE_TMP]) {
      let parsed: unknown = null;
      try { parsed = readStored(key); } catch { parsed = null; }
      if (validProgress(parsed)) {
        return {
          v: 1,
          stars: { '1': parsed.stars['1'], '2': parsed.stars['2'], '3': parsed.stars['3'] },
          unlocked: parsed.unlocked,
          muted: parsed.muted,
          lastPlayedLevel: parsed.lastPlayedLevel,
          savedAt: parsed.savedAt,
        };
      }
    }
  } catch {
    noteSaveFailed();
  }
  return defaultProgress();
}
function saveProgress(p: Progress): void {
  try {
    const text = packProgress(p);
    const prev = localStorage.getItem(SAVE_KEY);
    localStorage.setItem(SAVE_TMP, text);
    localStorage.setItem(SAVE_KEY, text);
    if (prev) {
      try {
        const old = JSON.parse(prev) as unknown;
        if (validProgress(old)) localStorage.setItem(SAVE_BAK, packProgress(old));
      } catch { /* previous primary was not a usable snapshot */ }
    }
  } catch {
    noteSaveFailed();
  }
}
function saveMuted(muted: boolean): void {
  const p = loadProgress();
  p.muted = muted;
  p.savedAt = Date.now();
  saveProgress(p);
}
function starsFor(lives: number): number {
  if (lives >= 20) return 3;
  if (lives >= 10) return 2;
  if (lives >= 1) return 1;
  return 0;
}
function takeResumeFlag(): ResumeFlag | null {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    sessionStorage.removeItem(RESUME_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Partial<ResumeFlag>;
    if (!o || o.reason !== 'contextlost') return null;
    const level = o.level === 2 || o.level === 3 ? o.level : 1;
    return { reason: 'contextlost', level };
  } catch {
    return null;
  }
}
function clearBattle(): void {
  if (G.B && G.B.flames) for (const flame of G.B.flames) removeFlame(flame);
  for (const tower of G.towers) tower.clearModel(false);
  G.towers.length = 0;
  G.mons.length = 0;
  G.men.length = 0;
  G.arrows.length = 0;
  G.shells.length = 0;
  G.stuck.length = 0;
  for (let i = 0; i < LT.emitters.length; i++) LT.emitters[i] = null;
  clearFX();
  if (G.B) { disposeBoard(G.B); G.B = null; }
}
function startCampaignLevel(id: number, opt?: { seed?: number; fxSeed?: number; ops?: { tick: number }[] }): void {
  const level = LEVELS[id - 1];
  if (!level) return;
  const seed = opt && opt.seed !== undefined ? opt.seed : level.seed;
  const fxSeed = opt && opt.fxSeed !== undefined ? opt.fxSeed : seed;
  clearBattle();
  resetCombatRng(seed);
  resetFxRng(fxSeed >>> 0);
  const biome = BIOMES.findIndex(b => b.key === level.biome);
  BIOME.start = biome < 0 ? 0 : biome;
  G.campaign = level;
  G.mode = 'battle';
  G.paused = false;
  G.finished = false;
  G.press = 1;
  G.level = id - 1;
  G.logicTick = 0;
  G.waveStats = [];
  G.replayOps = opt && opt.ops ? opt.ops.slice().sort((a, b) => a.tick - b.tick) : null;
  G.opLog = [];
  G.result = null;
  G.speed = 1;
  UI.setManual(true);
  UI.closeMenu();
  const board = buildBoard(seed, 0);
  G.B = board;
  R.scene.add(board.group);
  activateBoard(board, true);
  beginBattle(true);
  hideShell();
}
function finishCampaign(result: 'win' | 'lose'): void {
  if (G.finished || !G.campaign) return;
  G.finished = true;
  G.paused = true;
  UI.msg = null;
  pushWaveStat();
  const id = G.campaign.id;
  const lives = G.lives;
  const got = result === 'win' ? starsFor(lives) : 0;
  const prog = loadProgress();
  if (result === 'win') {
    const key = String(id) as '1' | '2' | '3';
    prog.stars[key] = Math.max(prog.stars[key], got);
    if (id < 3) prog.unlocked = Math.max(prog.unlocked, id + 1) as 1 | 2 | 3;
  }
  prog.lastPlayedLevel = id as 1 | 2 | 3;
  prog.savedAt = Date.now();
  prog.muted = !!AU.muted;
  saveProgress(prog);
  G.result = { result, stars: got, lives, gold: G.gold, id };
  showSettlement(got, prog);
}
