import type { TowerDef, TowerId, TowerLevelStats, BranchId } from './types';

const ZERO: TowerLevelStats = {
  damage: 0,
  interval: 1,
  range: 10,
  splash: 0,
  slowFactor: 0,
  slowDuration: 0,
  freezeDuration: 0,
  chainCount: 0,
  chainRange: 0,
  chainFalloff: 0.8,
  armorPen: 0,
  shieldMult: 1,
  pierceCount: 0,
  pierceFalloff: 1,
  multiTargets: 1,
  burnDps: 0,
  burnDuration: 0,
  burnRadius: 0,
  stunDuration: 0,
  vulnerable: 0,
  vulnerableDuration: 0,
  auraSpeed: 0,
  auraRange: 0,
  markBonus: 0,
  critChance: 0,
  critMult: 2,
  eliteBonus: 0,
  projSpeed: 60,
  chargeTime: 0,
};

export const LEVEL_GROWTH = {
  damage: 1.42,
  range: 1.05,
  interval: 0.955,
};

export const TOWERS: Record<TowerId, TowerDef> = {
  gatling: {
    id: 'gatling',
    name: '速射炮塔',
    en: 'GATLING',
    role: '持续输出 · 对空对地',
    desc: '双联速射机炮，便宜、稳定，是海岸火力的骨架。',
    cost: 70,
    color: 0x53e0ff,
    targets: 'both',
    hotkey: '1',
    base: { damage: 11, interval: 0.38, range: 15, projSpeed: 110, multiTargets: 1 },
    upgradeCosts: [45, 70, 120, 190],
    branches: {
      A: {
        id: 'A',
        name: '穿甲连射',
        tagline: '对装甲稳定输出',
        desc: '换装钨芯弹链，无视大部分护甲，对装甲单位额外伤害。',
        mods: { damage: 1.18, armorPen: 1.6, interval: 0.95 },
        add: { armorPen: 0.6 },
        mods5: { damage: 1.22 },
        add5: { armorPen: 0.25, eliteBonus: 0.2 },
        signature: '穿甲弹：无视 85% 护甲，对精英 +20%',
      },
      B: {
        id: 'B',
        name: '多目标弹幕',
        tagline: '清理密集轻型单位',
        desc: '加装旋转弹巢，同时向多个目标泼洒火力。',
        mods: { interval: 0.9 },
        add: { multiTargets: 1 },
        mods5: { interval: 0.88, damage: 1.1 },
        add5: { multiTargets: 2 },
        signature: '弹幕：同时锁定 3 个目标',
      },
    },
  },
  mortar: {
    id: 'mortar',
    name: '榴弹炮塔',
    en: 'MORTAR',
    role: '范围伤害 · 仅对地',
    desc: '抛物线榴弹，落点爆炸，对成群登陆部队效果拔群。',
    cost: 95,
    color: 0xff9a3c,
    targets: 'ground',
    hotkey: '2',
    base: { damage: 34, interval: 1.7, range: 19, splash: 3.4, projSpeed: 38 },
    upgradeCosts: [60, 95, 165, 250],
    branches: {
      A: {
        id: 'A',
        name: '高爆震击',
        tagline: '更大范围 + 短暂控制',
        desc: '换装高爆装药，爆炸范围显著扩大并震晕命中单位。',
        mods: { splash: 1.35, damage: 1.12 },
        add: { stunDuration: 0.6 },
        mods5: { splash: 1.2, damage: 1.2 },
        add5: { stunDuration: 0.45 },
        signature: '震击：命中后眩晕 1.05 秒',
      },
      B: {
        id: 'B',
        name: '燃烧区域',
        tagline: '持续灼烧地面',
        desc: '装填燃烧弹，落点留下持续灼烧的火场。',
        mods: { damage: 0.92, splash: 1.1 },
        add: { burnDps: 14, burnDuration: 4, burnRadius: 3.2 },
        mods5: { burnDps: 1.6 },
        add5: { burnDuration: 2, burnRadius: 1.15 },
        signature: '火场：6 秒灼烧，范围扩大',
      },
    },
  },
  frost: {
    id: 'frost',
    name: '冰霜炮塔',
    en: 'CRYO',
    role: '减速控制 · 对空对地',
    desc: '低温弹幕，把敌人冻在原地，为其他火力争取时间。',
    cost: 80,
    color: 0x8fe9ff,
    targets: 'both',
    hotkey: '3',
    base: { damage: 8, interval: 1.05, range: 13, projSpeed: 70, slowFactor: 0.45, slowDuration: 2.0 },
    upgradeCosts: [50, 80, 135, 205],
    branches: {
      A: {
        id: 'A',
        name: '深度冻结',
        tagline: '强化单体控制',
        desc: '压缩制冷剂，减速更强，并周期性完全冻结目标。',
        mods: { slowFactor: 1.35, slowDuration: 1.35 },
        add: { freezeDuration: 0 },
        mods5: { slowFactor: 1.15, damage: 1.2 },
        add5: { freezeDuration: 1.2 },
        signature: '冰封：每 5 次命中冻结 1.2 秒',
      },
      B: {
        id: 'B',
        name: '广域寒潮',
        tagline: '扩大减速覆盖',
        desc: '改为脉冲式制冷波，一次覆盖多个目标。',
        mods: { range: 1.3, damage: 0.85 },
        add: { multiTargets: 2 },
        mods5: { range: 1.1 },
        add5: { multiTargets: 2, slowFactor: 1.1 },
        signature: '寒潮：同时减速 5 个目标',
      },
    },
  },
  arc: {
    id: 'arc',
    name: '电弧线圈',
    en: 'ARC COIL',
    role: '连锁破盾 · 对空对地',
    desc: '高压电弧在敌群中跳跃，对护盾造成成倍伤害。',
    cost: 110,
    color: 0xb98bff,
    targets: 'both',
    hotkey: '4',
    base: {
      damage: 16,
      interval: 1.15,
      range: 12,
      chainCount: 3,
      chainRange: 7,
      chainFalloff: 0.82,
      shieldMult: 2.2,
      projSpeed: 200,
      // 破盾后留下短暂的易伤窗口（协同的基础，A 分支会进一步强化）
      vulnerable: 0.15,
      vulnerableDuration: 3,
    },
    upgradeCosts: [65, 100, 175, 265],
    branches: {
      A: {
        id: 'A',
        name: '连锁扩散',
        tagline: '更多跳跃、更远传播',
        desc: '扩展谐振腔，电弧跳跃数量与传播距离大幅提升。',
        mods: { damage: 1.1 },
        add: { chainCount: 2, chainRange: 3 },
        mods5: { damage: 1.15 },
        add5: { chainCount: 2, chainRange: 2, chainFalloff: 1.15 },
        signature: '扩散：跳跃 9 次，衰减降低',
      },
      B: {
        id: 'B',
        name: '单体过载',
        tagline: '破盾 + 易伤窗口',
        desc: '过载放电，破盾后制造短暂易伤窗口。',
        mods: { damage: 1.25, shieldMult: 1.45 },
        add: { vulnerable: 0.25, vulnerableDuration: 2.5 },
        mods5: { damage: 1.3, shieldMult: 1.2 },
        add5: { vulnerable: 0.15, vulnerableDuration: 1.0 },
        signature: '过载：破盾后易伤 40% / 3.5 秒',
      },
    },
  },
  rail: {
    id: 'rail',
    name: '磁轨炮塔',
    en: 'RAILGUN',
    role: '超远射程 · 高穿甲',
    desc: '长蓄能磁轨炮，专为撕裂精英与 Boss 的装甲而生。',
    cost: 150,
    color: 0x6cffb8,
    targets: 'both',
    hotkey: '5',
    base: {
      damage: 92,
      interval: 2.8,
      range: 30,
      armorPen: 0.9,
      projSpeed: 320,
      chargeTime: 0.55,
    },
    upgradeCosts: [90, 140, 230, 340],
    branches: {
      A: {
        id: 'A',
        name: '超远狙击',
        tagline: '单体爆发与远距离压制',
        desc: '延长导轨与瞄准阵列，射程与对精英伤害大幅提升。',
        mods: { range: 1.42, damage: 1.18 },
        add: { eliteBonus: 0.3 },
        mods5: { range: 1.15, damage: 1.2 },
        add5: { critChance: 0.35, critMult: 2.2 },
        signature: '狙击：射程 ×1.63，35% 暴击',
      },
      B: {
        id: 'B',
        name: '贯穿射击',
        tagline: '一炮贯穿整列敌人',
        desc: '降低弹丸质量、提高初速，弹道可穿透多个目标。',
        mods: { damage: 0.9, interval: 0.92 },
        add: { pierceCount: 3, pierceFalloff: 0.88 },
        mods5: { damage: 1.15 },
        add5: { pierceCount: 3, pierceFalloff: 1.06 },
        signature: '贯穿：穿透 6 个目标',
      },
    },
  },
  radar: {
    id: 'radar',
    name: '雷达支援塔',
    en: 'RADAR',
    role: '增益友军 · 标记目标',
    desc: '不直接开火，为周围炮塔提供指挥与弱点侦测。',
    cost: 90,
    color: 0xffd166,
    targets: 'ground',
    hotkey: '6',
    base: { damage: 0, interval: 1, range: 12, auraSpeed: 0.18, auraRange: 12, markBonus: 0.1 },
    upgradeCosts: [55, 85, 145, 215],
    branches: {
      A: {
        id: 'A',
        name: '攻速指挥',
        tagline: '强化附近输出效率',
        desc: '升级火控链路，显著提升周围炮塔攻速。',
        mods: { auraSpeed: 1.55, auraRange: 1.1 },
        add: { markBonus: 0.05 },
        mods5: { auraSpeed: 1.25, auraRange: 1.05 },
        add5: { markBonus: 0.05 },
        signature: '指挥：周围炮塔攻速 +45%',
      },
      B: {
        id: 'B',
        name: '弱点侦测',
        tagline: '扩程 + 标记易伤',
        desc: '扫描阵列标记敌人弱点，提升射程与标记伤害加成。',
        mods: { auraRange: 1.35, markBonus: 1.8 },
        add: { auraSpeed: 0.04 },
        mods5: { auraRange: 1.12, markBonus: 1.3 },
        add5: { auraSpeed: 0.04 },
        signature: '侦测：标记 +30%，周围射程 +18%',
      },
    },
  },
};

