import * as THREE from 'three';
import { World } from '../world/World';
import { Fx } from '../systems/Fx';
import { audio } from '../systems/Audio';
import { HealthBars } from '../systems/HealthBars';
import { Battle } from './Battle';
import { UI } from '../ui/UI';
import { TOWERS, TOWER_ORDER, upgradeCost } from '../config/towers';
import { SLOTS, SLOT_BY_ID, WATER_HIGH, WATER_LOW, slotGroundY, tideWaterLevel } from '../config/map';
import { TOTAL_WAVES, WAVES } from '../config/waves';
import { DIFFICULTY, SKILLS } from '../config/balance';
import { computeResearch, RESEARCH_BY_ID } from '../config/research';
import { loadSave, writeSave, defaultSave, type SaveData, type Settings } from '../systems/Save';
import type { Difficulty, TowerId } from '../config/types';
import { ORIGINAL_PROMPT } from '../prompt';

type Screen = 'boot' | 'menu' | 'battle';

export class Game {
  world: World;
  fx: Fx;
  battle: Battle;
  ui: UI;
  healthBars: HealthBars;
  save: SaveData;
  screen: Screen = 'boot';
  paused = false;
  private raf = 0;
  private last = 0;
  private diff: Difficulty = 'normal';
  private buildType: TowerId | null = null;
  private selectedSlot: number | null = null;
  private armedSkill: string | null = null;
  private pickers!: THREE.InstancedMesh;
  private previewRing!: THREE.Mesh;
  private previewFill!: THREE.Mesh;
  private hoverSlot: number | null = null;
  /** 测试辅助：记录最近一次点击命中的基座，便于定位交互问题。 */
  private lastPick: { x: number; y: number; slot: number | null } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private dragStart = { x: 0, y: 0, t: 0 };
  private dragged = false;
  private pinchStart = 0;
  private pinchDistStart = 0;
  private autoPausedByVisibility = false;
  private tutorialPending = false;
  private lastHudUpdate = 0;
  private intelWave = -1;
  private lastTide: 'high' | 'low' | null = null;
  /** 原始开发提示词，随构建产物一起分发（见 PROMPT.md）。 */
  readonly prompt = ORIGINAL_PROMPT;

  debugTimeScale = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.save = loadSave();
    this.world = new World(canvas);
    this.fx = new Fx(this.world.scene, document.getElementById('dmg-layer') as HTMLDivElement);
    this.healthBars = new HealthBars(this.world.scene);
    this.battle = new Battle(this.world, this.fx, audio, this.healthBars, {
      onWaveStart: () => this.onWaveStart(),
      onWaveClear: (w) => this.onWaveClear(w),
      onVictory: () => this.onVictory(),
      onDefeat: () => this.onDefeat(),
      onPerkOffer: (choices) => this.onPerkOffer(choices),
      onBossSpawn: () => this.onBossSpawn(),
      onBossDefeated: () => this.onBossDefeated(),
      onBossPhase: (e, p) => this.onBossPhase(e, p),
      onNotify: (t, k) => this.ui.toast(t, k),
      onBaseHit: () => this.onBaseHit(),
      onTideChange: (t) => this.onTideChange(t),
    });
    this.ui = new UI({
      onStartCampaign: (d) => this.startCampaign(d, false),
      onContinue: () => this.continueCampaign(),
      onStartEndless: () => this.startCampaign('normal', true),
      onBuyResearch: (id) => this.buyResearch(id),
      onResearchOpen: () => this.ui.renderResearch(this.save.research, this.save.researchPoints),
      onResearchClose: () => this.backFromModal(),
      onSettingsClose: () => this.backFromModal(),
      onHelpClose: () => this.backFromModal(),
      onSelectBuild: (t) => this.setBuildType(t),
      onUpgrade: (slot, b) => this.upgradeTower(slot, b),
      onSell: (slot) => this.sellTower(slot),
      onPriority: (slot, p) => this.setPriority(slot, p),
      onSkill: (id) => this.toggleSkill(id),
      onSpeed: () => this.toggleSpeed(),
      onPause: () => this.pause(),
      onMute: () => this.toggleMute(),
      onStartWave: () => this.startWaveEarly(),
      onPerk: (id) => this.choosePerk(id),
      onReroll: () => this.reroll(),
      onResume: () => this.resume(),
      onSaveExit: () => this.saveAndExit(),
      onRestart: () => this.restart(),
      onQuit: () => this.quitToMenu(),
      onResultRetry: () => this.retry(),
      onResultResearch: () => this.openResearchFromResult(),
      onResultMenu: () => this.quitToMenu(),
      onSettingsChange: (s) => this.applySettings(s),
      onResetProgress: () => this.resetProgress(),
      onTutorialSkip: () => {
        this.tutorialPending = false;
        this.save.seenTutorial = true;
        writeSave(this.save);
      },
    });

