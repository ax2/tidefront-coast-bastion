import * as THREE from 'three';
import {
  PATHS,
  SLOTS,
  GROUND_ROUTE,
  BASE_POS,
  pathAt,
  slotGroundY,
  type PathDef,
  type SlotDef,
} from '../config/map';
import { ENEMIES } from '../config/enemies';
import { WAVES, TOTAL_WAVES } from '../config/waves';
import { TOWERS, getTowerStats, totalInvested, upgradeCost, TOWER_ORDER } from '../config/towers';
import { DIFFICULTY, ECONOMY, SKILLS, SKILL_BY_ID, PERK_WAVES, TUNING, ENDLESS } from '../config/balance';
import { PERKS, PERK_BY_ID } from '../config/perks';
import type {
  BranchId,
  Difficulty,
  EnemyDef,
  EnemyId,
  RouteId,
  Tide,
  TowerDef,
  TowerId,
  TowerLevelStats,
  WaveDef,
  WaveGroup,
} from '../config/types';
import { buildEnemyModel, buildTowerModel, animateEnemy, towerColor, ENEMY_SCALE, TOWER_SCALE, type EnemyModel, type TowerModel } from '../world/Models';
import type { World } from '../world/World';
import type { Fx } from '../systems/Fx';
import type { AudioSystem } from '../systems/Audio';
import type { ResearchEffects } from '../config/research';
import type { CampaignSnapshot, TargetPriority, TowerSnapshot } from '../systems/Save';
import { HealthBars } from '../systems/HealthBars';

let uid = 1;

export interface Enemy {
  uid: number;
  type: EnemyId;
  def: EnemyDef;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  armor: number;
  speed: number;
  route: RouteId;
  path: PathDef;
  dist: number;
  pos: THREE.Vector3;
  radius: number;
  flying: boolean;
  slowFactor: number;
  slowUntil: number;
  freezeUntil: number;
  stunUntil: number;
  vulnAmt: number;
  vulnUntil: number;
  burnDps: number;
  burnUntil: number;
  markAmt: number;
  markUntil: number;
  ccResist: number;
  alive: boolean;
  model: EnemyModel;
  hitPunch: number;
  bobPhase: number;
  bossPhase: number;
  bossTimer: number;
  bossState: string;
  bossVuln: number;
  firstHit: boolean;
  splashed: boolean;
  spawnT: number;
  empUntil: number;
}

export interface Tower {
  uid: number;
  slot: number;
  type: TowerId;
  def: TowerDef;
  level: number;
  branch: BranchId | null;
  priority: TargetPriority;
  invested: number;
  pos: THREE.Vector3;
  model: TowerModel;
  stats: TowerLevelStats;
  cooldown: number;
  aimYaw: number;
  aimPitch: number;
  spin: number;
  disabledUntil: number;
  shotCount: number;
  charging: boolean;
  chargeT: number;
  buffSpeed: number;
  buffRange: number;
  kills: number;
  muzzleWorld: THREE.Vector3;
  recoil: number;
}

interface Projectile {
  alive: boolean;
  kind: 'bullet' | 'shell' | 'frost' | 'rail';
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  target: Enemy | null;
  speed: number;
  damage: number;
  splash: number;
  color: number;
  life: number;
  arc: number;
  t: number;
  tower: Tower | null;
  pierce: number;
  pierceFalloff: number;
  hitSet: Set<number>;
  slow: { factor: number; duration: number; freeze: number } | null;
  burn: { dps: number; duration: number; radius: number } | null;
  stun: number;
  isHeavy: boolean;
}

export interface BattleHooks {
  onWaveStart?: (wave: number) => void;
  onWaveClear?: (wave: number) => void;
  onVictory?: () => void;
  onDefeat?: () => void;
  onPerkOffer?: (choices: string[]) => void;
  onBossSpawn?: (e: Enemy) => void;
  onBossDefeated?: (e: Enemy) => void;
  onBossPhase?: (e: Enemy, phase: number) => void;
  onNotify?: (text: string, kind?: 'info' | 'warn' | 'good') => void;
  onBaseHit?: (dmg: number, hp: number) => void;
  onTideChange?: (tide: Tide) => void;
}

export interface BattleConfig {
  difficulty: Difficulty;
  endless: boolean;
  research: ResearchEffects;
  snapshot?: CampaignSnapshot | null;
  perks?: string[];
  freePerk?: boolean;
}

export type BattlePhase = 'prep' | 'wave' | 'perk' | 'won' | 'lost';

export class Battle {
  world: World;
  fx: Fx;
  audio: AudioSystem;
  hooks: BattleHooks;
  healthBars: HealthBars;

  phase: BattlePhase = 'prep';
  difficulty: Difficulty = 'normal';
  endless = false;
  research: ResearchEffects;
  waveIndex = 0; // next wave to play (1-based when in prep)
  currentWave: WaveDef | null = null;
  prepTimer = 0;
  prepTotal = 0;
  supply = 0;
  baseHp = 20;
  maxBaseHp = 20;
  tide: Tide = 'high';
  time = 0;
  elapsed = 0;
  kills = 0;
  leaked = 0;
  totalEnemies = 0;
  spawnedCount = 0;
  hpScaleBonus = 0;

  enemies: Enemy[] = [];
  towers: Tower[] = [];
  towerBySlot = new Map<number, Tower>();
  projectiles: Projectile[] = [];
  perks: string[] = [];
  perkStacks: Record<string, number> = {};
  rerolls = 0;
  speed: 1 | 2 = 1;

  skills = SKILLS.map((s) => ({ id: s.id, cd: 0, def: s }));
  boss: Enemy | null = null;
  bossDefeated = 0;

  private spawnQueue: { group: WaveGroup; remaining: number; timer: number; interval: number }[] = [];
  private waveSpawnDone = false;
  private pendingPerkWave = 0;
  private projPool: Projectile[] = [];
  private tmpVec = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();
  private eliteSpeedBuff = 0;
  private eliteSpeedUntil = 0;
  private empRings: { mesh: THREE.Mesh; t: number; dur: number; pos: THREE.Vector3; radius: number }[] = [];
  private tickAcc = 0;
  private readonly EMP_RING_GEO = new THREE.RingGeometry(0.9, 1.0, 48);

  constructor(world: World, fx: Fx, audio: AudioSystem, healthBars: HealthBars, hooks: BattleHooks) {
    this.world = world;
    this.fx = fx;
    this.audio = audio;
    this.healthBars = healthBars;
    this.hooks = hooks;
    this.research = {
      startSupply: 0,
      sellRate: 0.6,
      bountyMult: 1,
      waveBonusMult: 1,
      baseHpBonus: 0,
      leakReduction: 0,
      repairBonus: 0,
      repairCdMult: 1,
      tideShield: false,
      skillCdMult: 1,
      skillPower: 1,
      rerolls: 0,
      freePerk: false,
    };
  }

  // ------------------------------------------------------------ lifecycle
  start(cfg: BattleConfig) {
    this.reset();
    this.difficulty = cfg.difficulty;
    this.endless = cfg.endless;
    this.research = cfg.research;
    const d = DIFFICULTY[cfg.difficulty];
    this.maxBaseHp = d.baseHp + cfg.research.baseHpBonus;
    this.baseHp = this.maxBaseHp;
    this.supply = Math.round(d.startSupply + cfg.research.startSupply);
    this.rerolls = cfg.research.rerolls;
    this.waveIndex = 1;
    this.tide = WAVES[0].tide;

    if (cfg.snapshot) {
      this.restore(cfg.snapshot);
    }
    this.perks = cfg.perks ? [...cfg.perks] : [];
    for (const p of this.perks) this.perkStacks[p] = (this.perkStacks[p] ?? 0) + 1;
    if (cfg.freePerk) this.grantRandomPerk();

    this.enterPrep();
  }

  private reset() {
    for (const e of this.enemies) this.world.scene.remove(e.model.group);
    for (const t of this.towers) this.world.scene.remove(t.model.group);
    for (const p of this.projPool) this.world.scene.remove(p.mesh);
    for (const r of this.empRings) this.world.scene.remove(r.mesh);
    this.enemies = [];
    this.towers = [];
    this.towerBySlot.clear();
    this.projectiles = [];
    this.projPool = [];
    this.empRings = [];
    this.perks = [];
    this.perkStacks = {};
    this.boss = null;
    this.bossDefeated = 0;
    this.time = 0;
    this.elapsed = 0;
    this.kills = 0;
    this.leaked = 0;
    this.spawnQueue = [];
    this.healthBars.reset();
    this.fx.clear();
    this.skills.forEach((s) => (s.cd = 0));
    this.eliteSpeedBuff = 0;
  }

  private restore(s: CampaignSnapshot) {
    this.waveIndex = Math.max(1, s.wave);
    this.baseHp = s.baseHp;
    this.supply = s.supply;
    this.rerolls = s.rerolls;
    this.endless = s.endless;
    this.elapsed = s.elapsed;
    this.hpScaleBonus = s.hpScaleBonus;
    this.tide = this.tideForWave(this.waveIndex);
    for (const t of s.towers) this.rebuildTower(t);
  }

  private rebuildTower(t: TowerSnapshot) {
    const slot = SLOTS[t.slot];
    if (!slot) return;
    const tower = this.createTower(slot, t.tower, t.level, t.branch, t.priority);
    tower.invested = t.invested;
  }

  /** Hard reset used when returning to the menu. */
  resetPublic() {
    this.reset();
    this.phase = 'prep';
    this.waveIndex = 1;
    this.currentWave = null;
    this.supply = 0;
    this.baseHp = 0;
    this.elapsed = 0;
    this.tide = 'high';
  }