export const TOWER_ORDER: TowerId[] = ['gatling', 'mortar', 'frost', 'arc', 'rail', 'radar'];

/** Final stats for a tower at a given level & branch. Pure function. */
export function getTowerStats(id: TowerId, level: number, branch: BranchId | null): TowerLevelStats {
  const def = TOWERS[id];
  const s: TowerLevelStats = { ...ZERO, ...def.base } as TowerLevelStats;
  const lv = Math.max(1, Math.min(5, level));
  const steps = lv - 1;
  s.damage = (s.damage || 0) * Math.pow(LEVEL_GROWTH.damage, steps);
  s.range = s.range * Math.pow(LEVEL_GROWTH.range, steps);
  s.interval = s.interval * Math.pow(LEVEL_GROWTH.interval, steps);
  // secondary scaling
  s.splash = s.splash * Math.pow(1.05, steps);
  s.burnDps = s.burnDps * Math.pow(1.25, steps);
  s.auraSpeed = s.auraSpeed * Math.pow(1.14, steps);
  s.auraRange = s.auraRange * Math.pow(1.04, steps);
  s.slowFactor = Math.min(0.78, s.slowFactor * Math.pow(1.04, steps));

  const b = branch ? def.branches[branch] : undefined;
  if (lv >= 4 && b) {
    applyMods(s, b.mods, b.add);
    if (lv >= 5) applyMods(s, b.mods5, b.add5);
  }
  // clamp control values
  s.slowFactor = Math.min(0.82, s.slowFactor);
  s.stunDuration = Math.min(1.6, s.stunDuration);
  s.freezeDuration = Math.min(1.6, s.freezeDuration);
  s.vulnerable = Math.min(0.6, s.vulnerable);
  s.auraSpeed = Math.min(0.6, s.auraSpeed);
  return s;
}

function applyMods(
  s: TowerLevelStats,
  mods: Partial<Record<keyof TowerLevelStats, number>>,
  add: Partial<Record<keyof TowerLevelStats, number>>
) {
  for (const k of Object.keys(mods) as (keyof TowerLevelStats)[]) {
    const m = mods[k];
    if (typeof m === 'number') (s[k] as number) *= m;
  }
  for (const k of Object.keys(add) as (keyof TowerLevelStats)[]) {
    const a = add[k];
    if (typeof a === 'number') (s[k] as number) += a;
  }
}

export function totalInvested(id: TowerId, level: number): number {
  const def = TOWERS[id];
  let sum = def.cost;
  for (let i = 0; i < level - 1; i++) sum += def.upgradeCosts[i];
  return sum;
}

export function upgradeCost(id: TowerId, nextLevel: number): number {
  const def = TOWERS[id];
  if (nextLevel < 2 || nextLevel > 5) return 0;
  return def.upgradeCosts[nextLevel - 2];
}