    this.buildPickers();
    this.setupInput(canvas);
    this.applySettings(this.save.settings, true);
    this.ui.renderMenu(this.save, this.diff);
    this.boot();
  }

  // -------------------------------------------------------------- boot
  private async boot() {
    this.screen = 'boot';
    const steps: [string, () => void][] = [
      ['正在生成海岸地形…', () => this.world.setQuality(this.save.settings.quality)],
      ['正在注入海水与泡沫…', () => this.world.setWaterLevel(WATER_HIGH)],
      ['正在部署防御平台…', () => void 0],
      ['正在校准雷达与火控…', () => void 0],
      ['准备就绪', () => void 0],
    ];
    for (let i = 0; i < steps.length; i++) {
      this.ui.setBootProgress((i + 1) / steps.length, steps[i][0]);
      await new Promise((r) => setTimeout(r, 180));
      steps[i][1]();
    }
    this.enterMenu();
    this.startLoop();
  }

  private enterMenu() {
    this.screen = 'menu';
    this.paused = false;
    this.world.resetView();
    this.ui.renderMenu(this.save, this.diff);
    this.ui.show('menu');
    audio.setMusic('menu');
    this.ui.setBoss(null);
    this.ui.setCursorHint(null);
    this.armedSkill = null;
    this.buildType = null;
    this.selectedSlot = null;
  }

  private startLoop() {
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dtRaw = (now - this.last) / 1000;
      this.last = now;
      const dt = Math.min(dtRaw, 1 / 15);
      this.tick(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private tick(dt: number) {
    const battleActive = this.screen === 'battle' && !this.paused;
    if (battleActive) {
      const speed = this.battle.speed * this.debugTimeScale;
      const simDt = dt * speed;
      const steps = Math.max(1, Math.ceil(simDt / 0.034));
      for (let i = 0; i < steps; i++) this.battle.update(simDt / steps);
      this.fx.update(simDt, this.world.camera, window.innerWidth, window.innerHeight);
    } else {
      this.fx.update(dt * 0.35, this.world.camera, window.innerWidth, window.innerHeight);
    }
    // 主菜单时让镜头极缓地绕岛扫视，避免静止画面显得死板
    if (this.screen === 'menu') {
      this.world.camYaw = Math.sin(performance.now() * 0.00008) * 0.5;
    }
    this.world.update(dt, this.currentTideLevel());
    this.world.render();
    if (this.screen === 'battle' && !this.paused) this.updateBattleUi();
    this.updatePreview();
  }

  private currentTideLevel(): number {
    if (this.screen !== 'battle') return WATER_HIGH + Math.sin(performance.now() * 0.0002) * 0.04;
    return tideWaterLevel(this.battle.tide);
  }

  private updateBattleUi() {
    const now = performance.now();
    if (now - this.lastHudUpdate < 90) return;
    this.lastHudUpdate = now;
    const b = this.battle;
    this.ui.updateHud({
      baseHp: b.baseHp,
      maxBaseHp: b.maxBaseHp,
      supply: b.supply,
      wave: b.phase === 'prep' ? b.waveIndex : b.currentWave?.index ?? b.waveIndex,
      totalWaves: TOTAL_WAVES,
      enemies: b.enemyCount(),
      remaining: b.remainingToSpawn(),
      tide: b.tide,
      speed: b.speed,
      endless: b.endless,
    });
    this.ui.setPrep({
      active: b.phase === 'prep' && b.currentWave === null,
      wave: b.waveIndex,
      time: b.prepTimer,
      bonus: b.earlyBonus(),
    });
    this.ui.updateSkills(
      SKILLS.map((s) => ({ id: s.id, cd: b.skillCooldown(s.id), max: b.skillMaxCooldown(s.id) })),
      this.armedSkill
    );
    if (b.boss) {
      this.ui.setBoss({ name: b.boss.def.name, hp: b.boss.hp, maxHp: b.boss.maxHp, phase: b.boss.bossPhase });
    } else {
      this.ui.setBoss(null);
    }
    // keep tower panel fresh
    if (this.selectedSlot !== null) {
      const t = b.towerAt(this.selectedSlot);
      if (t) this.ui.selectSlot(this.selectedSlot, t, b.supply, b.sellRate);
      else {
        this.selectedSlot = null;
        this.ui.selectSlot(null, null, b.supply);
      }
    }
    // intel panel live
    if (b.phase === 'prep' && this.intelWave !== b.waveIndex) {
      this.intelWave = b.waveIndex;
      const w = b.nextWavePreview();
      this.ui.renderIntel({
        index: w.index,
        note: w.note,
        tide: w.tide,
        groups: w.groups.map((g) => ({ enemy: g.enemy, count: g.count })),
        boss: w.boss,
      });
    }
  }

  // -------------------------------------------------------------- pickers
  private buildPickers() {
    const geo = new THREE.CylinderGeometry(2.9, 2.9, 6, 10);
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    this.pickers = new THREE.InstancedMesh(geo, mat, SLOTS.length);
    const m = new THREE.Matrix4();
    SLOTS.forEach((s, i) => {
      const y = slotGroundY(s) + 3;
      m.makeTranslation(s.x, y, s.z);
      this.pickers.setMatrixAt(i, m);
    });
    this.pickers.instanceMatrix.needsUpdate = true;
    this.pickers.renderOrder = -1;
    this.world.scene.add(this.pickers);

    const ringGeo = new THREE.RingGeometry(0.94, 1.0, 64);
    this.previewRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0x53e0ff,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.previewRing.rotation.x = -Math.PI / 2;
    this.previewRing.visible = false;
    this.world.scene.add(this.previewRing);

    this.previewFill = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshBasicMaterial({
        color: 0x53e0ff,
        transparent: true,
        opacity: 0.09,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.previewFill.rotation.x = -Math.PI / 2;
    this.previewFill.visible = false;
    this.world.scene.add(this.previewFill);
  }

  // -------------------------------------------------------------- input
  private setupInput(canvas: HTMLCanvasElement) {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();

    const toNdc = (x: number, y: number) => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    };

    const pickSlot = (x: number, y: number): number | null => {
      toNdc(x, y);
      ray.setFromCamera(ndc, this.world.camera);
      const hits = ray.intersectObject(this.pickers, false);
      if (hits.length && hits[0].instanceId !== undefined) return hits[0].instanceId;
      return null;
    };

    const groundPoint = (x: number, y: number): THREE.Vector3 | null => {
      toNdc(x, y);
      return this.world.raycastGround(ndc.x, ndc.y);
    };

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragStart = { x: e.clientX, y: e.clientY, t: performance.now() };
        this.dragged = false;
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchStart = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinchDistStart = this.world.camDistTarget;
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) {
        // hover (desktop)
        if (this.screen === 'battle') {
          this.hoverSlot = pickSlot(e.clientX, e.clientY);
          if (this.buildType || this.armedSkill) this.updateHoverPoint(e.clientX, e.clientY);
        }
        return;
      }
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size >= 2) {
        const pts = [...this.pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (this.pinchStart > 0) {
          const ratio = this.pinchStart / Math.max(1, d);
          this.world.camDistTarget = THREE.MathUtils.clamp(this.pinchDistStart * ratio, 62, 210);
        }
        this.dragged = true;
        return;
      }

      const moved = Math.hypot(e.clientX - this.dragStart.x, e.clientY - this.dragStart.y);
      if (moved > 10) {
        this.dragged = true;
        if (this.screen !== 'menu' && !this.armedSkill) {
          const scale = this.world.camDist * 0.0016;
          const yaw = this.world.camYaw;
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          const wx = (dx * cos - dy * sin) * scale;
          const wz = (-dx * sin - dy * cos) * scale * 1.25;
          this.world.panBy(wx, wz);
        }
      }
    });

    const endPointer = (e: PointerEvent) => {
      const wasSingle = this.pointers.size === 1;
      this.pointers.delete(e.pointerId);
      if (!wasSingle) return;
      const dur = performance.now() - this.dragStart.t;
      if (this.dragged || dur > 620) return;
      if (this.screen !== 'battle' || this.paused) return;
      this.handleTap(e.clientX, e.clientY, pickSlot, groundPoint);
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', (e) => {
      this.pointers.delete(e.pointerId);
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.screen === 'battle') this.world.zoomBy(e.deltaY > 0 ? 1.1 : 0.9);
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (this.screen !== 'battle') return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (this.armedSkill) this.toggleSkill(this.armedSkill as 'airstrike');
        else this.pause();
        return;
      }
      if (k === ' ') {
        e.preventDefault();
        if (this.battle.phase === 'prep') this.startWaveEarly();
        else this.pause();
        return;
      }
      const idx = ['1', '2', '3', '4', '5', '6'].indexOf(k);
      if (idx >= 0) {
        this.setBuildType(TOWER_ORDER[idx]);
        return;
      }
      if (k === 'q') this.toggleSkill('airstrike');
      if (k === 'w') this.toggleSkill('freeze');
      if (k === 'e') this.toggleSkill('repair');
      if (k === 'f') this.toggleSpeed();
      if (k === 'r') this.world.resetView();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (this.screen === 'battle' && !this.paused) {
          this.autoPausedByVisibility = true;
          this.pause();
        }
        audio.suspend();
      } else {
        audio.resume();
        if (this.autoPausedByVisibility && this.paused) {
          this.autoPausedByVisibility = false;
          // stay paused; user taps resume
        }
        this.last = performance.now();
      }
    });

    window.addEventListener('resize', () => this.onResize());
    this.onResize();
  }

  private handleTap(
    x: number,
    y: number,
    pickSlot: (x: number, y: number) => number | null,
    groundPoint: (x: number, y: number) => THREE.Vector3 | null
  ) {
    // 1) skill targeting
    if (this.armedSkill) {
      const p = groundPoint(x, y);
      if (p) {
        const ok = this.battle.castSkill(this.armedSkill, p);
        if (ok) {
          this.armedSkill = null;
          this.ui.setCursorHint(null);
          this.setBuildType(null);
        }
      }
      return;
    }
    const slot = pickSlot(x, y);
    this.lastPick = { x, y, slot };
    // 2) build
    if (this.buildType) {
      if (slot !== null) {
        const existing = this.battle.towerAt(slot);
        if (existing) {
          this.selectSlot(slot);
          this.setBuildType(null);
        } else {
          const ok = this.battle.build(slot, this.buildType);
          if (ok) {
            this.selectSlot(slot);
            this.ui.tutorialEvent('build');
            if (this.battle.supply < TOWERS[this.buildType].cost) this.setBuildType(null);
          } else {
            this.ui.toast('补给不足或位置被占用', 'warn');
          }
        }
      } else {
        this.setBuildType(null);
      }
      return;
    }
    // 3) select
    if (slot !== null) {
      this.selectSlot(slot);
    } else {
      this.selectedSlot = null;
      this.ui.selectSlot(null, null, this.battle.supply);
    }
  }

  private updateHoverPoint(x: number, y: number) {
    const canvas = this.world.renderer.domElement;
    const r = canvas.getBoundingClientRect();
    const ndcX = ((x - r.left) / r.width) * 2 - 1;
    const ndcY = -((y - r.top) / r.height) * 2 + 1;
    const p = this.world.raycastGround(ndcX, ndcY);
    if (p) this.hoverPoint = p;
  }

  private hoverPoint: THREE.Vector3 | null = null;

  private updatePreview() {
    const showRing = (x: number, z: number, radius: number, color: number, y: number) => {
      this.previewRing.visible = true;
      this.previewFill.visible = true;
      this.previewRing.position.set(x, y + 0.32, z);
      this.previewFill.position.set(x, y + 0.3, z);
      this.previewRing.scale.setScalar(radius);
      this.previewFill.scale.setScalar(radius);
      (this.previewRing.material as THREE.MeshBasicMaterial).color.setHex(color);
      (this.previewFill.material as THREE.MeshBasicMaterial).color.setHex(color);
      (this.previewRing.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(performance.now() * 0.004) * 0.2;
    };
    const hide = () => {
      this.previewRing.visible = false;
      this.previewFill.visible = false;
    };
    if (this.screen !== 'battle' || this.paused) return hide();
    if (this.armedSkill && this.hoverPoint) {
      const s = SKILLS.find((k) => k.id === this.armedSkill)!;
      const radius = s.id === 'freeze' ? s.radius * 1.3 : s.radius;
      showRing(this.hoverPoint.x, this.hoverPoint.z, radius, s.id === 'airstrike' ? 0xff6b4a : 0x9fe9ff, this.world.waterLevel);
      return;
    }
    if (this.buildType) {
      const radius = TOWERS[this.buildType].base.range ?? 10;
      if (this.hoverSlot !== null && !this.battle.towerAt(this.hoverSlot)) {
        const s = SLOT_BY_ID.get(this.hoverSlot)!;
        showRing(s.x, s.z, radius, TOWERS[this.buildType].color, slotGroundY(s) + 0.6);
        return;
      }
      hide();
      return;
    }
    if (this.selectedSlot !== null) {
      const t = this.battle.towerAt(this.selectedSlot);
      if (t) {
        const r = t.stats.range * (1 + t.buffRange);
        showRing(t.pos.x, t.pos.z, r, t.def.color, t.pos.y);
        return;
      }
    }
    hide();
  }

  private onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.world.resize(w, h);
    this.world.fitCamera(w / h);
  }

  // -------------------------------------------------------------- battle control
  private startCampaign(diff: Difficulty, endless: boolean) {
    audio.init().then(() => audio.setVolumes(this.save.settings));
    this.diff = diff;
    const research = computeResearch(this.save.research);
    this.battle.start({
      difficulty: diff,
      endless,
      research,
      perks: [],
      freePerk: research.freePerk,
    });
    this.enterBattle();
    this.save.stats.totalRuns++;
    this.save.campaign = null;
    writeSave(this.save);
    if (!this.save.seenTutorial && !endless) {
      this.tutorialPending = true;
      this.ui.startTutorial();
    }
    audio.setMusic('battle');
  }

  private continueCampaign() {
    const c = this.save.campaign;
    if (!c) return;
    audio.init().then(() => audio.setVolumes(this.save.settings));
    this.diff = c.difficulty;
    const research = computeResearch(this.save.research);
    this.battle.start({
      difficulty: c.difficulty,
      endless: c.endless,
      research,
      snapshot: c,
      perks: c.perks,
      freePerk: false,
    });
    this.enterBattle();
    audio.setMusic('battle');
    this.ui.toast(`已恢复第 ${c.wave} 波进度`, 'good');
  }

  private enterBattle() {
    this.screen = 'battle';
    this.paused = false;
    this.selectedSlot = null;
    this.buildType = null;
    this.armedSkill = null;
    this.ui.showOnlyHud();
    this.ui.selectSlot(null, null, this.battle.supply);
    this.ui.setCursorHint(null);
    this.world.resetView();
    this.onResize();
    const w = this.battle.nextWavePreview();
    this.ui.renderIntel({
      index: w.index,
      note: w.note,
      tide: w.tide,
      groups: w.groups.map((g) => ({ enemy: g.enemy, count: g.count })),
      boss: w.boss,
    });
    this.ui.setBoss(null);
    this.updateBattleUi();
  }

  private setBuildType(t: TowerId | null) {
    if (t && this.battle.supply < TOWERS[t].cost) {
      this.ui.toast('补给不足', 'warn');
      audio.sfxDeny();
      return;
    }
    this.buildType = this.buildType === t ? null : t;
    if (this.buildType) {
      this.selectedSlot = null;
      this.ui.selectSlot(null, null, this.battle.supply);
    }
    this.ui.setSelectedBuild(this.buildType);
    if (this.buildType) {
      this.armedSkill = null;
      this.ui.setCursorHint('点击橙色平台建造 · 再次点击卡片取消');
      audio.sfxClick();
    } else {
      this.ui.setCursorHint(null);
    }
  }

  private selectSlot(slot: number | null) {
    this.selectedSlot = slot;
    if (slot === null) {
      this.ui.selectSlot(null, null, this.battle.supply);
      return;
    }
    const t = this.battle.towerAt(slot);
    if (t) {
      this.ui.selectSlot(slot, t, this.battle.supply);
      audio.sfxClick();
    } else {
      this.ui.selectSlot(null, null, this.battle.supply);
      const s = SLOT_BY_ID.get(slot);
      if (s) this.ui.toast(`${s.name}：${s.hint}`, 'info', 2000);
    }
  }

  private upgradeTower(slot: number, branch?: 'A' | 'B') {
    const t = this.battle.towerAt(slot);
    if (!t) return;
    const ok = this.battle.upgrade(slot, branch);
    if (!ok) {
      this.ui.toast('补给不足，无法升级', 'warn');
      return;
    }
    this.ui.selectSlot(slot, this.battle.towerAt(slot) ?? null, this.battle.supply);
    this.ui.tutorialEvent('upgrade');
  }

  private sellTower(slot: number) {
    const v = this.battle.sellValue(slot);
    if (this.battle.sell(slot)) {
      this.ui.toast(`已出售，返还 ${v} 补给`, 'info');
      this.selectedSlot = null;
      this.ui.selectSlot(null, null, this.battle.supply);
    }
  }

  private setPriority(slot: number, p: Parameters<Battle['setPriority']>[1]) {
    this.battle.setPriority(slot, p);
    const t = this.battle.towerAt(slot);
    if (t) this.ui.selectSlot(slot, t, this.battle.supply);
  }

  private toggleSkill(id: 'airstrike' | 'freeze' | 'repair') {
    if (this.battle.phase !== 'prep' && this.battle.phase !== 'wave') return;
    if (!this.battle.skillReady(id)) {
      this.ui.toast('技能冷却中', 'warn');
      return;
    }
    if (id === 'repair') {
      this.battle.castSkill('repair');
      return;
    }
    if (this.armedSkill === id) {
      this.armedSkill = null;
      this.ui.setCursorHint(null);
      return;
    }
    this.armedSkill = id;
    this.buildType = null;
    this.ui.setSelectedBuild(null);
    this.ui.setCursorHint(id === 'airstrike' ? '点击地图选择空袭目标' : '点击地图释放冰冻脉冲');
    audio.sfxClick();
  }

  private startWaveEarly() {
    if (this.battle.phase !== 'prep') return;
    const bonus = this.battle.earlyBonus();
    this.battle.callWave(true);
    this.ui.toast(`提前开波，获得 +${bonus} 补给`, 'good');
    this.ui.tutorialEvent('wave');
  }

  private toggleSpeed() {
    this.battle.speed = this.battle.speed === 1 ? 2 : 1;
    audio.sfxClick();
  }

  private toggleMute() {
    const m = !this.muted;
    this.muted = m;
    audio.setMuted(m);
    this.ui.setMutedIcon(m);
  }
  private muted = false;

  private pause() {
    if (this.screen !== 'battle') return;
    this.paused = true;
    this.ui.showOnlyHud('pause');
    this.armedSkill = null;
    this.buildType = null;
    this.ui.setSelectedBuild(null);
    this.ui.setCursorHint(null);
  }

  private resume() {
    this.paused = false;
    this.ui.showOnlyHud();
    this.last = performance.now();
  }

  private saveAndExit() {
    this.save.campaign = this.battle.snapshot();
    writeSave(this.save);
    this.ui.toast('进度已保存', 'good');
    this.paused = false;
    this.quitToMenu();
  }

  private restart() {
    const diff = this.battle.difficulty;
    const endless = this.battle.endless;
    this.paused = false;
    this.startCampaign(diff, endless);
  }

  private quitToMenu() {
    this.paused = false;
    this.save.campaign = this.battle.phase === 'won' ? null : this.battle.snapshot();
    if (this.battle.baseHp > 0 && this.battle.phase !== 'lost' && this.battle.phase !== 'won') {
      writeSave(this.save);
    }
    this.battle.resetPublic();
    this.healthBars.reset();
    this.fx.clear();
    this.enterMenu();
  }

  private retry() {
    this.startCampaign(this.battle.difficulty, this.battle.endless);
  }

  private openResearchFromResult() {
    this.enterMenu();
    this.ui.renderResearch(this.save.research, this.save.researchPoints);
    this.ui.openResearch();
  }

  // -------------------------------------------------------------- hooks
  private onWaveStart() {
    audio.setMusic(this.battle.boss ? 'boss' : 'battle');
  }

  private onWaveClear(wave: number) {
    this.save.campaign = this.battle.snapshot();
    this.save.stats.bestWave = Math.max(this.save.stats.bestWave, wave);
    writeSave(this.save);
    this.ui.toast(`第 ${wave} 波清除`, 'good');
    audio.setMusic('battle');
  }

  private onBossSpawn() {
    audio.setMusic('boss');
    this.ui.toast('BOSS 出现！', 'warn', 2600);
    this.ui.flashScreen('rgba(255,60,40,0.16)');
  }

  private onBossPhase(e: { def: { name: string } }, p: number) {
    this.ui.toast(`${e.def.name} 进入第 ${p} 阶段`, 'warn');
    this.ui.flashScreen('rgba(255,90,60,0.14)');
  }

  private onBossDefeated() {
    this.ui.toast('BOSS 已击破！', 'good', 3000);
    this.ui.flashScreen('rgba(255,220,150,0.18)');
  }

  private onBaseHit() {
    this.ui.flashScreen('rgba(255,60,40,0.2)');
    audio.setMusic(this.battle.boss ? 'boss' : 'battle');
  }

  private onTideChange(tide: 'high' | 'low') {
    const changed = this.lastTide !== null && this.lastTide !== tide;
    this.lastTide = tide;
    if (changed) {
      const text = tide === 'high' ? '涨潮：敌人改走西侧礁湾长路' : '退潮：东侧浅滩捷径暴露';
      this.ui.toast(text, 'info', 3400);
      this.ui.flashScreen(tide === 'low' ? 'rgba(107,255,157,0.10)' : 'rgba(83,224,255,0.10)');
    }
    this.world.setActiveRoutes(
      tide === 'high' ? 'reef' : 'shallows',
      this.battle.nextWavePreview().groups.some((g) => g.enemy === 'drone' || g.enemy === 'boss_ray'),
      this.battle.nextWavePreview().groups.some((g) => g.enemy === 'skiff')
    );
  }

  private onPerkOffer(choices: string[]) {
    this.ui.showOnlyHud('perk');
    this.ui.showPerks(choices, this.battle.rerolls);
  }

  private choosePerk(id: string) {
    this.battle.choosePerk(id);
    this.ui.showOnlyHud();
    const p = this.battle.perks[this.battle.perks.length - 1];
    void p;
    this.ui.toast('战术强化已生效', 'good');
    audio.setMusic('battle');
    this.updateBattleUi();
  }

  private reroll() {
    const c = this.battle.rerollPerks();
    if (!c) return;
    this.ui.showPerks(c, this.battle.rerolls);
  }

  // -------------------------------------------------------------- results
  private researchReward(cleared: number, win: boolean, diff: Difficulty): number {
    let rp = cleared * 2;
    if (win) {
      rp += 25;
      if (this.save.stats.clears === 0) rp += 30;
      if (diff === 'hard') rp += 20;
    }
    if (this.battle.endless) rp += Math.floor(cleared / 3);
    return Math.max(3, rp);
  }

  private onVictory() {
    const cleared = this.battle.endless ? this.battle.waveIndex - 1 : TOTAL_WAVES;
    const rp = this.researchReward(cleared, true, this.battle.difficulty);
    this.save.researchPoints += rp;
    this.save.stats.clears++;
    if (this.battle.difficulty === 'hard') this.save.stats.hardClears++;
    this.save.stats.totalKills += this.battle.kills;
    this.save.stats.bestWave = Math.max(this.save.stats.bestWave, TOTAL_WAVES);
    if (this.battle.endless) {
      this.save.stats.endlessBest = Math.max(this.save.stats.endlessBest, this.battle.waveIndex - 1);
    } else {
      this.save.unlockedEndless = true;
      this.save.campaign = null;
    }
    writeSave(this.save);
    audio.setMusic('victory');
    audio.sfxVictory();
    const mins = Math.floor(this.battle.elapsed / 60);
    const secs = Math.floor(this.battle.elapsed % 60);
    this.ui.showResult({
      win: true,
      title: this.battle.endless ? '无尽纪录刷新' : '海岸守住了',
      sub: this.battle.endless
        ? `坚持到第 ${this.battle.waveIndex - 1} 波`
        : `${DIFFICULTY[this.battle.difficulty].name}难度 · 20 波全部清除`,
      stats: [
        ['用时', `${mins}:${String(secs).padStart(2, '0')}`],
        ['击杀', `${this.battle.kills}`],
        ['漏防', `${this.battle.leaked}`],
        ['剩余耐久', `${Math.max(0, Math.ceil(this.battle.baseHp))}/${this.battle.maxBaseHp}`],
        ['Boss 击破', `${this.battle.bossDefeated}`],
        ['强化', `${this.battle.perks.length}`],
      ],
      reward: `获得研究点 <b>+${rp} RP</b>${this.battle.difficulty === 'normal' && !this.battle.endless ? ' · 无尽模式已解锁' : ''}`,
      actions: [
        { label: '再来一局', primary: true, onClick: () => this.ui.cb.onResultRetry() },
        { label: '研究部门', onClick: () => this.ui.cb.onResultResearch() },
        { label: '返回主菜单', onClick: () => this.ui.cb.onResultMenu() },
      ],
    });
  }

  private onDefeat() {
    const cleared =
      this.battle.currentWave && this.battle.phase === 'lost'
        ? this.battle.currentWave.index - 1
        : Math.max(0, this.battle.waveIndex - 1);
    const rp = this.researchReward(cleared, false, this.battle.difficulty);
    this.save.researchPoints += rp;
    this.save.stats.totalKills += this.battle.kills;
    this.save.stats.bestWave = Math.max(this.save.stats.bestWave, cleared);
    if (this.battle.endless) {
      this.save.stats.endlessBest = Math.max(this.save.stats.endlessBest, cleared);
    }
    this.save.campaign = null;
    writeSave(this.save);
    audio.setMusic('defeat');
    audio.sfxDefeat();
    const mins = Math.floor(this.battle.elapsed / 60);
    const secs = Math.floor(this.battle.elapsed % 60);
    this.ui.showResult({
      win: false,
      title: '基地失守',
      sub: `在第 ${this.battle.currentWave?.index ?? this.battle.waveIndex} 波被突破`,
      stats: [
        ['坚持到', `第 ${cleared + 1} 波`],
        ['用时', `${mins}:${String(secs).padStart(2, '0')}`],
        ['击杀', `${this.battle.kills}`],
        ['漏防', `${this.battle.leaked}`],
        ['Boss 击破', `${this.battle.bossDefeated}`],
        ['强化', `${this.battle.perks.length}`],
      ],
      reward: `获得研究点 <b>+${rp} RP</b>　提示：研究部门可以永久强化开局补给与基地耐久。`,
      actions: [
        { label: '重新挑战', primary: true, onClick: () => this.ui.cb.onResultRetry() },
        { label: '研究部门', onClick: () => this.ui.cb.onResultResearch() },
        { label: '返回主菜单', onClick: () => this.ui.cb.onResultMenu() },
      ],
    });
  }

  // -------------------------------------------------------------- research & settings
  private buyResearch(id: string) {
    const node = RESEARCH_BY_ID.get(id);
    if (!node) return;
    const cur = this.save.research[id] ?? 0;
    if (cur >= node.maxLevel) return;
    const cost = node.cost[Math.min(cur, node.cost.length - 1)];
    if (this.save.researchPoints < cost) {
      this.ui.toast('研究点不足', 'warn');
      return;
    }
    this.save.researchPoints -= cost;
    this.save.research[id] = cur + 1;
    writeSave(this.save);
    this.ui.renderResearch(this.save.research, this.save.researchPoints);
    audio.sfxUpgrade();
    this.ui.toast(`${node.name} 升级至 Lv${cur + 1}`, 'good');
  }

  private backFromModal() {
    if (this.screen === 'battle' && this.paused) {
      this.ui.showOnlyHud('pause');
      return;
    }
    this.ui.show('menu');
  }

  private applySettings(s: Settings, silent = false) {
    this.save.settings = s;
    audio.setVolumes({ master: s.master, music: s.music, sfx: s.sfx });
    this.world.setQuality(s.quality);
    this.fx.setQuality(s.quality);
    const dm = document.getElementById('dmg-layer');
    if (dm) dm.style.display = s.damageNumbers ? 'block' : 'none';
    writeSave(this.save);
    if (!silent) this.ui.toast('设置已保存', 'info', 1200);
  }

  private resetProgress() {
    const keepSettings = this.save.settings;
    this.save = defaultSave();
    this.save.settings = keepSettings;
    writeSave(this.save);
    this.ui.renderResearch(this.save.research, this.save.researchPoints);
    this.ui.renderMenu(this.save, this.diff);
    this.ui.toast('存档已重置', 'warn');
  }

  /** Debug/test helper: project a world point to CSS pixels. */
  projectPoint(x: number, y: number, z: number): { x: number; y: number } {
    const v = new THREE.Vector3(x, y, z).project(this.world.camera);
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  }

  slotScreenPos(id: number): { x: number; y: number } {
    const s = SLOT_BY_ID.get(id);
    if (!s) return { x: 0, y: 0 };
    return this.projectPoint(s.x, slotGroundY(s) + 1.6, s.z);
  }

  /** Test helper: fast-forward controls. */
  debugSetWave(n: number, supply = 900) {
    this.battle.waveIndex = n;
    this.battle.supply = supply;
    this.battle.baseHp = this.battle.maxBaseHp;
    this.battle.phase = 'prep';
    this.battle.currentWave = null;
    (this.battle as unknown as { enterPrep: () => void }).enterPrep();
  }

  debugGrant(n: number) {
    this.battle.supply += n;
  }

  /** Test helper: 音频运行时状态。 */
  debugAudio() {
    return audio.debugInfo();
  }

  /** Test helper: 立刻弹出一次战术强化三选一（用于演示录制）。 */
  debugOfferPerk() {
    this.onPerkOffer(this.battle.rollPerkChoices());
  }

  /** Test helper: next upgrade price for a slot (null when maxed or empty). */
  upgradePrice(slot: number): number | null {
    const t = this.battle.towerBySlot.get(slot);
    if (!t || t.level >= 5) return null;
    return upgradeCost(t.type, t.level + 1);
  }

  /** Test helper: spawn showcase enemies. */
  debugShowcase() {
    const ids = ['grunt', 'crab', 'turtle', 'shield', 'repair', 'drone', 'jelly', 'skiff'] as const;
    ids.forEach((id, i) => this.battle.debugSpawn(id, 14 + i * 7));
  }

  /** Test helper: move camera for inspection shots. */
  focus(x: number, z: number, dist: number, pitchDeg = 45) {
    this.world.camTargetGoal.set(x, 0, z);
    this.world.camDistTarget = dist;
    this.world.camPitch = (pitchDeg * Math.PI) / 180;
  }

  /** Test helper: current runtime summary. */
  debugState() {
    return {
      screen: this.screen,
      paused: this.paused,
      phase: this.battle.phase,
      wave: this.battle.waveIndex,
      supply: Math.round(this.battle.supply),
      baseHp: this.battle.baseHp,
      towers: this.battle.towers.map((t) => ({ slot: t.slot, type: t.type, level: t.level, branch: t.branch })),
      enemies: this.battle.enemyCount(),
      kills: this.battle.kills,
      leaked: this.battle.leaked,
      perks: this.battle.perks,
      tide: this.battle.tide,
      boss: this.battle.boss ? { name: this.battle.boss.def.name, hp: Math.round(this.battle.boss.hp) } : null,
      lastPick: this.lastPick,
      buildType: this.buildType,
    };
  }

  private shakeScale(): number {
    return this.save.settings.screenShake ? 1 : 0;
  }

  get shakeMultiplier() {
    return this.shakeScale();
  }
}
