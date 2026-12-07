import type { BranchId, Difficulty, TowerId } from '../config/types';
import { TOWERS, TOWER_ORDER } from '../config/towers';
import { RESEARCH_BY_ID } from '../config/research';

export const SAVE_KEY = 'tidefront.save.v1';
export const SAVE_VERSION = 3;

export interface TowerSnapshot {
  slot: number;
  tower: TowerId;
  level: number;
  branch: BranchId | null;
  priority: TargetPriority;
  invested: number;
}

export type TargetPriority = 'first' | 'last' | 'strong' | 'fast' | 'air' | 'shield';

export interface CampaignSnapshot {
  difficulty: Difficulty;
  wave: number;
  baseHp: number;
  supply: number;
  towers: TowerSnapshot[];
  perks: string[];
  rerolls: number;
  endless: boolean;
  elapsed: number;
  hpScaleBonus: number;
  savedAt: number;
}

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  quality: 'low' | 'medium' | 'high';
  damageNumbers: boolean;
  screenShake: boolean;
  fxIntensity: number;
}

export interface SaveData {
  version: number;
  research: Record<string, number>;
  researchPoints: number;
  stats: {
    bestWave: number;
    endlessBest: number;
    clears: number;
    hardClears: number;
    totalKills: number;
    totalRuns: number;
  };
  settings: Settings;
  campaign: CampaignSnapshot | null;
  unlockedEndless: boolean;
  seenTutorial: boolean;
  playerName: string;
}

const DEFAULT_SETTINGS: Settings = {
  master: 0.85,
  music: 0.42,
  sfx: 0.9,
  quality: 'high',
  damageNumbers: true,
  screenShake: true,
  fxIntensity: 1,
};

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    research: {},
    researchPoints: 0,
    stats: { bestWave: 0, endlessBest: 0, clears: 0, hardClears: 0, totalKills: 0, totalRuns: 0 },
    settings: { ...DEFAULT_SETTINGS },
    campaign: null,
    unlockedEndless: false,
    seenTutorial: false,
    playerName: '指挥官',
  };
}

function num(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  return Math.min(max, Math.max(min, n));
}

export function loadSave(): SaveData {
  const base = defaultSave();
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    return base;
  }
  if (!raw) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn('[save] corrupted save, resetting');
    try {
      localStorage.setItem(SAVE_KEY + '.broken', raw);
    } catch {
      /* ignore */
    }
    return base;
  }
  if (typeof parsed !== 'object' || parsed === null) return base;
  const p = parsed as Partial<SaveData> & { version?: number };

  // --- migrate / sanitize ---
  const out = defaultSave();
  out.version = SAVE_VERSION;

  if (p.research && typeof p.research === 'object') {
    for (const [k, v] of Object.entries(p.research)) {
      const node = RESEARCH_BY_ID.get(k);
      if (!node) continue;
      const lvl = Math.floor(num(v, 0, 0, node.maxLevel));
      if (lvl > 0) out.research[k] = lvl;
    }
  }
  out.researchPoints = Math.floor(num(p.researchPoints, 0, 0, 999999));
  if (p.stats && typeof p.stats === 'object') {
    const s = p.stats as SaveData['stats'];
    out.stats = {
      bestWave: Math.floor(num(s.bestWave, 0, 0, 999)),
      endlessBest: Math.floor(num(s.endlessBest, 0, 0, 9999)),
      clears: Math.floor(num(s.clears, 0, 0, 9999)),
      hardClears: Math.floor(num(s.hardClears, 0, 0, 9999)),
      totalKills: Math.floor(num(s.totalKills, 0, 0, 9999999)),
      totalRuns: Math.floor(num(s.totalRuns, 0, 0, 99999)),
    };
  }
  if (p.settings && typeof p.settings === 'object') {
    const s = p.settings as Partial<Settings>;
    out.settings = {
      master: num(s.master, DEFAULT_SETTINGS.master, 0, 1),
      music: num(s.music, DEFAULT_SETTINGS.music, 0, 1),
      sfx: num(s.sfx, DEFAULT_SETTINGS.sfx, 0, 1),
      quality: s.quality === 'low' || s.quality === 'medium' || s.quality === 'high' ? s.quality : 'high',
      damageNumbers: typeof s.damageNumbers === 'boolean' ? s.damageNumbers : true,
      screenShake: typeof s.screenShake === 'boolean' ? s.screenShake : true,
      fxIntensity: num(s.fxIntensity, 1, 0.3, 1.4),
    };
  }
  out.unlockedEndless = !!p.unlockedEndless;
  out.seenTutorial = !!p.seenTutorial;
  out.playerName = typeof p.playerName === 'string' ? p.playerName.slice(0, 16) : '指挥官';

  // campaign snapshot validation
  const c = p.campaign as CampaignSnapshot | null | undefined;
  if (c && typeof c === 'object') {
    const towers = Array.isArray(c.towers)
      ? c.towers
          .filter(
            (t) =>
              t &&
              typeof t.slot === 'number' &&
              t.slot >= 0 &&
              t.slot < 18 &&
              typeof t.tower === 'string' &&
              TOWER_ORDER.includes(t.tower as TowerId) &&
              TOWERS[t.tower as TowerId]
          )
          .map((t) => ({
            slot: Math.floor(num(t.slot, 0, 0, 17)),
            tower: t.tower as TowerId,
            level: Math.floor(num(t.level, 1, 1, 5)),
            branch: t.branch === 'A' || t.branch === 'B' ? t.branch : null,
            priority: (['first', 'last', 'strong', 'fast', 'air', 'shield'] as TargetPriority[]).includes(t.priority)
              ? t.priority
              : 'first',
            invested: Math.max(0, num(t.invested, 0, 0, 99999)),
          }))
      : [];
    const wave = Math.floor(num(c.wave, 1, 1, 20));
    out.campaign = {
      difficulty: c.difficulty === 'hard' ? 'hard' : 'normal',
      wave,
      baseHp: Math.floor(num(c.baseHp, 20, 0, 200)),
      supply: Math.floor(num(c.supply, 0, 0, 999999)),
      towers,
      perks: Array.isArray(c.perks) ? c.perks.filter((x) => typeof x === 'string').slice(0, 20) : [],
      rerolls: Math.floor(num(c.rerolls, 0, 0, 5)),
      endless: !!c.endless,
      elapsed: num(c.elapsed, 0, 0, 100000),
      hpScaleBonus: num(c.hpScaleBonus, 0, 0, 100),
      savedAt: num(c.savedAt, Date.now(), 0, Number.MAX_SAFE_INTEGER),
    };
    if (out.campaign.baseHp <= 0) out.campaign = null;
  }
  return out;
}

export function writeSave(data: SaveData) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('[save] write failed', e);
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}
