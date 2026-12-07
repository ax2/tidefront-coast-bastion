import type { WaveDef } from './types';

/**
 * 20-wave campaign. Tide switches only happen on wave boundaries.
 * Route rule: tide 'high' => reef route (long west loop, water covers shallows)
 *            tide 'low'  => shallows route (short east sandbar)
 */
export const WAVES: WaveDef[] = [
  {
    index: 1,
    tide: 'high',
    hpScale: 1.0,
    reward: 55,
    note: '首批登陆机械兵从北岸礁湾上岸。先建一座速射炮塔建立基础火力。',
    groups: [{ enemy: 'grunt', count: 8, interval: 1.15, delay: 0 }],
  },
  {
    index: 2,
    tide: 'high',
    hpScale: 1.15,
    reward: 60,
    note: '机械蟹加入队伍，速度快、血量低。补一座炮塔或升级现有火力。',
    groups: [
      { enemy: 'grunt', count: 10, interval: 0.95, delay: 0 },
      { enemy: 'crab', count: 4, interval: 0.8, delay: 6 },
    ],
  },
  {
    index: 3,
    tide: 'low',
    hpScale: 1.32,
    reward: 65,
    note: '退潮！东侧浅滩暴露，出现一条更短的通路。注意新的进攻方向。',
    groups: [
      { enemy: 'grunt', count: 8, interval: 0.95, delay: 0 },
      { enemy: 'crab', count: 5, interval: 0.7, delay: 3 },
    ],
  },
  {
    index: 4,
    tide: 'low',
    hpScale: 1.5,
    reward: 75,
    note: '装甲龟车登场，普通弹丸会被装甲削减。考虑穿甲或高爆火力。',
    groups: [
      { enemy: 'grunt', count: 8, interval: 0.8, delay: 0 },
      { enemy: 'turtle', count: 3, interval: 2.0, delay: 4 },
      { enemy: 'crab', count: 5, interval: 0.7, delay: 10 },
    ],
  },
  {
    index: 5,
    tide: 'low',
    hpScale: 1.62,
    reward: 140,
    boss: 'boss_hermit',
    note: 'BOSS：巨型寄居蟹。甲壳会周期性开启露出弱点，抓住暴露窗口集中爆发。',
    groups: [
      { enemy: 'boss_hermit', count: 1, interval: 1, delay: 1 },
      { enemy: 'grunt', count: 6, interval: 1.3, delay: 7 },
    ],
  },
  {
    index: 6,
    tide: 'high',
    hpScale: 1.95,
    reward: 80,
    note: '涨潮！海水淹没浅滩，敌人重新走西侧礁湾长路。空中无人机出现。',
    groups: [
      { enemy: 'grunt', count: 12, interval: 0.7, delay: 0 },
      { enemy: 'drone', count: 4, interval: 1.0, delay: 8 },
    ],
  },
  {
    index: 7,
    tide: 'high',
    hpScale: 2.2,
    reward: 85,
    note: '护盾兵出现，常规火力几乎无效。电弧线圈可以快速破盾。',
    groups: [
      { enemy: 'crab', count: 10, interval: 0.55, delay: 0 },
      { enemy: 'turtle', count: 4, interval: 1.8, delay: 3 },
      { enemy: 'shield', count: 4, interval: 1.4, delay: 6 },
    ],
  },
  {
    index: 8,
    tide: 'high',
    hpScale: 2.45,
    reward: 90,
    note: '维修单位随队推进，会持续治疗周围敌人。优先点杀维修单位。',
    groups: [
      { enemy: 'grunt', count: 10, interval: 0.7, delay: 0 },
      { enemy: 'shield', count: 5, interval: 1.3, delay: 2 },
      { enemy: 'repair', count: 2, interval: 2.5, delay: 8 },
      { enemy: 'drone', count: 5, interval: 0.9, delay: 12 },
    ],
  },
  {
    index: 9,
    tide: 'low',
    hpScale: 2.7,
    reward: 95,
    note: '退潮！两栖突袭艇将从东侧水道绕行侧翼，注意东面火力覆盖。',
    groups: [
      { enemy: 'skiff', count: 6, interval: 1.0, delay: 0 },
      { enemy: 'crab', count: 8, interval: 0.6, delay: 3 },
      { enemy: 'jelly', count: 4, interval: 1.6, delay: 8 },
    ],
  },
  {
    index: 10,
    tide: 'low',
    hpScale: 3.0,
    reward: 200,
    boss: 'boss_ray',
    note: 'BOSS：机械鳐鱼。空中单位，会召唤护盾无人机。对空火力是唯一解法。',
    groups: [
      { enemy: 'boss_ray', count: 1, interval: 1, delay: 1 },
      { enemy: 'drone', count: 6, interval: 0.9, delay: 5 },
      { enemy: 'shield', count: 4, interval: 1.5, delay: 10 },
    ],
  },
  {
    index: 11,
    tide: 'low',
    hpScale: 3.3,
    reward: 105,
    note: '重装编队：多台龟车与维修单位互相掩护，需要成体系的穿甲输出。',
    groups: [
      { enemy: 'turtle', count: 6, interval: 1.5, delay: 0 },
      { enemy: 'repair', count: 3, interval: 2.0, delay: 4 },
      { enemy: 'grunt', count: 14, interval: 0.55, delay: 2 },
    ],
  },
  {
    index: 12,
    tide: 'low',
    hpScale: 3.6,
    reward: 110,
    note: '空海协同：无人机群与护盾兵同时压上，注意对空与破盾的分配。',
    groups: [
      { enemy: 'jelly', count: 8, interval: 1.1, delay: 0 },
      { enemy: 'drone', count: 8, interval: 0.8, delay: 4 },
      { enemy: 'shield', count: 6, interval: 1.2, delay: 8 },
    ],
  },
  {
    index: 13,
    tide: 'high',
    hpScale: 3.95,
    reward: 120,
    note: '涨潮！西侧礁湾长路重启。突袭艇依然会从东侧水道渗透。',
    groups: [
      { enemy: 'skiff', count: 8, interval: 0.9, delay: 0 },
      { enemy: 'crab', count: 12, interval: 0.45, delay: 2 },
      { enemy: 'turtle', count: 4, interval: 1.6, delay: 6 },
    ],
  },
  {
    index: 14,
    tide: 'high',
    hpScale: 4.3,
    reward: 130,
    note: '装甲洪流：护盾 + 龟车 + 维修的铁三角，需要磁轨与电弧配合。',
    groups: [
      { enemy: 'shield', count: 8, interval: 1.1, delay: 0 },
      { enemy: 'repair', count: 4, interval: 1.8, delay: 3 },
      { enemy: 'turtle', count: 5, interval: 1.5, delay: 5 },
      { enemy: 'grunt', count: 12, interval: 0.5, delay: 8 },
    ],
  },
  {
    index: 15,
    tide: 'high',
    hpScale: 4.7,
    reward: 140,
    note: '饱和空袭：大量无人机与水母机。范围伤害和寒潮价值极高。',
    groups: [
      { enemy: 'jelly', count: 10, interval: 0.9, delay: 0 },
      { enemy: 'drone', count: 10, interval: 0.7, delay: 3 },
      { enemy: 'skiff', count: 6, interval: 0.9, delay: 7 },
    ],
  },
  {
    index: 16,
    tide: 'high',
    hpScale: 5.1,
    reward: 150,
    note: '重装登陆：龟车开路，维修单位在后。用磁轨逐台点名。',
    groups: [
      { enemy: 'turtle', count: 8, interval: 1.3, delay: 0 },
      { enemy: 'shield', count: 8, interval: 1.0, delay: 3 },
      { enemy: 'repair', count: 4, interval: 1.6, delay: 5 },
      { enemy: 'crab', count: 14, interval: 0.4, delay: 8 },
    ],
  },
  {
    index: 17,
    tide: 'low',
    hpScale: 5.5,
    reward: 165,
    note: '退潮！浅滩捷径再次开启，敌人将极快地抵达基地前沿。',
    groups: [
      { enemy: 'grunt', count: 18, interval: 0.4, delay: 0 },
      { enemy: 'skiff', count: 10, interval: 0.8, delay: 4 },
      { enemy: 'jelly', count: 6, interval: 1.2, delay: 8 },
    ],
  },
  {
    index: 18,
    tide: 'low',
    hpScale: 5.9,
    reward: 175,
    note: '精英空袭 + 护盾墙。确保至少两座对空塔覆盖空中航线。',
    groups: [
      { enemy: 'drone', count: 14, interval: 0.55, delay: 0 },
      { enemy: 'shield', count: 10, interval: 0.9, delay: 4 },
      { enemy: 'repair', count: 5, interval: 1.4, delay: 6 },
      { enemy: 'turtle', count: 6, interval: 1.4, delay: 9 },
    ],
  },
  {
    index: 19,
    tide: 'high',
    hpScale: 6.4,
    reward: 220,
    note: '决战前夜：全线压上，所有兵种混编。保留技能应对突发缺口。',
    groups: [
      { enemy: 'turtle', count: 8, interval: 1.2, delay: 0 },
      { enemy: 'shield', count: 8, interval: 1.0, delay: 2 },
      { enemy: 'jelly', count: 8, interval: 1.0, delay: 5 },
      { enemy: 'drone', count: 10, interval: 0.6, delay: 7 },
      { enemy: 'skiff', count: 8, interval: 0.8, delay: 10 },
      { enemy: 'repair', count: 4, interval: 1.6, delay: 12 },
    ],
  },
  {
    index: 20,
    tide: 'high',
    hpScale: 7.0,
    reward: 400,
    boss: 'boss_leviathan',
    note: 'BOSS：深海战争巨兽。三阶段：召唤援军、电磁干扰、冲锋。留意预警。',
    groups: [
      { enemy: 'boss_leviathan', count: 1, interval: 1, delay: 1 },
      { enemy: 'grunt', count: 12, interval: 0.8, delay: 6 },
      { enemy: 'drone', count: 8, interval: 0.9, delay: 14 },
    ],
  },
];

export const TOTAL_WAVES = WAVES.length;

export function tideChangeWave(index: number): boolean {
  if (index <= 1) return false;
  return WAVES[index - 1].tide !== WAVES[index - 2].tide;
}

/** First upcoming wave (>= from) whose tide differs from the given one. */
export function nextTideChangeFrom(from: number): number | null {
  const tide = WAVES[Math.max(0, from - 1)]?.tide;
  for (let i = from; i < WAVES.length; i++) {
    if (WAVES[i].tide !== tide) return WAVES[i].index;
  }
  return null;
}