  // ------------------------------------------------------------ economy
  addSupply(n: number, reason?: string) {
    this.supply += n;
    void reason;
  }

  get sellRate() {
    return Math.min(0.95, this.research.sellRate);
  }

  // ------------------------------------------------------------ towers
  buildCost(type: TowerId): number {
    let cost = TOWERS[type].cost;
    if (this.hasPerk('cheap_build')) {
      cost *= this.towers.length === 0 ? 0.56 : 0.8;
    }
    return Math.round(cost);
  }

  canBuild(slot: number, type: TowerId): { ok: boolean; reason?: string } {
    if (this.towerBySlot.has(slot)) return { ok: false, reason: '该位置已有炮塔' };
    if (this.supply < this.buildCost(type)) return { ok: false, reason: '补给不足' };
    return { ok: true };
  }

  build(slot: number, type: TowerId): boolean {
    const chk = this.canBuild(slot, type);
    if (!chk.ok) {
      this.audio.sfxDeny();
      return false;
    }
    const cost = this.buildCost(type);
    this.supply -= cost;
    const def = SLOTS[slot];
    const t = this.createTower(def, type, 1, null, 'first');
    t.invested = cost;
    this.audio.sfxBuild();
    this.world.shake(0.12);
    this.fx.ring(new THREE.Vector3(def.x, slotGroundY(def) + 0.8, def.z), 0.6, 4.2, towerColor(type), 0.45);
    this.fx.pillar(new THREE.Vector3(def.x, slotGroundY(def) + 0.2, def.z), towerColor(type), 5);
    return true;
  }

  private createTower(
    slot: SlotDef,
    type: TowerId,
    level: number,
    branch: BranchId | null,
    priority: TargetPriority
  ): Tower {
    const def = TOWERS[type];
    const model = buildTowerModel(type, level, branch);
    const y = slotGroundY(slot) + (slot.tier === 'water' ? Math.max(1.6, -slotGroundY(slot) + 1.2) : 0.9);
    model.group.position.set(slot.x, y, slot.z);
    this.world.scene.add(model.group);
    const tower: Tower = {
      uid: uid++,
      slot: slot.id,
      type,
      def,
      level,
      branch,
      priority,
      invested: 0,
      pos: new THREE.Vector3(slot.x, y, slot.z),
      model,
      stats: getTowerStats(type, level, branch),
      cooldown: 0.35,
      aimYaw: 0,
      aimPitch: 0,
      spin: 0,
      disabledUntil: 0,
      shotCount: 0,
      charging: false,
      chargeT: 0,
      buffSpeed: 0,
      buffRange: 0,
      kills: 0,
      muzzleWorld: new THREE.Vector3(),
      recoil: 0,
    };
    this.towers.push(tower);
    this.towerBySlot.set(slot.id, tower);
    return tower;
  }

  upgrade(slot: number, branch?: BranchId): boolean {
    const t = this.towerBySlot.get(slot);
    if (!t) return false;
    if (t.level >= 5) return false;
    const next = t.level + 1;
    // 分支必须是该塔真实存在的 A/B 路线，非法值一律忽略，避免把塔升成“无分支”状态
    const validBranch: BranchId | undefined =
      branch && TOWERS[t.type].branches[branch] ? branch : undefined;
    if (next === 4 && !validBranch) return false;
    const cost = upgradeCost(t.type, next);
    if (this.supply < cost) {
      this.audio.sfxDeny();
      return false;
    }
    this.supply -= cost;
    t.invested += cost;
    const prevBranch = t.branch;
    t.level = next;
    if (next === 4 && validBranch) t.branch = validBranch;
    t.stats = getTowerStats(t.type, t.level, t.branch);
    this.refreshTowerModel(t);
    this.audio.sfxUpgrade();
    this.world.shake(0.1);
    const c = towerColor(t.type);
    this.fx.ring(t.pos.clone().setY(t.pos.y + 0.9), 0.5, 4.6, c, 0.5);
    this.fx.pillar(t.pos.clone().setY(t.pos.y + 0.2), c, 6.5);
    void prevBranch;
    return true;
  }

  private refreshTowerModel(t: Tower) {
    const parent = t.model.group.parent;
    const pos = t.model.group.position.clone();
    const rot = t.model.group.rotation.clone();
    if (parent) parent.remove(t.model.group);
    const m = buildTowerModel(t.type, t.level, t.branch);
    m.group.position.copy(pos);
    m.group.rotation.copy(rot);
    m.group.scale.set(0.6, 0.6, 0.6);
    m.head.rotation.y = t.aimYaw;
    t.model = m;
    this.world.scene.add(m.group);
    // pop animation
    const start = performance.now();
    const anim = () => {
      const k = Math.min(1, (performance.now() - start) / 320);
      const e = 1 + Math.sin(k * Math.PI) * 0.22;
      const s = (0.6 + 0.4 * k) * TOWER_SCALE;
      m.group.scale.set(s * e, s * e, s * e);
      if (k < 1) requestAnimationFrame(anim);
      else m.group.scale.setScalar(TOWER_SCALE);
    };
    anim();
  }

  sellValue(slot: number): number {
    const t = this.towerBySlot.get(slot);
    if (!t) return 0;
    return Math.round(t.invested * this.sellRate);
  }

  sell(slot: number): boolean {
    const t = this.towerBySlot.get(slot);
    if (!t) return false;
    const refund = this.sellValue(slot);
    this.supply += refund;
    this.world.scene.remove(t.model.group);
    this.towers = this.towers.filter((x) => x !== t);
    this.towerBySlot.delete(slot);
    this.audio.sfxSell();
    this.fx.ring(t.pos.clone(), 0.5, 3.4, 0xffaa66, 0.4);
    return true;
  }

  setPriority(slot: number, p: TargetPriority) {
    const t = this.towerBySlot.get(slot);
    if (t) t.priority = p;
  }

  // ------------------------------------------------------------ perks
  hasPerk(id: string): boolean {
    return (this.perkStacks[id] ?? 0) > 0;
  }

  private grantRandomPerk() {
    const pool = this.availablePerks();
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    this.addPerk(pick.id);
  }

  addPerk(id: string) {
    const def = PERK_BY_ID.get(id);
    if (!def) return;
    const cur = this.perkStacks[id] ?? 0;
    if (cur >= def.maxStacks) return;
    this.perkStacks[id] = cur + 1;
    this.perks.push(id);
    this.applyPerkImmediate(id);
  }

  private applyPerkImmediate(id: string) {
    if (id === 'base_plate') this.maxBaseHp += 0;
    // stats are recomputed on demand in getters, nothing else needed
  }

  availablePerks(): { id: string; def: (typeof PERKS)[number] }[] {
    const out: { id: string; def: (typeof PERKS)[number] }[] = [];
    for (const p of PERKS) {
      const cur = this.perkStacks[p.id] ?? 0;
      if (cur >= p.maxStacks) continue;
      if (p.needsTower) {
        const count = this.towers.filter((t) => t.type === p.needsTower!.id).length;
        if (count < p.needsTower.count) continue;
      }
      out.push({ id: p.id, def: p });
    }
    return out;
  }

  rollPerkChoices(count = 3): string[] {
    const pool = this.availablePerks().slice();
    const picks: string[] = [];
    // weight by whether player owns relevant towers
    const weighted: { id: string; w: number }[] = pool.map((p) => {
      let w = p.def.weight;
      if (p.def.needsTower) w *= 1.6;
      if (p.def.tag === 'economy' && this.supply > 400) w *= 0.7;
      if (p.def.tag === 'defense' && this.baseHp < this.maxBaseHp * 0.5) w *= 1.7;
      return { id: p.id, w };
    });
    while (picks.length < count && weighted.length) {
      const total = weighted.reduce((a, b) => a + b.w, 0);
      let r = Math.random() * total;
      let idx = 0;
      for (let i = 0; i < weighted.length; i++) {
        r -= weighted[i].w;
        if (r <= 0) {
          idx = i;
          break;
        }
      }
      picks.push(weighted[idx].id);
      weighted.splice(idx, 1);
    }
    return picks;
  }

  // ------------------------------------------------------------ waves
  private tideForWave(wave: number): Tide {
    if (wave <= TOTAL_WAVES) return WAVES[Math.max(0, wave - 1)].tide;
    const last = WAVES[TOTAL_WAVES - 1].tide;
    return wave % 4 < 2 ? last : last === 'high' ? 'low' : 'high';
  }

  waveDef(wave: number): WaveDef {
    if (wave <= TOTAL_WAVES) return WAVES[wave - 1];
    // endless procedural
    const over = wave - TOTAL_WAVES;
    const pool: EnemyId[] = ['grunt', 'crab', 'turtle', 'shield', 'repair', 'drone', 'jelly', 'skiff'];
    const groups: WaveGroup[] = [];
    const count = 4 + Math.min(6, Math.floor(over / 2));
    for (let i = 0; i < count; i++) {
      const e = pool[Math.floor(Math.random() * pool.length)];
      groups.push({
        enemy: e,
        count: 4 + Math.floor(Math.random() * 6) + Math.floor(over / 3),
        interval: 0.4 + Math.random() * 0.7,
        delay: i * 2.4,
      });
    }
    const bossEvery = 5;
    const isBoss = over % bossEvery === 0;
    if (isBoss) {
      const bosses: EnemyId[] = ['boss_hermit', 'boss_ray', 'boss_leviathan'];
      const b = bosses[Math.floor(over / bossEvery) % 3];
      groups.unshift({ enemy: b, count: 1, interval: 1, delay: 1 });
    }
    return {
      index: wave,
      tide: this.tideForWave(wave),
      hpScale: 7.0 * Math.pow(1.13, over),
      reward: 200 + over * 18,
      note: isBoss ? '无尽模式：强化 Boss 出现。' : '无尽模式：敌群持续增强。',
      groups,
    };
  }

