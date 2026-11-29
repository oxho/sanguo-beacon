interface LevelDef {
  id: number;
  name: string;
  biome: string;
  seed: number;
  gold: number;
  lives: number;
  waves: number;
  boss: string;
}
interface Progress {
  v: number;
  seq?: number;
  sum?: string;
  stars: { '1': number; '2': number; '3': number };
  unlocked: number;
  muted: boolean;
  lastPlayedLevel: number;
  savedAt: number;
}
interface ResumeFlag {
  reason: string;
  level: number;
}
declare const G: {
  B: { flames?: unknown[]; group: unknown } | null;
  towers: { clearModel(keep: boolean): void }[];
  mons: unknown[];
  men: unknown[];
  arrows: unknown[];
  shells: unknown[];
  stuck: unknown[];
  campaign: LevelDef | null;
  mode: string;
  paused: boolean;
  finished: boolean;
  press: number;
  level: number;
  logicTick: number;
  waveStats: { wave: number; leaks: number; kills: number; gold: number; lives: number }[];
  replayOps: { tick: number; op?: string; pad?: number; kind?: string; on?: boolean }[] | null;
  pendingOps: { tick: number; op?: string; pad?: number; kind?: string; on?: boolean }[] | null;
  record: { tick: number; op?: string; pad?: number; kind?: string; on?: boolean }[] | null;
  opLog: unknown[];
  renderAlpha: number | null;
  saveWarn: string;
  result: { result: string; stars: number; lives: number; gold: number; id: number } | null;
  speed: number;
  lives: number;
  gold: number;
  k: number;
};
declare const UI: { setManual(on: boolean): void; closeMenu(): void; goldShown: number; msg: { text: string } | null };
declare const AU: { muted: boolean; setMuted(on: boolean): void };
declare const R: { scene: { add(obj: unknown): void } };
declare const BIOMES: { key: string }[];
declare const BIOME: { start: number };
declare const LT: { emitters: unknown[] };
declare function buildBoard(seed: number, index: number): { flames?: unknown[]; group: unknown };
declare function disposeBoard(board: { group: unknown }): void;
declare function activateBoard(board: { group: unknown }, lit: boolean): void;
declare function beginBattle(first: boolean): void;
declare function resetLevelState(): void;
declare function resetLogicClock(): void;
declare function clearCtxRec(): void;
declare function resetCombatRng(seed: number): void;
declare function resetFxRng(seed: number): void;
declare function clearFX(): void;
declare function removeFlame(flame: unknown): void;
declare function pushWaveStat(): void;
