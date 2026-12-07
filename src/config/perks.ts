import type { TowerId } from './types';

export interface PerkDef {
  id: string;
  name: string;
  desc: string;
  tag: 'offense' | 'control' | 'economy' | 'skill' | 'defense';
  /** only offered when the player owns at least this many of the tower */
  needsTower?: { id: TowerId; count: number };
  weight: number;
  maxStacks: number;
}

export const PERKS: PerkDef[] = [
  {
    id: 'shatter',
    name: '碎裂共振',
    desc: '冻结目标被榴弹或磁轨重击时，碎裂伤害 +70%，碎裂波及范围 +40%。',
    tag: 'control',
    weight: 10,
    maxStacks: 1,
    needsTower: { id: 'frost', count: 1 },
  },
  {
    id: 'arc_discharge',
    name: '电弧余波',
    desc: '电弧线圈击杀目标时，在原地引发次级放电，对周围 6 格内敌人造成 45% 伤害。',
    tag: 'offense',
    weight: 10,
    maxStacks: 1,
    needsTower: { id: 'arc', count: 1 },
  },
  {
    id: 'rail_first',
    name: '冷枪',
    desc: '磁轨炮对满血精英或 Boss 的第一次命中造成 +180% 额外伤害。',
    tag: 'offense',
    weight: 9,
    maxStacks: 1,
    needsTower: { id: 'rail', count: 1 },
  },
  {
    id: 'gatling_ricochet',
    name: '弹跳弹',
    desc: '速射炮命中后有 25% 概率弹射到 7 格内另一个目标，造成 60% 伤害。',
    tag: 'offense',
    weight: 10,
    maxStacks: 1,
    needsTower: { id: 'gatling', count: 1 },
  },
  {
    id: 'mortar_cluster',
    name: '集束装药',
    desc: '榴弹爆炸后分裂出 2 枚子弹，在附近再次爆炸。',
    tag: 'offense',
    weight: 10,
    maxStacks: 1,
    needsTower: { id: 'mortar', count: 1 },
  },
  {
    id: 'frost_brittle',
    name: '脆化',
    desc: '被减速或冻结的敌人受到的伤害 +18%。',
    tag: 'control',
    weight: 9,
    maxStacks: 2,
    needsTower: { id: 'frost', count: 1 },
  },
  {
    id: 'radar_net',
    name: '雷达组网',
    desc: '雷达支援塔的光环范围 +45%，光环效果强度 +25%。',
    tag: 'control',
    weight: 9,
    maxStacks: 1,
    needsTower: { id: 'radar', count: 1 },
  },
  {
    id: 'eco_salvage',
    name: '战地回收',
    desc: '击杀获得的补给 +30%。',
    tag: 'economy',
    weight: 8,
    maxStacks: 2,
  },
  {
    id: 'skill_air',
    name: '精确空袭',
    desc: '空袭冷却 -35%，伤害 +50%。',
    tag: 'skill',
    weight: 8,
    maxStacks: 1,
  },
  {
    id: 'skill_frost',
    name: '绝对零度',
    desc: '冰冻脉冲范围 +30%，冻结时间 +0.8 秒。',
    tag: 'skill',
    weight: 8,
    maxStacks: 1,
  },
  {
    id: 'base_plate',
    name: '附加装甲',
    desc: '每次漏防对基地造成的伤害 -2（最低 1）。',
    tag: 'defense',
    weight: 7,
    maxStacks: 1,
  },
  {
    id: 'cheap_build',
    name: '快速组装',
    desc: '建造费用 -20%；本局第一座塔额外 -30%。',
    tag: 'economy',
    weight: 8,
    maxStacks: 1,
  },
  {
    id: 'crit_system',
    name: '火控升级',
    desc: '所有防御塔有 12% 概率造成 1.8 倍伤害。',
    tag: 'offense',
    weight: 9,
    maxStacks: 2,
  },
  {
    id: 'slow_amp',
    name: '低温增效',
    desc: '减速强度上限 +8%，被减速的敌人受到的伤害 +10%。',
    tag: 'control',
    weight: 8,
    maxStacks: 2,
  },
  {
    id: 'wave_repair',
    name: '战地维修班',
    desc: '每波结束时修复 1 点基地耐久。',
    tag: 'defense',
    weight: 6,
    maxStacks: 2,
  },
  {
    id: 'early_bonus',
    name: '抢攻节奏',
    desc: '提前开波获得的额外补给翻倍。',
    tag: 'economy',
    weight: 6,
    maxStacks: 1,
  },
  {
    id: 'elite_hunter',
    name: '猎手标记',
    desc: '击杀精英单位时，全塔攻速 +12%，持续 6 秒（最多叠加 2 层）。',
    tag: 'offense',
    weight: 7,
    maxStacks: 1,
  },
];

export const PERK_BY_ID = new Map(PERKS.map((p) => [p.id, p]));
