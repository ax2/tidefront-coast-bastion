import type { Difficulty } from './types';

export interface DifficultyDef {
  id: Difficulty;
  name: string;
  desc: string;
  startSupply: number;
  baseHp: number;
  hpMult: number;
  speedMult: number;
  bountyMult: number;
  rewardMult: number;
  prepTime: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyDef> = {
  normal: {
    id: 'normal',
    name: '普通',
    desc: '标准强度。无需永久强化也能通过合理布阵通关。',
    startSupply: 340,
    baseHp: 50,
    hpMult: 1.0,
    speedMult: 1.0,
    bountyMult: 1.0,
    rewardMult: 1.0,
    prepTime: 22,
  },
  hard: {
    id: 'hard',
    name: '困难',
    desc: '敌人生命 +30%、速度 +8%，基地耐久更低，补给更紧张。',
    startSupply: 305,
    baseHp: 26,
    hpMult: 1.3,
    speedMult: 1.08,
    bountyMult: 0.95,
    rewardMult: 1.1,
    prepTime: 18,
  },
};

export const ECONOMY = {
  sellRateBase: 0.6,
  earlyCallPerSecond: 3,
  earlyCallMax: 90,
  waveBonusBase: 30,
  waveBonusPerWave: 6,
};

export interface SkillDef {
  id: 'airstrike' | 'freeze' | 'repair';
  name: string;
  hotkey: string;
  desc: string;
  cooldown: number;
  radius: number;
  telegraph: number;
  damage?: number;
  damagePerWave?: number;
  slowFactor?: number;
  slowDuration?: number;
  freezeDuration?: number;
  heal?: number;
}

export const SKILLS: SkillDef[] = [
  {
    id: 'airstrike',
    name: '空袭',
    hotkey: 'Q',
    desc: '标记区域后呼叫轰炸，短暂预警后造成大范围高额伤害。',
    cooldown: 42,
    radius: 6.6,
    telegraph: 0.85,
    damage: 260,
    damagePerWave: 62,
  },
  {
    id: 'freeze',
    name: '冰冻脉冲',
    hotkey: 'W',
    desc: '释放寒潮脉冲，大幅减速范围内敌人，非 Boss 单位短暂冻结。',
    cooldown: 38,
    radius: 7.2,
    telegraph: 0.35,
    slowFactor: 0.72,
    slowDuration: 4.2,
    freezeDuration: 1.2,
  },
  {
    id: 'repair',
    name: '应急维修',
    hotkey: 'E',
    desc: '立即修复基地耐久，冷却较长。',
    cooldown: 55,
    radius: 0,
    telegraph: 0,
    heal: 4,
  },
];

export const SKILL_BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export const PERK_WAVES = [4, 8, 12, 16];

export const ENDLESS = {
  baseHpScale: 0.14,
  speedScale: 0.006,
  startWave: 21,
  maxWave: 999,
};

/** Tunable knobs that the balance pass touches. */
export const TUNING = {
  /** flat armor reduces damage, but never below this fraction */
  minDamageFraction: 0.22,
  /** how much CC resistance a boss gains per application, capped */
  bossCcResistStep: 0.16,
  bossCcResistMax: 0.75,
  bossCcResistDecay: 0.055,
  /** vulnerability cap */
  vulnCap: 0.6,
  /** frost shatter: multiplier applied to the heavy hit when target frozen */
  shatterMult: 0.45,
  shatterRadius: 2.6,
  /** radar aura: first radar 100%, second 50%, others 0 */
  auraStack: [1, 0.5, 0],
  maxPerkStacks: 2,
};
