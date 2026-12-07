export type TargetClass = 'ground' | 'air' | 'both';
export type TowerId = 'gatling' | 'mortar' | 'frost' | 'arc' | 'rail' | 'radar';
export type BranchId = 'A' | 'B';
export type EnemyId =
  | 'grunt'
  | 'crab'
  | 'turtle'
  | 'shield'
  | 'repair'
  | 'drone'
  | 'jelly'
  | 'skiff'
  | 'mini'
  | 'boss_hermit'
  | 'boss_ray'
  | 'boss_leviathan';
export type RouteId = 'reef' | 'shallows' | 'channel' | 'air';
export type Tide = 'high' | 'low';
export type Difficulty = 'normal' | 'hard';
export type GameSpeed = 1 | 2;

export interface TowerLevelStats {
  damage: number;
  interval: number;
  range: number;
  splash: number;
  slowFactor: number;
  slowDuration: number;
  freezeDuration: number;
  chainCount: number;
  chainRange: number;
  chainFalloff: number;
  armorPen: number;
  shieldMult: number;
  pierceCount: number;
  pierceFalloff: number;
  multiTargets: number;
  burnDps: number;
  burnDuration: number;
  burnRadius: number;
  stunDuration: number;
  vulnerable: number;
  vulnerableDuration: number;
  auraSpeed: number;
  auraRange: number;
  markBonus: number;
  critChance: number;
  critMult: number;
  eliteBonus: number;
  projSpeed: number;
  chargeTime: number;
}

export interface BranchDef {
  id: BranchId;
  name: string;
  tagline: string;
  desc: string;
  /** multipliers applied at level 4 */
  mods: Partial<Record<keyof TowerLevelStats, number>>;
  /** flat additions applied at level 4 */
  add: Partial<Record<keyof TowerLevelStats, number>>;
  /** multipliers applied at level 5 */
  mods5: Partial<Record<keyof TowerLevelStats, number>>;
  add5: Partial<Record<keyof TowerLevelStats, number>>;
  signature: string;
}

export interface TowerDef {
  id: TowerId;
  name: string;
  en: string;
  role: string;
  desc: string;
  cost: number;
  color: number;
  targets: TargetClass;
  base: Partial<TowerLevelStats>;
  branches: Record<BranchId, BranchDef>;
  /** cost to reach level 2..5 */
  upgradeCosts: [number, number, number, number];
  hotkey: string;
}

export interface EnemyDef {
  id: EnemyId;
  name: string;
  hp: number;
  speed: number;
  armor: number;
  shield: number;
  bounty: number;
  radius: number;
  flying: boolean;
  /** damage dealt to the base */
  leak: number;
  color: number;
  accent: number;
  elite?: boolean;
  boss?: boolean;
  slowResist?: number;
  healRadius?: number;
  healRate?: number;
  splitInto?: { id: EnemyId; count: number };
  desc: string;
}

export interface WaveGroup {
  enemy: EnemyId;
  count: number;
  interval: number;
  delay: number;
  route?: RouteId;
}

export interface WaveDef {
  index: number;
  tide: Tide;
  hpScale: number;
  groups: WaveGroup[];
  note: string;
  boss?: EnemyId;
  reward: number;
}
