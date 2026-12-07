import type { TowerId } from './types';

export interface ResearchNode {
  id: string;
  branch: 'economy' | 'defense' | 'tactics';
  name: string;
  desc: string;
  maxLevel: number;
  cost: number[]; // cost per level
  requires?: { id: string; level: number };
  /** short numeric summary per level for UI */
  valueText: (level: number) => string;
}

export const RESEARCH: ResearchNode[] = [
  // ---- economy ----
  {
    id: 'eco_supply',
    branch: 'economy',
    name: '预置补给',
    desc: '开局空投更多补给，让首轮布阵更从容。',
    maxLevel: 3,
    cost: [25, 45, 70],
    valueText: (l) => `初始补给 +${l * 25}`,
  },
  {
    id: 'eco_sell',
    branch: 'economy',
    name: '回收协议',
    desc: '拆解炮塔时回收更多材料。',
    maxLevel: 2,
    cost: [30, 55],
    requires: { id: 'eco_supply', level: 1 },
    valueText: (l) => `出售返还 ${60 + l * 6}%`,
  },
  {
    id: 'eco_bounty',
    branch: 'economy',
    name: '战利品扫描',
    desc: '击杀敌人时回收更多可用部件。',
    maxLevel: 3,
    cost: [35, 60, 90],
    requires: { id: 'eco_supply', level: 1 },
    valueText: (l) => `击杀补给 +${l * 5}%`,
  },
  {
    id: 'eco_wave',
    branch: 'economy',
    name: '波次结算优化',
    desc: '每波结束时的补给结算更高效。',
    maxLevel: 2,
    cost: [40, 70],
    requires: { id: 'eco_bounty', level: 1 },
    valueText: (l) => `波次奖励 +${l * 12}%`,
  },
  // ---- defense ----
  {
    id: 'def_hp',
    branch: 'defense',
    name: '加固基座',
    desc: '基地结构强化，能承受更多次冲击。',
    maxLevel: 3,
    cost: [25, 45, 70],
    valueText: (l) => `基地耐久 +${l * 6}`,
  },
  {
    id: 'def_armor',
    branch: 'defense',
    name: '吸能装甲',
    desc: '每次漏防造成的基地损伤降低。',
    maxLevel: 2,
    cost: [40, 75],
    requires: { id: 'def_hp', level: 1 },
    valueText: (l) => `漏防伤害 -${l}`,
  },
  {
    id: 'def_repair',
    branch: 'defense',
    name: '快速抢修',
    desc: '应急维修恢复更多耐久，冷却更短。',
    maxLevel: 2,
    cost: [35, 65],
    requires: { id: 'def_hp', level: 1 },
    valueText: (l) => `维修 +${l * 2} 耐久 / 冷却 -${l * 8}%`,
  },
  {
    id: 'def_shield',
    branch: 'defense',
    name: '潮汐护盾',
    desc: '每 5 波自动修复 2 点基地耐久。',
    maxLevel: 1,
    cost: [95],
    requires: { id: 'def_repair', level: 1 },
    valueText: () => '每 5 波回复 2 耐久',
  },
  // ---- tactics ----
  {
    id: 'tac_skill',
    branch: 'tactics',
    name: '技能整备',
    desc: '主动技能冷却缩短。',
    maxLevel: 2,
    cost: [30, 55],
    valueText: (l) => `技能冷却 -${l * 9}%`,
  },
  {
    id: 'tac_power',
    branch: 'tactics',
    name: '弹药升级',
    desc: '主动技能的效果强度提升。',
    maxLevel: 2,
    cost: [35, 65],
    requires: { id: 'tac_skill', level: 1 },
    valueText: (l) => `技能强度 +${l * 14}%`,
  },
  {
    id: 'tac_reroll',
    branch: 'tactics',
    name: '战术分析',
    desc: '战术强化选择可以重掷一次。',
    maxLevel: 1,
    cost: [50],
    requires: { id: 'tac_skill', level: 1 },
    valueText: () => '强化可重掷 1 次',
  },
  {
    id: 'tac_headstart',
    branch: 'tactics',
    name: '预研方案',
    desc: '每局开始随机获得一个免费战术强化。',
    maxLevel: 1,
    cost: [110],
    requires: { id: 'tac_reroll', level: 1 },
    valueText: () => '开局赠送 1 个强化',
  },
];

export const RESEARCH_BY_ID = new Map(RESEARCH.map((n) => [n.id, n]));

export type ResearchLevels = Record<string, number>;

export function researchCost(node: ResearchNode, currentLevel: number): number {
  return node.cost[Math.min(currentLevel, node.cost.length - 1)] ?? 0;
}

export function canResearch(node: ResearchNode, levels: ResearchLevels): boolean {
  const cur = levels[node.id] ?? 0;
  if (cur >= node.maxLevel) return false;
  if (node.requires) {
    if ((levels[node.requires.id] ?? 0) < node.requires.level) return false;
  }
  return true;
}

export interface ResearchEffects {
  startSupply: number;
  sellRate: number;
  bountyMult: number;
  waveBonusMult: number;
  baseHpBonus: number;
  leakReduction: number;
  repairBonus: number;
  repairCdMult: number;
  tideShield: boolean;
  skillCdMult: number;
  skillPower: number;
  rerolls: number;
  freePerk: boolean;
}

export function computeResearch(levels: ResearchLevels): ResearchEffects {
  const l = (id: string) => levels[id] ?? 0;
  return {
    startSupply: l('eco_supply') * 25,
    sellRate: 0.6 + l('eco_sell') * 0.06,
    bountyMult: 1 + l('eco_bounty') * 0.05,
    waveBonusMult: 1 + l('eco_wave') * 0.12,
    baseHpBonus: l('def_hp') * 6,
    leakReduction: l('def_armor'),
    repairBonus: l('def_repair') * 2,
    repairCdMult: 1 - l('def_repair') * 0.08,
    tideShield: l('def_shield') > 0,
    skillCdMult: 1 - l('tac_skill') * 0.09,
    skillPower: 1 + l('tac_power') * 0.14,
    rerolls: l('tac_reroll'),
    freePerk: l('tac_headstart') > 0,
  };
}

export const BRANCH_LABEL: Record<ResearchNode['branch'], string> = {
  economy: '经济研究',
  defense: '防御研究',
  tactics: '战术研究',
};

export const BRANCH_ICON: Record<ResearchNode['branch'], string> = {
  economy: '◈',
  defense: '⬢',
  tactics: '✦',
};

export const TOWER_UNLOCK_NOTE: TowerId[] = [];