  nextWavePreview(): WaveDef {
    return this.waveDef(this.waveIndex);
  }

  private enterPrep() {
    this.phase = 'prep';
    const d = DIFFICULTY[this.difficulty];
    this.prepTotal = d.prepTime;
    this.prepTimer = d.prepTime;
    this.currentWave = null;
    this.tide = this.tideForWave(this.waveIndex);
    const w = this.nextWavePreview();
    this.world.setActiveRoutes(
      GROUND_ROUTE[w.tide],
      w.groups.some((g) => g.enemy === 'drone' || g.enemy === 'boss_ray'),
      w.groups.some((g) => g.enemy === 'skiff')
    );
    this.hooks.onTideChange?.(w.tide);
  }

  earlyBonus(): number {
    const bonus = Math.round(Math.min(ECONOMY.earlyCallMax, this.prepTimer * ECONOMY.earlyCallPerSecond));
    return this.hasPerk('early_bonus') ? bonus * 2 : bonus;
  }

  callWave(early = true) {
    if (this.phase !== 'prep') return;
    if (early && this.prepTimer > 0.5) {
      this.supply += this.earlyBonus();
    }
    this.startWave();
  }

  private startWave() {
    const w = this.nextWavePreview();
    this.currentWave = w;
    this.phase = 'wave';
    this.tide = w.tide;
    this.spawnQueue = w.groups.map((g) => ({
      group: g,
      remaining: g.count,
      timer: g.delay,
      interval: g.interval,
    }));
    this.waveSpawnDone = false;
    this.spawnedCount = 0;
    this.totalEnemies = w.groups.reduce((a, g) => a + g.count, 0);
    this.world.setActiveRoutes(
      GROUND_ROUTE[w.tide],
      w.groups.some((g) => g.enemy === 'drone' || g.enemy === 'boss_ray'),
      w.groups.some((g) => g.enemy === 'skiff')
    );
    this.hooks.onWaveStart?.(w.index);
    this.hooks.onTideChange?.(w.tide);
    this.audio.sfxWaveStart();
  }

  private waveFinished() {
    if (this.phase !== 'wave') return;
    const w = this.currentWave!;
    this.phase = 'prep';
    const bonus = Math.round((ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave * w.index) * this.research.waveBonusMult * DIFFICULTY[this.difficulty].rewardMult);
    this.supply += bonus + w.reward;
    this.audio.sfxWaveClear();
    if (this.hasPerk('wave_repair')) {
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + 1 * (this.perkStacks['wave_repair'] ?? 1));
    }
    if (this.research.tideShield && w.index % 5 === 0) {
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + 2);
    }
    this.hooks.onWaveClear?.(w.index);
    this.waveIndex++;

    if (!this.endless && w.index >= TOTAL_WAVES) {
      this.phase = 'won';
      this.hooks.onVictory?.();
      return;
    }
    if (PERK_WAVES.includes(w.index)) {
      this.pendingPerkWave = w.index;
      this.phase = 'perk';
      const choices = this.rollPerkChoices(3);
      this.hooks.onPerkOffer?.(choices);
      return;
    }
    this.enterPrep();
  }

  choosePerk(id: string) {
    this.addPerk(id);
    this.pendingPerkWave = 0;
    this.audio.sfxUpgrade();
    this.enterPrep();
  }

  rerollPerks(): string[] | null {
    if (this.rerolls <= 0) return null;
    this.rerolls--;
    return this.rollPerkChoices(3);
  }

  // ------------------------------------------------------------ skills
  skillReady(id: string): boolean {
    const s = this.skills.find((x) => x.id === id);
    return !!s && s.cd <= 0;
  }

  skillCooldown(id: string): number {
    const s = this.skills.find((x) => x.id === id);
    return s ? Math.max(0, s.cd) : 0;
  }

  skillMaxCooldown(id: string): number {
    const def = SKILL_BY_ID.get(id as 'airstrike');
    if (!def) return 1;
    let cd = def.cooldown * this.research.skillCdMult;
    if (id === 'airstrike' && this.hasPerk('skill_air')) cd *= 0.65;
    return cd;
  }

  castSkill(id: string, point?: THREE.Vector3): boolean {
    const s = this.skills.find((x) => x.id === id);
    if (!s || s.cd > 0) return false;
    const def = s.def;
    const power = this.research.skillPower * (this.hasPerk('skill_air') && id === 'airstrike' ? 1.5 : 1);

    if (id === 'airstrike') {
      if (!point) return false;
      s.cd = this.skillMaxCooldown(id);
      this.audio.sfxSkillAir();
      const dmg = ((def.damage ?? 200) + (def.damagePerWave ?? 0) * this.waveIndex) * power;
      const radius = def.radius;
      const pos = point.clone();
      // telegraph
      this.telegraph(pos, radius, 0xff6b4a, def.telegraph, () => {
        this.audio.sfxExplosion(true);
        this.fx.explosion(pos, radius * 0.8, 0xff8a3c, true);
        this.fx.ring(pos.clone().setY(pos.y + 0.4), radius * 0.3, radius * 2.2, 0xffd9a0, 0.55);
        this.world.shake(0.75);
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = e.pos.distanceTo(pos);
          if (d <= radius + e.radius) {
            const falloff = 1 - Math.min(0.5, d / (radius * 2.6));
            this.damageEnemy(e, dmg * falloff, { source: 'skill', armorPen: 0.5, isHeavy: true, color: 0xffb066 });
          }
        }
      });
      return true;
    }
    if (id === 'freeze') {
      if (!point) return false;
      s.cd = this.skillMaxCooldown(id);
      this.audio.sfxSkillFreeze();
      const radius = def.radius * (this.hasPerk('skill_frost') ? 1.3 : 1);
      const pos = point.clone();
      const freeze = (def.freezeDuration ?? 1) + (this.hasPerk('skill_frost') ? 0.8 : 0);
      this.telegraph(pos, radius, 0x9fe9ff, def.telegraph, () => {
        this.fx.ring(pos.clone().setY(pos.y + 0.3), radius * 0.4, radius * 1.9, 0x9fe9ff, 0.5);
        this.fx.ring(pos.clone().setY(pos.y + 0.3), radius * 0.2, radius * 1.3, 0xe8fbff, 0.4);
        this.world.shake(0.28);
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          this.fx.ice(new THREE.Vector3(pos.x + Math.cos(a) * radius * 0.8, pos.y + 0.6, pos.z + Math.sin(a) * radius * 0.8), 1.2);
        }
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (e.pos.distanceTo(pos) <= radius + e.radius) {
            this.applySlow(e, def.slowFactor ?? 0.6, def.slowDuration ?? 3);
            if (!e.def.boss) this.applyFreeze(e, freeze);
            else this.applyFreeze(e, freeze * 0.25);
            this.fx.ice(e.pos.clone().setY(e.pos.y + 0.8), 1);
          }
        }
      });
      return true;
    }
    if (id === 'repair') {
      const heal = Math.round((def.heal ?? 4) + this.research.repairBonus);
      if (this.baseHp >= this.maxBaseHp) {
        this.hooks.onNotify?.('基地耐久已满', 'warn');
        return false;
      }
      s.cd = this.skillMaxCooldown(id) * this.research.repairCdMult;
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + heal);
      this.audio.sfxSkillRepair();
      this.fx.ring(BASE_POS.clone().setY(3), 1, 16, 0x7dffb0, 0.7);
      this.fx.pillar(BASE_POS.clone().setY(2), 0x7dffb0, 10);
      this.hooks.onNotify?.(`应急维修 +${heal} 耐久`, 'good');
      return true;
    }
    return false;
  }

  private telegraph(pos: THREE.Vector3, radius: number, color: number, delay: number, cb: () => void) {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.92, radius, 40), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos).setY(pos.y + 0.35);
    this.world.scene.add(ring);
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0, radius * 0.92, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
    );
    inner.rotation.x = -Math.PI / 2;
    inner.position.copy(ring.position);
    this.world.scene.add(inner);
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / (delay * 1000));
      mat.opacity = 0.18 + Math.sin(k * Math.PI * 6) * 0.1 + k * 0.3;
      ring.scale.setScalar(0.6 + k * 0.4);
      (inner.material as THREE.MeshBasicMaterial).opacity = 0.05 + k * 0.18;
      if (k < 1) {
        requestAnimationFrame(tick);
      } else {
        this.world.scene.remove(ring);
        this.world.scene.remove(inner);
        ring.geometry.dispose();
        inner.geometry.dispose();
        mat.dispose();
        (inner.material as THREE.Material).dispose();
        cb();
      }
    };
    tick();
  }

  // ------------------------------------------------------------ enemies
  private spawnEnemy(type: EnemyId, route: RouteId) {
    const def = ENEMIES[type];
    const path = PATHS[route] ?? PATHS[GROUND_ROUTE[this.tide]];
    // Boss 的基础血量已按出场波次单独调过，不再乘波次血量曲线（否则第 20 波会变成数十万血）；
    // 无尽模式里则用出场次数做一个温和的线性补偿。
    const diffMult = DIFFICULTY[this.difficulty].hpMult * (1 + this.hpScaleBonus);
    const over = Math.max(0, (this.currentWave?.index ?? 1) - TOTAL_WAVES);
    const hpScale = def.boss
      ? diffMult * (1 + over * 0.1)
      : (this.currentWave?.hpScale ?? 1) * diffMult;
    const hp = def.hp * hpScale;
    const shield = def.shield * hpScale;
    const model = buildEnemyModel(type, def);
    const e: Enemy = {
      uid: uid++,
      type,
      def,
      hp,
      maxHp: hp,
      shield,
      maxShield: shield,
      armor: def.armor,
      speed: def.speed * DIFFICULTY[this.difficulty].speedMult,
      route,
      path,
      dist: 0,
      pos: new THREE.Vector3(),
      radius: def.radius * 1.18,
      flying: def.flying,
      slowFactor: 0,
      slowUntil: 0,
      freezeUntil: 0,
      stunUntil: 0,
      vulnAmt: 0,
      vulnUntil: 0,
      burnDps: 0,
      burnUntil: 0,
      markAmt: 0,
      markUntil: 0,
      ccResist: 0,
      alive: true,
      model,
      hitPunch: 0,
      bobPhase: Math.random() * 10,
      bossPhase: 1,
      bossTimer: 4,
      bossState: 'idle',
      bossVuln: 0,
      firstHit: true,
      splashed: false,
      spawnT: 0,
      empUntil: 0,
    };
    const p0 = pathAt(path, 0);
    e.pos.set(p0.x, p0.y + (def.flying ? 6.5 : 0), p0.z);
    model.group.position.copy(e.pos);
    model.group.scale.setScalar(0.01);
    this.world.scene.add(model.group);
    this.enemies.push(e);
    this.spawnedCount++;
    if (def.boss) {
      this.boss = e;
      this.hooks.onBossSpawn?.(e);
      this.audio.sfxBossRoar();
      this.fx.pillar(e.pos.clone(), 0xff5a3c, 16);
      this.world.shake(0.5);
    }
    return e;
  }

  private applySlow(e: Enemy, factor: number, duration: number) {
    if (!e.alive) return;
    let f = factor;
    if (e.def.slowResist) f *= 1 - e.def.slowResist;
    if (e.def.boss) f *= 1 - e.ccResist;
    if (this.hasPerk('slow_amp')) f = Math.min(0.86, f + 0.04 * (this.perkStacks['slow_amp'] ?? 1));
    e.slowFactor = Math.max(e.slowFactor, Math.min(0.86, f));
    e.slowUntil = Math.max(e.slowUntil, this.time + duration);
    if (e.def.boss) e.ccResist = Math.min(TUNING.bossCcResistMax, e.ccResist + TUNING.bossCcResistStep * 0.5);
  }

  private applyFreeze(e: Enemy, duration: number) {
    if (!e.alive) return;
    let d = duration;
    if (e.def.boss) {
      d *= 1 - e.ccResist;
      e.ccResist = Math.min(TUNING.bossCcResistMax, e.ccResist + TUNING.bossCcResistStep);
    }
    if (d <= 0.05) return;
    e.freezeUntil = Math.max(e.freezeUntil, this.time + d);
    this.fx.ice(e.pos.clone().setY(e.pos.y + 0.9), 0.8);
  }

  private applyVulnerable(e: Enemy, amt: number, duration: number) {
    e.vulnAmt = Math.min(TUNING.vulnCap, Math.max(e.vulnAmt, amt));
    e.vulnUntil = Math.max(e.vulnUntil, this.time + duration);
  }

  isFrozen(e: Enemy) {
    return e.freezeUntil > this.time || e.stunUntil > this.time;
  }
  isSlowed(e: Enemy) {
    return e.slowUntil > this.time && e.slowFactor > 0.01;
  }

  /** Core damage application. Returns the damage actually dealt. */
  damageEnemy(
    e: Enemy,
    amount: number,
    opts: {
      armorPen?: number;
      source?: 'tower' | 'skill' | 'perk' | 'burn' | 'shatter';
      color?: number;
      isHeavy?: boolean;
      tower?: Tower;
      isCrit?: boolean;
      towerId?: TowerId;
      showNumber?: boolean;
    } = {}
  ): number {
    if (!e.alive || amount <= 0) return 0;
    let dmg = amount;

    // multipliers
    if (e.vulnUntil > this.time) dmg *= 1 + e.vulnAmt;
    if (e.markUntil > this.time) dmg *= 1 + e.markAmt;
    if (this.hasPerk('frost_brittle') && (this.isSlowed(e) || this.isFrozen(e))) {
      dmg *= 1 + 0.18 * (this.perkStacks['frost_brittle'] ?? 1);
    }
    if (this.hasPerk('slow_amp') && this.isSlowed(e)) dmg *= 1 + 0.1 * (this.perkStacks['slow_amp'] ?? 1);
    if (e.bossVuln > this.time) dmg *= 2.2;

    // shield first
    let shieldDmg = 0;
    if (e.shield > 0) {
      const mult = opts.towerId === 'arc' ? opts.tower?.stats.shieldMult ?? 2.2 : 1;
      shieldDmg = dmg * mult;
      const absorbed = Math.min(e.shield, shieldDmg);
      e.shield -= absorbed;
      if (e.shield <= 0.001) {
        e.shield = 0;
        this.onShieldBreak(e, opts);
      }
      if (shieldDmg > absorbed) {
        dmg = (shieldDmg - absorbed) / mult;
      } else {
        dmg = 0;
      }
      if (opts.showNumber !== false && absorbed > 1) {
        this.fx.damageNumber(e.pos.clone().setY(e.pos.y + e.radius + 1.1), absorbed, 'shield');
      }
    }

    if (dmg > 0) {
      const pen = Math.min(1, opts.armorPen ?? 0);
      const effArmor = e.armor * (1 - pen);
      dmg = Math.max(dmg * TUNING.minDamageFraction, dmg - effArmor);
      if (e.def.boss && e.bossState === 'shell') dmg *= 1.0;
      e.hp -= dmg;
      e.hitPunch = Math.min(0.32, e.hitPunch + 0.12);
      if (opts.showNumber !== false && dmg >= 1) {
        this.fx.damageNumber(e.pos.clone().setY(e.pos.y + e.radius + 1.1), dmg, opts.isCrit ? 'crit' : 'normal');
      }
      // frost shatter synergy
      if (opts.isHeavy && this.isFrozen(e)) {
        this.triggerShatter(e, dmg, opts);
      }
    }

    if (e.hp <= 0) this.killEnemy(e, opts);
    return dmg + shieldDmg;
  }

  private onShieldBreak(e: Enemy, opts: { tower?: Tower; towerId?: TowerId; color?: number }) {
    this.audio.sfxShieldBreak();
    this.fx.hit(e.pos.clone().setY(e.pos.y + 1), 0x66d9ff, 2);
    this.fx.ring(e.pos.clone().setY(e.pos.y + 0.6), 0.6, 3.4, 0x66d9ff, 0.35);
    if (opts.towerId === 'arc' && opts.tower) {
      const st = opts.tower.stats;
      if (st.vulnerable > 0) {
        this.applyVulnerable(e, st.vulnerable, st.vulnerableDuration);
        this.fx.damageNumber(e.pos.clone().setY(e.pos.y + 2.2), st.vulnerable * 100, 'crit');
      }
    }
  }

  private triggerShatter(e: Enemy, baseDmg: number, opts: { color?: number; towerId?: TowerId }) {
    const mult = TUNING.shatterMult * (this.hasPerk('shatter') ? 1.7 : 1);
    const radius = TUNING.shatterRadius * (this.hasPerk('shatter') ? 1.4 : 1);
    const dmg = baseDmg * mult;
    this.audio.sfxShatter();
    this.fx.ice(e.pos.clone().setY(e.pos.y + 0.9), 1.4);
    this.fx.ring(e.pos.clone().setY(e.pos.y + 0.4), 0.5, radius * 1.8, 0xd8f4ff, 0.32);
    for (const other of this.enemies) {
      if (!other.alive) continue;
      const d = other.pos.distanceTo(e.pos);
      if (d <= radius + other.radius) {
        const falloff = other === e ? 1 : 0.6;
        this.damageEnemy(other, dmg * falloff, {
          source: 'shatter',
          armorPen: 0.4,
          color: 0xd8f4ff,
          towerId: opts.towerId,
        });
      }
    }
  }

  private killEnemy(e: Enemy, opts: { tower?: Tower; towerId?: TowerId; color?: number } = {}) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    this.kills++;
    const bounty = Math.round(e.def.bounty * DIFFICULTY[this.difficulty].bountyMult * this.research.bountyMult * (this.hasPerk('eco_salvage') ? 1 + 0.3 * (this.perkStacks['eco_salvage'] ?? 1) : 1));
    this.supply += bounty;
    if (opts.tower) opts.tower.kills++;

    const big = !!e.def.boss;
    this.fx.explosion(e.pos.clone().setY(e.pos.y + e.radius * 0.8), e.radius * (big ? 2.6 : 1.2), opts.color ?? e.def.accent, big);
    this.audio.sfxExplosion(big);
    if (big) {
      this.world.shake(1.2);
      this.bossDefeated++;
      this.hooks.onBossDefeated?.(e);
      this.fx.pillar(e.pos.clone(), 0xffd9a0, 22);
      if (this.boss === e) this.boss = null;
    } else if (e.def.elite) {
      this.world.shake(0.22);
    }

    // elite hunter perk
    if (this.hasPerk('elite_hunter') && (e.def.elite || e.def.boss)) {
      this.eliteSpeedBuff = Math.min(0.24, this.eliteSpeedBuff + 0.12);
      this.eliteSpeedUntil = this.time + 6;
    }

    // arc discharge perk
    if (this.hasPerk('arc_discharge') && opts.towerId === 'arc') {
      const dmg = 26 * Math.pow(1.35, this.waveIndex);
      this.fx.beam(e.pos.clone(), e.pos.clone().setY(e.pos.y + 0.1), 0xb98bff, 0.2, 0.1);
      for (const other of this.enemies) {
        if (!other.alive) continue;
        if (other.pos.distanceTo(e.pos) <= 6) {
          this.damageEnemy(other, dmg, { source: 'perk', armorPen: 0.6, color: 0xb98bff, towerId: 'arc' });
          this.fx.beam(e.pos.clone().setY(e.pos.y + 0.8), other.pos.clone().setY(other.pos.y + 0.8), 0xb98bff, 0.12, 0.12);
        }
      }
    }

    // split
    if (e.def.splitInto) {
      const { id, count } = e.def.splitInto;
      for (let i = 0; i < count; i++) {
        const child = this.spawnEnemy(id, e.route);
        child.dist = Math.max(0, e.dist - 1.2 - i * 0.8);
        const p = pathAt(child.path, child.dist);
        child.pos.set(p.x + (Math.random() - 0.5) * 1.2, p.y + 0.2, p.z + (Math.random() - 0.5) * 1.2);
        child.hp = child.maxHp;
      }
    }
    this.world.scene.remove(e.model.group);
    this.enemies = this.enemies.filter((x) => x !== e);
    if (this.boss === e) this.boss = null;
  }

  private leak(e: Enemy) {
    let dmg = e.def.leak;
    if (this.hasPerk('base_plate')) dmg = Math.max(1, dmg - 2);
    dmg = Math.max(1, dmg - this.research.leakReduction);
    this.baseHp -= dmg;
    this.leaked++;
    this.audio.sfxBaseHit();
    this.world.shake(0.4);
    this.hooks.onBaseHit?.(dmg, this.baseHp);
    this.fx.explosion(BASE_POS.clone().setY(4), 3, 0xff4d3d, false);
    if (this.world.shieldDome) {
      const u = this.world.shieldDome.material.uniforms;
      u.uColor.value.setHex(0xff4d3d);
      window.setTimeout(() => {
        if (this.world.shieldDome) this.world.shieldDome.material.uniforms.uColor.value.setHex(0x53e0ff);
      }, 420);
    }
    e.alive = false;
    this.world.scene.remove(e.model.group);
    this.enemies = this.enemies.filter((x) => x !== e);
    if (this.boss === e) this.boss = null;
    if (this.baseHp <= 0) {
      this.baseHp = 0;
      this.phase = 'lost';
      this.hooks.onDefeat?.();
    }
  }

  // ------------------------------------------------------------ targeting
  private validTarget(t: Tower, e: Enemy): boolean {
    if (!e.alive) return false;
    if (e.flying && t.def.targets === 'ground') return false;
    if (!e.flying && t.def.targets === 'air') return false;
    const r = t.stats.range * (1 + t.buffRange);
    return e.pos.distanceTo(t.pos) <= r + e.radius;
  }

  private pickTarget(t: Tower): Enemy | null {
    let best: Enemy | null = null;
    let bestScore = -Infinity;
    for (const e of this.enemies) {
      if (!this.validTarget(t, e)) continue;
      // 不同航线的 dist 绝对值不可比（空中航线比地面短得多），统一换成“推进进度”：
      // progress 0 = 刚出生，1 = 已经贴到基地。
      const progress = e.dist / Math.max(1, e.path.length);
      let score = 0;
      // Boss 默认享有锁定权重：否则杂兵会一直“抢仇恨”，Boss 战毫无压力。
      // 权重只在“最近基地/最后方”两种默认优先级上生效，玩家显式选择其他优先级时尊重其意图。
      const bossBias = e.def.boss && (t.priority === 'first' || t.priority === 'last') ? 0.55 : 0;
      switch (t.priority) {
        case 'first':
          // 最靠近基地 = 推进进度最大
          score = progress + bossBias;
          break;
        case 'last':
          score = -progress + bossBias;
          break;
        case 'strong':
          score = e.hp + e.shield;
          break;
        case 'fast':
          score = e.speed * (e.slowUntil > this.time ? 1 - e.slowFactor : 1);
          break;
        case 'air':
          score = (e.flying ? 10000 : 0) + progress;
          break;
        case 'shield':
          score = (e.shield > 0 ? 10000 : 0) + progress;
          break;
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  // ------------------------------------------------------------ update
  update(dt: number) {
    if (this.phase === 'won' || this.phase === 'lost') {
      this.updateVisuals(dt, false);
      return;
    }
    if (this.phase === 'perk') {
      this.updateVisuals(dt, false);
      return;
    }
    this.time += dt;
    this.elapsed += dt;

    if (this.phase === 'prep') {
      this.prepTimer -= dt;
      if (this.prepTimer <= 0) this.startWave();
    }

    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateAuras();
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateBosses(dt);
    this.updateSkillCooldowns(dt);
    this.updateBurn(dt);
    this.updateVisuals(dt, true);

    if (this.phase === 'wave' && this.waveSpawnDone && this.enemies.length === 0) {
      this.waveFinished();
    }
    if (this.eliteSpeedUntil > 0 && this.time > this.eliteSpeedUntil) {
      this.eliteSpeedBuff = 0;
      this.eliteSpeedUntil = 0;
    }
  }

  private updateSpawning(dt: number) {
    if (this.phase !== 'wave' || this.waveSpawnDone) return;
    let anyLeft = false;
    for (const q of this.spawnQueue) {
      if (q.remaining <= 0) continue;
      anyLeft = true;
      q.timer -= dt;
      while (q.timer <= 0 && q.remaining > 0) {
        const route = q.group.route ?? (ENEMIES[q.group.enemy].flying ? 'air' : GROUND_ROUTE[this.tide]);
        this.spawnEnemy(q.group.enemy, route);
        q.remaining--;
        q.timer += q.interval;
      }
      if (q.remaining > 0) anyLeft = true;
    }
    if (!anyLeft) this.waveSpawnDone = true;
  }

  private updateEnemies(dt: number) {
    const t = this.time;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      e.spawnT += dt;

      // spawn pop
      if (e.spawnT < 0.45) {
        const k = Math.min(1, e.spawnT / 0.35);
        const s = e.def.boss ? 1 : k;
        e.model.group.scale.setScalar(ENEMY_SCALE * s * (1 + Math.sin(k * Math.PI) * 0.12));
      }

      // status expiry
      if (e.slowUntil < t) e.slowFactor = 0;
      if (e.vulnUntil < t) e.vulnAmt = 0;
      if (e.markUntil < t) e.markAmt = 0;
      if (e.ccResist > 0) e.ccResist = Math.max(0, e.ccResist - TUNING.bossCcResistDecay * dt);

      const frozen = e.freezeUntil > t;
      const stunned = e.stunUntil > t;
      let speedMul = 1;
      if (e.slowUntil > t) speedMul *= 1 - e.slowFactor;
      if (frozen || stunned) speedMul = 0;
      if (e.empUntil > t) speedMul *= 0.4;
      if (this.eliteSpeedBuff > 0) speedMul *= 1 + this.eliteSpeedBuff * 0;

      let speed = e.speed * speedMul;
      if (e.def.boss) speed *= this.bossSpeedFactor(e);

      e.dist += speed * dt;
      if (e.dist >= e.path.length) {
        this.leak(e);
        continue;
      }
      const p = pathAt(e.path, e.dist);
      const targetY = e.flying ? p.y + 6.5 + Math.sin(t * 1.6 + e.bobPhase) * 0.55 : Math.max(p.y, this.world.waterLevel - 0.75) + 0.05;
      e.pos.x = p.x;
      e.pos.z = p.z;
      e.pos.y += (targetY - e.pos.y) * Math.min(1, dt * 8);

      // punch + facing
      e.hitPunch = Math.max(0, e.hitPunch - dt * 1.8);
      const punch = 1 + e.hitPunch * 0.5;
      e.model.group.position.copy(e.pos);
      e.model.group.scale.setScalar(ENEMY_SCALE * punch);
      const next = pathAt(e.path, Math.min(e.path.length, e.dist + 1.2));
      const yaw = Math.atan2(next.x - p.x, next.z - p.z);
      e.model.group.rotation.y = yaw;

      animateEnemy(e.model, e.type, t + e.bobPhase, speed > 0.05);

      // shield visual
      if (e.model.shieldMesh) {
        e.model.shieldMesh.visible = e.shield > 0;
        const mat = e.model.shieldMesh.material as THREE.MeshStandardMaterial;
        mat.opacity = 0.10 + 0.18 * (e.shield / Math.max(1, e.maxShield)) + Math.sin(t * 4) * 0.03;
      }

      // frozen tint via emissive-ish sprite pulse
      if (frozen && Math.random() < dt * 6) {
        this.fx.ice(e.pos.clone().setY(e.pos.y + 0.6), 0.35);
      }

      // water splash when moving through shallow water
      if (!e.flying && Math.random() < dt * (e.speed > 0 ? 3 : 0)) {
        const under = this.world.waterLevel - p.y;
        if (under > 0.1) {
          this.fx.splash(e.pos.clone().setY(this.world.waterLevel + 0.1), Math.min(1, under * 0.5));
        }
      }

      // repair aura
      if (e.def.healRate && e.def.healRadius) {
        for (const other of this.enemies) {
          if (other === e || !other.alive) continue;
          if (other.pos.distanceTo(e.pos) <= e.def.healRadius) {
            if (other.hp < other.maxHp) {
              other.hp = Math.min(other.maxHp, other.hp + e.def.healRate * dt);
              if (Math.random() < dt * 2) this.fx.damageNumber(other.pos.clone().setY(other.pos.y + 2), e.def.healRate * dt * 8, 'heal');
            }
          }
        }
      }
    }
  }

  private bossSpeedFactor(e: Enemy): number {
    if (e.type === 'boss_leviathan') {
      if (e.bossState === 'charge') return 3.1;
      if (e.bossState === 'telegraph') return 0.15;
      if (e.bossState === 'emp') return 0.4;
    }
    if (e.type === 'boss_ray' && e.bossState === 'dive') return 2.0;
    // 召唤护盾无人机时悬停，给玩家一个集中输出的窗口
    if (e.type === 'boss_ray' && e.bossState === 'summon') return 0.25;
    if (e.type === 'boss_hermit' && e.bossState === 'shell') return 0.35;
    return 1;
  }

  private updateBosses(dt: number) {
    for (const e of this.enemies) {
      if (!e.def.boss || !e.alive) continue;
      e.bossTimer -= dt;
      const hpFrac = e.hp / e.maxHp;

      if (e.type === 'boss_hermit') {
        if (e.bossState === 'idle' && e.bossTimer <= 0) {
          e.bossState = 'shell';
          e.bossTimer = 4.2;
          e.bossVuln = this.time + 4.2;
          if (e.model.shell) e.model.shell.visible = true;
          this.hooks.onNotify?.('寄居蟹甲壳开启！弱点暴露', 'good');
          this.fx.ring(e.pos.clone().setY(e.pos.y + 1), 1, 8, 0xffd166, 0.5);
          this.audio.sfxShieldBreak();
        } else if (e.bossState === 'shell' && e.bossTimer <= 0) {
          e.bossState = 'idle';
          e.bossTimer = 9;
          e.bossVuln = 0;
          if (e.model.shell) e.model.shell.visible = false;
        }
        // summon at thresholds
        if (e.bossPhase === 1 && hpFrac < 0.66) {
          e.bossPhase = 2;
          this.hooks.onBossPhase?.(e, 2);
          this.summonAdds(e, 'crab', 4);
        } else if (e.bossPhase === 2 && hpFrac < 0.33) {
          e.bossPhase = 3;
          this.hooks.onBossPhase?.(e, 3);
          this.summonAdds(e, 'turtle', 2);
        }
      } else if (e.type === 'boss_ray') {
        if (e.bossState === 'idle' && e.bossTimer <= 0) {
          e.bossState = 'summon';
          e.bossTimer = 1.6;
          this.hooks.onNotify?.('机械鳐鱼召唤护盾无人机', 'warn');
          this.fx.pillar(e.pos.clone(), 0x66d9ff, 12);
        } else if (e.bossState === 'summon' && e.bossTimer <= 0) {
          e.bossState = 'dive';
          e.bossTimer = 3.2;
          this.summonAdds(e, 'shield', 3, 'air');
          this.summonAdds(e, 'drone', 2, 'air');
        } else if (e.bossState === 'dive' && e.bossTimer <= 0) {
          e.bossState = 'idle';
          e.bossTimer = 8.5;
        }
        if (e.bossPhase === 1 && hpFrac < 0.5) {
          e.bossPhase = 2;
          this.hooks.onBossPhase?.(e, 2);
          e.shield = e.maxShield = e.maxShield * 0.8;
          this.hooks.onNotify?.('机械鳐鱼强化护盾', 'warn');
        }
      } else if (e.type === 'boss_leviathan') {
        const phase = hpFrac > 0.66 ? 1 : hpFrac > 0.33 ? 2 : 3;
        if (phase !== e.bossPhase) {
          e.bossPhase = phase;
          this.hooks.onBossPhase?.(e, phase);
          this.hooks.onNotify?.(`深海巨兽进入第 ${phase} 阶段`, 'warn');
          this.world.shake(0.8);
          this.fx.explosion(e.pos.clone().setY(e.pos.y + 2), 6, 0xff4d3d, true);
          this.audio.sfxBossRoar();
          e.bossState = 'idle';
          e.bossTimer = 2.2;
        }
        if (e.bossTimer <= 0) {
          if (e.bossState === 'idle') {
            if (phase === 1) {
              e.bossState = 'summon';
              e.bossTimer = 1.4;
            } else if (phase === 2) {
              e.bossState = 'emp';
              e.bossTimer = 1.6;
              this.startEmp(e);
            } else {
              e.bossState = 'telegraph';
              e.bossTimer = 1.3;
              this.hooks.onNotify?.('巨兽蓄力冲锋！准备应对', 'warn');
              this.fx.ring(e.pos.clone().setY(e.pos.y + 0.5), 2, 16, 0xff4d3d, 1.2);
            }
          } else if (e.bossState === 'summon') {
            this.summonAdds(e, phase >= 3 ? 'drone' : 'grunt', 4);
            e.bossState = 'idle';
            e.bossTimer = phase >= 3 ? 7 : 9;
          } else if (e.bossState === 'emp') {
            e.bossState = 'idle';
            e.bossTimer = 9;
          } else if (e.bossState === 'telegraph') {
            e.bossState = 'charge';
            e.bossTimer = 2.6;
            this.world.shake(0.5);
          } else if (e.bossState === 'charge') {
            e.bossState = 'idle';
            e.bossTimer = 8;
          }
        }
      }
    }
    // emp ring visuals
    for (let i = this.empRings.length - 1; i >= 0; i--) {
      const r = this.empRings[i];
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      r.mesh.scale.setScalar(1 + k * r.radius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.5 * (1 - k);
      if (k >= 1) {
        this.world.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.empRings.splice(i, 1);
      }
    }
  }

  private startEmp(e: Enemy) {
    this.hooks.onNotify?.('电磁干扰：炮塔即将瘫痪', 'warn');
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff4d3d,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.EMP_RING_GEO, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(e.pos).setY(e.pos.y + 0.4);
    this.world.scene.add(mesh);
    this.empRings.push({ mesh, t: 0, dur: 1.5, pos: e.pos.clone(), radius: 15 });
    window.setTimeout(() => {
      if (!e.alive) return;
      this.audio.sfxArc();
      this.world.shake(0.5);
      for (const t of this.towers) {
        if (t.pos.distanceTo(e.pos) <= 16) {
          t.disabledUntil = this.time + 3.2;
          this.fx.beam(e.pos.clone().setY(e.pos.y + 2), t.pos.clone().setY(t.pos.y + 2), 0xff4d3d, 0.18, 0.25);
        }
      }
      this.fx.ring(e.pos.clone().setY(e.pos.y + 0.5), 1, 17, 0xff4d3d, 0.5);
    }, 1500);
  }

  private summonAdds(boss: Enemy, type: EnemyId, count: number, route?: RouteId) {
    for (let i = 0; i < count; i++) {
      const child = this.spawnEnemy(type, route ?? boss.route);
      child.dist = Math.max(0, boss.dist - 3 - i * 1.5);
      const p = pathAt(child.path, child.dist);
      child.pos.set(p.x + (Math.random() - 0.5) * 3, p.y + (ENEMIES[type].flying ? 6.5 : 0.3), p.z + (Math.random() - 0.5) * 3);
      child.hp = child.maxHp;
      this.fx.pillar(child.pos.clone(), 0xffb066, 6);
    }
  }

  private updateAuras() {
    // reset
    for (const t of this.towers) {
      t.buffSpeed = 0;
      t.buffRange = 0;
    }
    const radars = this.towers.filter((t) => t.type === 'radar' && t.disabledUntil <= this.time);
    radars.sort((a, b) => b.level - a.level);
    const perkBonus = this.hasPerk('radar_net') ? 1.25 : 1;
    const perkRange = this.hasPerk('radar_net') ? 1.45 : 1;
    radars.forEach((r, idx) => {
      const stack = TUNING.auraStack[idx] ?? 0;
      if (stack <= 0) return;
      const range = r.stats.auraRange * perkRange;
      const speedBuff = r.stats.auraSpeed * stack * perkBonus;
      const rangeBuff = (r.branch === 'B' ? (r.level >= 5 ? 0.18 : 0.12) : 0) * stack * perkBonus;
      for (const t of this.towers) {
        if (t === r) continue;
        if (t.pos.distanceTo(r.pos) <= range + 1.5) {
          t.buffSpeed = Math.min(0.7, t.buffSpeed + speedBuff);
          t.buffRange = Math.min(0.5, t.buffRange + rangeBuff);
        }
      }
      // mark enemies in range
      if (r.stats.markBonus > 0) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (e.pos.distanceTo(r.pos) <= range + 1.5) {
            e.markAmt = Math.max(e.markAmt, r.stats.markBonus);
            e.markUntil = this.time + 0.4;
          }
        }
      }
      // radar sweep visual
      if (r.model.spin) r.model.spin.rotation.y += 0.03;
    });
  }

  private updateTowers(dt: number) {
    for (const t of this.towers) {
      const disabled = t.disabledUntil > this.time;
      if (t.model.extra) {
        const s = 1 + Math.sin(this.time * 3 + t.uid) * 0.05;
        t.model.extra.scale.setScalar(s);
      }
      if (t.type === 'radar') {
        if (t.model.spin && !disabled) t.model.spin.rotation.y += dt * 1.1;
        continue;
      }
      if (disabled) {
        // spark occasionally
        if (Math.random() < dt * 4) this.fx.hit(t.pos.clone().setY(t.pos.y + 2.2), 0xff4d3d, 0.6);
        continue;
      }
      const target = this.pickTarget(t);
      if (target) {
        // aim
        const dx = target.pos.x - t.pos.x;
        const dz = target.pos.z - t.pos.z;
        const wantYaw = Math.atan2(dx, dz);
        let diff = wantYaw - t.aimYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        t.aimYaw += diff * Math.min(1, dt * 9);
        const dist = Math.hypot(dx, dz);
        const wantPitch = Math.atan2(target.pos.y - (t.pos.y + 1.2), dist);
        t.aimPitch += (wantPitch - t.aimPitch) * Math.min(1, dt * 7);
      }
      t.model.head.rotation.y = t.aimYaw;
      if (t.type === 'mortar') t.model.head.rotation.x = -0.12;
      if (t.model.spin) t.model.spin.rotation.z += dt * (t.type === 'gatling' ? 26 : 1.4);

      // recoil
      if (t.recoil > 0) {
        t.recoil = Math.max(0, t.recoil - dt * 6);
        const z = -t.recoil * 0.22;
        t.model.head.position.z = z;
      } else {
        t.model.head.position.z = 0;
      }

      const interval = t.stats.interval / (1 + t.buffSpeed + this.eliteSpeedBuff);
      t.cooldown -= dt;

      // rail charge visual
      if (t.type === 'rail' && target && t.cooldown < t.stats.chargeTime && t.cooldown > 0) {
        if (!t.charging) {
          t.charging = true;
          this.audio.sfxRailCharge();
        }
        const k = 1 - t.cooldown / Math.max(0.01, t.stats.chargeTime);
        this.fx.flash(t.pos.clone().setY(t.pos.y + 2.2), 0x6cffb8, 0.8 + k * 1.6, 0.06);
      } else {
        t.charging = false;
      }

      if (t.cooldown <= 0 && target) {
        t.cooldown = interval;
        this.fire(t, target);
      }
    }
  }

  private muzzlePos(t: Tower, out: THREE.Vector3): THREE.Vector3 {
    const m = t.model.muzzles[0];
    if (m) {
      m.getWorldPosition(out);
    } else {
      out.set(t.pos.x, t.pos.y + 2, t.pos.z);
    }
    return out;
  }

  private fire(t: Tower, target: Enemy) {
    t.shotCount++;
    t.recoil = 1;
    const from = this.muzzlePos(t, new THREE.Vector3());
    const color = towerColor(t.type);
    const st = t.stats;

    switch (t.type) {
      case 'gatling': {
        this.audio.sfxGatling();
        this.fx.muzzle(from, color, 0.9);
        const count = Math.max(1, Math.round(st.multiTargets));
        let fired = 0;
        const targets: Enemy[] = [target];
        if (count > 1) {
          const others = this.enemies
            .filter((e) => e !== target && this.validTarget(t, e))
            .sort((a, b) => b.dist - a.dist)
            .slice(0, count - 1);
          targets.push(...others);
        }
        for (const tg of targets) {
          fired++;
          if (fired > count) break;
          this.spawnProjectile('bullet', from, tg, st.damage, color, {
            speed: st.projSpeed,
            tower: t,
            armorPen: st.armorPen,
            towerId: 'gatling',
          });
        }
        // tracer visual
        this.fx.tracer(from, target.pos.clone().setY(target.pos.y + 0.9), color, 0.05, 0.05);
        break;
      }
      case 'mortar': {
        this.audio.sfxMortar();
        this.fx.muzzle(from, color, 1.3);
        this.spawnProjectile('shell', from, target.pos.clone(), st.damage, color, {
          speed: st.projSpeed,
          tower: t,
          splash: st.splash,
          arc: 1,
          towerId: 'mortar',
          burn: st.burnDps > 0 ? { dps: st.burnDps, duration: st.burnDuration, radius: st.burnRadius } : null,
          stun: st.stunDuration,
          isHeavy: true,
        });
        break;
      }
      case 'frost': {
        this.audio.sfxFrost();
        this.fx.muzzle(from, 0x9fe9ff, 0.8);
        const count = Math.max(1, Math.round(st.multiTargets));
        const targets = [target];
        if (count > 1) {
          const others = this.enemies
            .filter((e) => e !== target && this.validTarget(t, e))
            .sort((a, b) => b.dist - a.dist)
            .slice(0, count - 1);
          targets.push(...others);
        }
        for (const tg of targets) {
          this.spawnProjectile('frost', from, tg, st.damage, 0x9fe9ff, {
            speed: st.projSpeed,
            tower: t,
            towerId: 'frost',
            slow: { factor: st.slowFactor, duration: st.slowDuration, freeze: st.freezeDuration },
          });
        }
        break;
      }
      case 'arc': {
        this.audio.sfxArc();
        this.fx.muzzle(from, 0xb98bff, 1);
        // chain
        let current: Enemy | null = target;
        let dmg = st.damage;
        const hit = new Set<number>();
        let hops = 0;
        let prevPos = from.clone();
        while (current && hops < Math.max(1, Math.round(st.chainCount))) {
          hit.add(current.uid);
          const to = current.pos.clone().setY(current.pos.y + 0.9);
          this.fx.beam(prevPos, to, 0xd8bfff, 0.13, 0.16);
          this.fx.beam(prevPos, to, 0xffffff, 0.05, 0.1);
          this.damageEnemy(current, dmg, {
            source: 'tower',
            color: 0xb98bff,
            tower: t,
            towerId: 'arc',
            armorPen: 0.3,
            showNumber: hops === 0,
          });
          this.fx.hit(to, 0xb98bff, 0.8);
          prevPos = to;
          dmg *= st.chainFalloff;
          hops++;
          // find next
          let next: Enemy | null = null;
          let bestD = Infinity;
          for (const e of this.enemies) {
            if (!e.alive || hit.has(e.uid)) continue;
            const d = e.pos.distanceTo(current.pos);
            if (d <= st.chainRange && d < bestD) {
              bestD = d;
              next = e;
            }
          }
          current = next;
        }
        break;
      }
      case 'rail': {
        this.audio.sfxRailFire();
        this.fx.muzzle(from, 0x6cffb8, 2);
        this.world.shake(0.06);
        // hitscan beam with pierce
        const dir = target.pos.clone().setY(target.pos.y + 0.8).sub(from).normalize();
        const maxLen = st.range * 1.4;
        const end = from.clone().addScaledVector(dir, maxLen);
        this.fx.beam(from, end, 0x9dffd6, 0.16, 0.18);
        this.fx.beam(from, end, 0xffffff, 0.06, 0.14);
        const hits: Enemy[] = [];
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const toE = e.pos.clone().setY(e.pos.y + 0.8).sub(from);
          const proj = toE.dot(dir);
          if (proj < 0 || proj > maxLen) continue;
          const perp = toE.clone().sub(dir.clone().multiplyScalar(proj)).length();
          if (perp <= e.radius + 0.7) hits.push(e);
        }
        hits.sort((a, b) => a.pos.distanceTo(from) - b.pos.distanceTo(from));
        const maxHits = 1 + Math.round(st.pierceCount);
        let dmg = st.damage;
        let isCrit = false;
        if (st.critChance > 0 && Math.random() < st.critChance) {
          dmg *= st.critMult;
          isCrit = true;
        }
        if (this.hasPerk('crit_system') && Math.random() < 0.12 * (this.perkStacks['crit_system'] ?? 1)) {
          dmg *= 1.8;
          isCrit = true;
        }
        for (let i = 0; i < hits.length && i < maxHits; i++) {
          const e = hits[i];
          let d = dmg * Math.pow(st.pierceFalloff, i);
          if ((e.def.elite || e.def.boss) && st.eliteBonus > 0) d *= 1 + st.eliteBonus;
          if (this.hasPerk('rail_first') && e.firstHit && (e.def.elite || e.def.boss)) {
            d *= 2.8;
            e.firstHit = false;
            this.hooks.onNotify?.('冷枪命中！', 'good');
          }
          this.damageEnemy(e, d, {
            source: 'tower',
            color: 0x6cffb8,
            tower: t,
            towerId: 'rail',
            armorPen: st.armorPen,
            isHeavy: true,
            isCrit,
          });
          this.fx.hit(e.pos.clone().setY(e.pos.y + 0.9), 0x9dffd6, 1.6);
        }
        if (hits.length) this.world.shake(0.1);
        break;
      }
      default:
        break;
    }
  }

  private spawnProjectile(
    kind: Projectile['kind'],
    from: THREE.Vector3,
    target: Enemy | THREE.Vector3,
    damage: number,
    color: number,
    opts: {
      speed: number;
      tower?: Tower;
      splash?: number;
      arc?: number;
      armorPen?: number;
      towerId?: TowerId;
      slow?: { factor: number; duration: number; freeze: number } | null;
      burn?: { dps: number; duration: number; radius: number } | null;
      stun?: number;
      isHeavy?: boolean;
    }
  ) {
    let p = this.projPool.find((x) => !x.alive);
    if (!p) {
      const geo =
        kind === 'shell'
          ? new THREE.SphereGeometry(0.16, 8, 6)
          : kind === 'frost'
          ? new THREE.OctahedronGeometry(0.16, 0)
          : new THREE.SphereGeometry(0.11, 6, 5);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 6;
      this.world.scene.add(mesh);
      p = {
        alive: false,
        kind,
        mesh,
        pos: new THREE.Vector3(),
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        target: null,
        speed: 1,
        damage: 0,
        splash: 0,
        color: 0xffffff,
        life: 0,
        arc: 0,
        t: 0,
        tower: null,
        pierce: 0,
        pierceFalloff: 1,
        hitSet: new Set(),
        slow: null,
        burn: null,
        stun: 0,
        isHeavy: false,
      };
      this.projPool.push(p);
    }
    p.alive = true;
    p.kind = kind;
    p.pos.copy(from);
    p.from.copy(from);
    if (target instanceof THREE.Vector3) {
      p.to.copy(target);
      p.target = null;
    } else {
      p.target = target;
      p.to.copy(target.pos).setY(target.pos.y + 0.9);
    }
    p.speed = opts.speed;
    p.damage = damage;
    p.splash = opts.splash ?? 0;
    p.color = color;
    p.life = 3;
    p.arc = opts.arc ?? 0;
    p.t = 0;
    p.tower = opts.tower ?? null;
    p.hitSet.clear();
    p.slow = opts.slow ?? null;
    p.burn = opts.burn ?? null;
    p.stun = opts.stun ?? 0;
    p.isHeavy = opts.isHeavy ?? false;
    p.pierce = 0;
    p.mesh.position.copy(from);
    p.mesh.visible = true;
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    p.mesh.scale.setScalar(kind === 'shell' ? 1.4 : 1);
  }

  private updateProjectiles(dt: number) {
    for (const p of this.projPool) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        p.mesh.visible = false;
        continue;
      }
      if (p.target && p.target.alive) p.to.copy(p.target.pos).setY(p.target.pos.y + 0.9);
      const dist = p.pos.distanceTo(p.to);
      const step = p.speed * dt;
      p.t += dt;

      if (p.kind === 'shell') {
        // ballistic interpolation using progress
        const total = p.from.distanceTo(p.to);
        const prog = Math.min(1, (p.t * p.speed) / Math.max(1, total));
        p.pos.lerpVectors(p.from, p.to, prog);
        p.pos.y += Math.sin(prog * Math.PI) * (total * 0.22 + 3);
        if (prog >= 1) {
          this.explodeShell(p);
          p.alive = false;
          p.mesh.visible = false;
          continue;
        }
      } else {
        if (dist <= step + 0.4) {
          this.projectileHit(p);
          p.alive = false;
          p.mesh.visible = false;
          continue;
        }
        this.tmpVec.copy(p.to).sub(p.pos).normalize();
        p.pos.addScaledVector(this.tmpVec, step);
      }
      p.mesh.position.copy(p.pos);
      p.mesh.rotation.y += dt * 12;
      // frost trail
      if (p.kind === 'frost' && Math.random() < dt * 30) {
        this.fx.sparks.spawn(p.pos.clone(), new THREE.Vector3(0, 0, 0), 0x9fe9ff, 0.22, 0.02, 0.16, 0, 1);
      }
    }
  }

  private projectileHit(p: Projectile) {
    if (!p.target || !p.target.alive) return;
    const e = p.target;
    const st = p.tower?.stats;
    const isCrit =
      st && (this.hasPerk('crit_system') ? Math.random() < 0.12 * (this.perkStacks['crit_system'] ?? 1) : false);
    this.damageEnemy(e, p.damage * (isCrit ? 1.8 : 1), {
      source: 'tower',
      color: p.color,
      tower: p.tower ?? undefined,
      armorPen: st?.armorPen ?? 0,
      towerId: p.tower?.type,
      isCrit,
    });
    this.fx.hit(p.pos, p.color, p.kind === 'frost' ? 0.7 : 0.9);
    if (p.kind === 'frost') this.fx.ice(p.pos, 0.8);
    this.audio.sfxHit();
    if (p.slow) {
      this.applySlow(e, p.slow.factor, p.slow.duration);
      if (p.slow.freeze > 0 && p.tower) {
        p.tower.shotCount = (p.tower.shotCount % 5) + 1;
        if (p.tower.shotCount === 5) {
          this.applyFreeze(e, p.slow.freeze);
          this.audio.sfxShatter();
        }
      }
    }
    // ricochet perk
    if (this.hasPerk('gatling_ricochet') && p.tower?.type === 'gatling' && Math.random() < 0.25) {
      let best: Enemy | null = null;
      let bd = Infinity;
      for (const o of this.enemies) {
        if (!o.alive || o === e) continue;
        const d = o.pos.distanceTo(e.pos);
        if (d < 7 && d < bd) {
          bd = d;
          best = o;
        }
      }
      if (best) {
        this.fx.tracer(p.pos, best.pos.clone().setY(best.pos.y + 0.9), p.color, 0.04, 0.06);
        this.damageEnemy(best, p.damage * 0.6, { source: 'perk', color: p.color, towerId: 'gatling', armorPen: 0.2 });
      }
    }
  }

  private explodeShell(p: Projectile) {
    const pos = p.to.clone();
    this.audio.sfxExplosion(false);
    this.fx.explosion(pos, p.splash, p.color, false);
    this.world.shake(0.12);
    const st = p.tower?.stats;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(pos);
      if (d <= p.splash + e.radius) {
        this.damageEnemy(e, p.damage, {
          source: 'tower',
          color: p.color,
          tower: p.tower ?? undefined,
          armorPen: st?.armorPen ?? 0,
          towerId: 'mortar',
          isHeavy: true,
        });
        if (p.stun > 0 && !e.def.boss) {
          e.stunUntil = Math.max(e.stunUntil, this.time + p.stun);
        } else if (p.stun > 0 && e.def.boss) {
          e.stunUntil = Math.max(e.stunUntil, this.time + p.stun * (1 - e.ccResist) * 0.6);
          e.ccResist = Math.min(TUNING.bossCcResistMax, e.ccResist + TUNING.bossCcResistStep * 0.4);
        }
      }
    }
    if (p.burn) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.pos.distanceTo(pos) <= p.burn.radius + e.radius) {
          e.burnDps = Math.max(e.burnDps, p.burn.dps);
          e.burnUntil = Math.max(e.burnUntil, this.time + p.burn.duration);
        }
      }
      // burning ground visual
      this.fx.ring(pos.clone().setY(pos.y + 0.1), p.burn.radius * 0.5, p.burn.radius, 0xff8a3c, p.burn.duration * 0.6);
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.random() * p.burn.radius;
        this.fx.smoke.spawn(
          new THREE.Vector3(pos.x + Math.cos(a) * r, pos.y + 0.2, pos.z + Math.sin(a) * r),
          new THREE.Vector3(0, 1.2, 0),
          0xff7a3c,
          0.5,
          0.9,
          0.6,
          -0.5,
          0.95
        );
      }
    }
    if (this.hasPerk('mortar_cluster')) {
      for (let i = 0; i < 2; i++) {
        const off = new THREE.Vector3((Math.random() - 0.5) * 5, 0, (Math.random() - 0.5) * 5);
        const p2 = pos.clone().add(off);
        window.setTimeout(() => {
          if (this.phase === 'won' || this.phase === 'lost') return;
          this.audio.sfxExplosion(false);
          this.fx.explosion(p2, p.splash * 0.6, 0xffb066, false);
          for (const e of this.enemies) {
            if (!e.alive) continue;
            if (e.pos.distanceTo(p2) <= p.splash * 0.6 + e.radius) {
              this.damageEnemy(e, p.damage * 0.45, { source: 'perk', color: 0xffb066, towerId: 'mortar', isHeavy: true });
            }
          }
        }, 120 + i * 90);
      }
    }
  }

  private updateBurn(dt: number) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.burnUntil > this.time && e.burnDps > 0) {
        this.damageEnemy(e, e.burnDps * dt, { source: 'burn', armorPen: 1, showNumber: false, color: 0xff7a3c });
        if (Math.random() < dt * 8) {
          this.fx.sparks.spawn(
            e.pos.clone().setY(e.pos.y + 0.6 + Math.random()),
            new THREE.Vector3(0, 2.2, 0),
            0xff9a3c,
            0.4,
            0.05,
            0.35,
            -1,
            0.96
          );
        }
      }
    }
  }

  private updateSkillCooldowns(dt: number) {
    for (const s of this.skills) {
      if (s.cd > 0) s.cd = Math.max(0, s.cd - dt);
    }
  }

  private updateVisuals(dt: number, _sim: boolean) {
    this.healthBars.update(this.enemies, this.world.camera, this.world.waterLevel);
    void dt;
  }

  // ------------------------------------------------------------ queries for UI
  enemyCount(): number {
    return this.enemies.filter((e) => e.alive).length;
  }

  remainingToSpawn(): number {
    return this.spawnQueue.reduce((a, q) => a + Math.max(0, q.remaining), 0);
  }

  towerAt(slot: number): Tower | undefined {
    return this.towerBySlot.get(slot);
  }

  snapshot(): CampaignSnapshot {
    return {
      difficulty: this.difficulty,
      wave: this.phase === 'prep' ? this.waveIndex : this.currentWave?.index ?? this.waveIndex,
      baseHp: this.baseHp,
      supply: this.supply,
      towers: this.towers.map((t) => ({
        slot: t.slot,
        tower: t.type,
        level: t.level,
        branch: t.branch,
        priority: t.priority,
        invested: t.invested,
      })),
      perks: [...this.perks],
      rerolls: this.rerolls,
      endless: this.endless,
      elapsed: this.elapsed,
      hpScaleBonus: this.hpScaleBonus,
      savedAt: Date.now(),
    };
  }

  /** Debug helper: place one of each enemy on the reef path for model review. */
  debugSpawn(type: EnemyId, dist: number) {
    const e = this.spawnEnemy(type, 'reef');
    e.dist = dist;
    const p = pathAt(e.path, dist);
    e.pos.set(p.x, p.y + (e.flying ? 6.5 : 0.1), p.z);
    e.model.group.position.copy(e.pos);
    e.spawnT = 1;
    return e;
  }

  /** 测试辅助：按当前优先级选一次目标。 */
  pickTargetForTest(t: Tower): Enemy | null {
    return this.pickTarget(t);
  }

  /** 测试辅助：当前地面进攻路线。 */
  currentGroundRoute(): RouteId {
    return GROUND_ROUTE[this.tide];
  }

  towerSummary(): { type: TowerId; count: number }[] {
    return TOWER_ORDER.map((id) => ({ type: id, count: this.towers.filter((t) => t.type === id).length })).filter(
      (x) => x.count > 0
    );
  }
}
