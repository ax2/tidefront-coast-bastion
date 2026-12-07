import type { BranchId, Difficulty, TowerId } from '../config/types';
import { TOWERS, TOWER_ORDER, getTowerStats, upgradeCost } from '../config/towers';
import { ENEMIES } from '../config/enemies';
import { PATHS, GROUND_ROUTE } from '../config/map';
import { SKILLS, DIFFICULTY } from '../config/balance';
import { PERK_BY_ID } from '../config/perks';
import { RESEARCH, BRANCH_LABEL, canResearch, researchCost, type ResearchLevels } from '../config/research';
import type { Settings, SaveData, TargetPriority } from '../systems/Save';
import type { Tower } from '../game/Battle';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export const TOWER_ICONS: Record<TowerId, string> = {
  gatling: `<svg viewBox="0 0 32 32" width="32" height="30"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 26h20"/><path d="M11 26v-6h10v6"/><rect x="10" y="13" width="12" height="6" rx="1.5"/><path d="M13 13V9M19 13V9"/><path d="M13 9h0M19 9h0"/><circle cx="16" cy="16" r="2.2"/></g></svg>`,
  mortar: `<svg viewBox="0 0 32 32" width="32" height="30"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 26h20"/><path d="M12 26v-5h8v5"/><path d="M13 21l3-9 6 3-3 6"/><circle cx="22" cy="9" r="2.4"/></g></svg>`,
  frost: `<svg viewBox="0 0 32 32" width="32" height="30"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 26h20"/><path d="M12 26v-5h8v5"/><path d="M16 20l-4-6 4-6 4 6z"/><path d="M16 8v12M12 14h8"/></g></svg>`,
  arc: `<svg viewBox="0 0 32 32" width="32" height="30"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 26h20"/><path d="M12 26v-4h8v4"/><ellipse cx="16" cy="18" rx="5" ry="1.8"/><ellipse cx="16" cy="14" rx="3.6" ry="1.4"/><circle cx="16" cy="9.5" r="2.4"/></g></svg>`,
  rail: `<svg viewBox="0 0 32 32" width="32" height="30"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 26h20"/><path d="M12 26v-5h8v5"/><path d="M13 19h6"/><path d="M14 19l-1-9M18 19l1-9"/><path d="M13 10h6"/></g></svg>`,
  radar: `<svg viewBox="0 0 32 32" width="32" height="30"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 26h20"/><path d="M12 26v-5h8v5"/><path d="M16 21v-4"/><path d="M16 17a6 6 0 0 1 6-6"/><path d="M16 17a3 3 0 0 1 3-3"/><circle cx="16" cy="17" r="1"/></g></svg>`,
};

const PRIORITIES: { id: TargetPriority; label: string; hint: string }[] = [
  { id: 'first', label: '最接近基地', hint: '优先攻击路径上最靠前的敌人' },
  { id: 'last', label: '最靠后', hint: '优先攻击刚进入射程的敌人' },
  { id: 'strong', label: '最高生命', hint: '优先攻击生命值最高的目标' },
  { id: 'fast', label: '最快移动', hint: '优先攻击当前移动最快的目标' },
  { id: 'air', label: '优先空中', hint: '优先攻击飞行单位' },
  { id: 'shield', label: '优先护盾', hint: '优先攻击仍带护盾的单位' },
];

export interface UICallbacks {
  onStartCampaign: (diff: Difficulty) => void;
  onContinue: () => void;
  onStartEndless: () => void;
  onBuyResearch: (id: string) => void;
  onResearchOpen: () => void;
  onResearchClose: () => void;
  onSettingsClose: () => void;
  onHelpClose: () => void;
  onSelectBuild: (t: TowerId | null) => void;
  onUpgrade: (slot: number, branch?: BranchId) => void;
  onSell: (slot: number) => void;
  onPriority: (slot: number, p: TargetPriority) => void;
  onSkill: (id: 'airstrike' | 'freeze' | 'repair') => void;
  onSpeed: () => void;
  onPause: () => void;
  onMute: () => void;
  onStartWave: () => void;
  onPerk: (id: string) => void;
  onReroll: () => void;
  onResume: () => void;
  onSaveExit: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onResultRetry: () => void;
  onResultResearch: () => void;
  onResultMenu: () => void;
  onSettingsChange: (s: Settings) => void;
  onResetProgress: () => void;
  onTutorialSkip: () => void;
}

export class UI {
  cb: UICallbacks;
  screens = {
    boot: $('boot'),
    menu: $('menu'),
    hud: $('hud'),
    perk: $('perk'),
    result: $('result'),
    pause: $('pause'),
    research: $('research'),
    settings: $('settings'),
    help: $('help'),
  };
  private selectedBuild: TowerId | null = null;
  private selectedSlot: number | null = null;
  private towerPanel = $('tower-panel');
  private intelPanel = $('intel-panel');
  private toastLayer = $('toast-layer');
  private intelOpen = false;
  private lastPerkChoices: string[] = [];
  private currentSave: SaveData | null = null;
  private diff: Difficulty = 'normal';
  private settingsSnapshot: Settings | null = null;
  private tutorialStep = 0;
  private tutorialEl: HTMLElement | null = null;
  private lastPanelSig = '';
  private buildBarEl = $('build-bar');
  private skillsEl = $('skills');

  constructor(cb: UICallbacks) {
    this.cb = cb;
    this.buildBuildBar();
    this.buildSkills();
    this.bindStatic();
  }

  // -------------------------------------------------------------- helpers
  private bindStatic() {
    $('btn-campaign').onclick = () => this.cb.onStartCampaign(this.diff);
    $('btn-continue').onclick = () => this.cb.onContinue();
    $('btn-endless').onclick = () => this.cb.onStartEndless();
    $('btn-research').onclick = () => this.openResearch();
    $('btn-settings').onclick = () => this.openSettings();
    $('btn-help').onclick = () => this.openHelp();
    $('btn-research-close').onclick = () => {
      this.hide('research');
      this.cb.onResearchClose();
    };
    $('btn-settings-close').onclick = () => {
      this.hide('settings');
      this.cb.onSettingsClose();
    };
    $('btn-help-close').onclick = () => {
      this.hide('help');
      this.cb.onHelpClose();
    };
    $('btn-speed').onclick = () => this.cb.onSpeed();
    $('btn-pause').onclick = () => this.cb.onPause();
    $('btn-sound').onclick = () => this.cb.onMute();
    $('btn-start-wave').onclick = () => this.cb.onStartWave();
    $('btn-resume').onclick = () => this.cb.onResume();
    $('btn-save-exit').onclick = () => this.cb.onSaveExit();
    $('btn-restart').onclick = () => this.cb.onRestart();
    $('btn-quit').onclick = () => this.cb.onQuit();
    $('btn-pause-settings').onclick = () => this.openSettings();
    $('btn-reroll').onclick = () => this.cb.onReroll();
    $('btn-intel').onclick = () => this.toggleIntel();
    $('btn-sheet').onclick = () => {
      this.buildBarEl.parentElement?.classList.toggle('expanded');
    };
    // prevent context menu on long press
    document.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('#hud')) e.preventDefault();
    });
  }

  show(name: keyof UI['screens']) {
    for (const k of Object.keys(this.screens) as (keyof UI['screens'])[]) {
      if (k === name) this.screens[k].classList.remove('hidden');
      else this.screens[k].classList.add('hidden');
    }
  }
  hide(name: keyof UI['screens']) {
    this.screens[name].classList.add('hidden');
  }
  showOnlyHud(extra?: keyof UI['screens']) {
    for (const k of Object.keys(this.screens) as (keyof UI['screens'])[]) {
      const on = k === 'hud' || k === extra;
      this.screens[k].classList.toggle('hidden', !on);
    }
  }

  setBootProgress(p: number, text: string) {
    ($('boot-fill') as HTMLElement).style.width = `${Math.round(p * 100)}%`;
    $('boot-status').textContent = text;
  }

  fatal(msg: string) {
    for (const k of Object.keys(this.screens) as (keyof UI['screens'])[]) this.screens[k].classList.add('hidden');
    $('fatal').classList.remove('hidden');
    $('fatal-msg').textContent = msg;
  }

  // -------------------------------------------------------------- menu
  renderMenu(save: SaveData, diff: Difficulty) {
    this.currentSave = save;
    this.diff = diff;
    const s = save.stats;
    $('menu-meta').innerHTML = `研究点 <b style="color:var(--c-gold)">${save.researchPoints}</b> RP<br/>共 ${s.totalRuns} 次出击 · ${s.totalKills} 击杀`;
    $('menu-stats').innerHTML = [
      ['最高波次', `${s.bestWave}`],
      ['无尽纪录', s.endlessBest > 0 ? `${s.endlessBest} 波` : '—'],
      ['通关次数', `${s.clears}`],
      ['困难通关', `${s.hardClears}`],
      ['累计击杀', `${s.totalKills}`],
      ['战役进度', save.campaign ? `第 ${save.campaign.wave} 波` : '—'],
    ]
      .map(
        ([k, v]) => `<div class="stat-cell"><b>${v}</b><span>${k}</span></div>`
      )
      .join('');
    $('research-points').textContent = `${save.researchPoints} RP`;
    const cont = $('btn-continue');
    cont.classList.toggle('hidden', !save.campaign);
    if (save.campaign) {
      const c = save.campaign;
      $('continue-info').textContent = `${DIFFICULTY[c.difficulty].name} · 第 ${c.wave} 波 · 基地 ${c.baseHp}`;
    }
    const endless = $('btn-endless') as HTMLButtonElement;
    endless.disabled = !save.unlockedEndless;
    endless.querySelector('.btn-s')!.textContent = save.unlockedEndless
      ? save.stats.endlessBest > 0
        ? `最佳 ${save.stats.endlessBest} 波`
        : '敌人无限增强'
      : '通关战役后解锁';
    $('diff-row').innerHTML = (['normal', 'hard'] as Difficulty[])
      .map(
        (d) =>
          `<button class="diff-btn ${d === diff ? 'active' : ''}" data-diff="${d}">${DIFFICULTY[d].name}</button>`
      )
      .join('');
    $('diff-row')
      .querySelectorAll<HTMLButtonElement>('.diff-btn')
      .forEach((b) => {
        b.onclick = () => {
          this.diff = b.dataset.diff as Difficulty;
          this.renderMenu(save, this.diff);
        };
      });
    $('diff-desc').textContent = DIFFICULTY[diff].desc;
    this.syncMuteIcon();
  }

  // -------------------------------------------------------------- build bar
  private buildBuildBar() {
    this.buildBarEl.innerHTML = TOWER_ORDER.map((id) => {
      const d = TOWERS[id];
      const col = `#${d.color.toString(16).padStart(6, '0')}`;
      return `<button class="build-card" data-tower="${id}" style="color:${col}">
        <span class="bc-key">${d.hotkey}</span>
        <span class="bc-icon">${TOWER_ICONS[id]}</span>
        <span class="bc-name">${d.name}</span>
        <span class="bc-cost">▣ ${d.cost}</span>
      </button>`;
    }).join('');
    this.buildBarEl.querySelectorAll<HTMLButtonElement>('.build-card').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.tower as TowerId;
        const next = this.selectedBuild === id ? null : id;
        this.cb.onSelectBuild(next);
      };
    });
  }

  setSelectedBuild(id: TowerId | null) {
    this.selectedBuild = id;
    this.buildBarEl.querySelectorAll<HTMLElement>('.build-card').forEach((b) => {
      b.classList.toggle('selected', b.dataset.tower === id);
    });
  }

  updateBuildAffordability(supply: number) {
    this.buildBarEl.querySelectorAll<HTMLElement>('.build-card').forEach((b) => {
      const id = b.dataset.tower as TowerId;
      b.classList.toggle('poor', supply < TOWERS[id].cost);
    });
  }

  // -------------------------------------------------------------- skills
  private buildSkills() {
    this.skillsEl.innerHTML = SKILLS.map((s) => {
      const glyph = s.id === 'airstrike' ? '✈' : s.id === 'freeze' ? '❄' : '✚';
      return `<button class="skill-btn" data-skill="${s.id}">
        <span class="sk-glyph">${glyph}</span>
        <span class="sk-name">${s.name}</span>
        <span class="sk-cd" style="display:none">0</span>
      </button>`;
    }).join('');
    this.skillsEl.querySelectorAll<HTMLButtonElement>('.skill-btn').forEach((b) => {
      b.onclick = () => this.cb.onSkill(b.dataset.skill as 'airstrike');
    });
  }

  updateSkills(states: { id: string; cd: number; max: number }[], armed: string | null) {
    this.skillsEl.querySelectorAll<HTMLElement>('.skill-btn').forEach((b) => {
      const st = states.find((s) => s.id === b.dataset.skill);
      if (!st) return;
      const cdEl = b.querySelector<HTMLElement>('.sk-cd')!;
      const ready = st.cd <= 0.01;
      b.classList.toggle('ready', ready);
      b.classList.toggle('armed', armed === st.id);
      if (ready) {
        cdEl.style.display = 'none';
      } else {
        cdEl.style.display = 'flex';
        cdEl.textContent = Math.ceil(st.cd).toString();
        const p = 1 - st.cd / Math.max(0.01, st.max);
        cdEl.style.background = `conic-gradient(rgba(2,8,12,.82) ${p * 360}deg, rgba(2,8,12,.94) 0deg)`;
      }
    });
  }

  // -------------------------------------------------------------- hud
  updateHud(d: {
    baseHp: number;
    maxBaseHp: number;
    supply: number;
    wave: number;
    totalWaves: number;
    enemies: number;
    remaining: number;
    tide: 'high' | 'low';
    speed: number;
    endless: boolean;
  }) {
    $('hud-base-val').textContent = `${Math.max(0, Math.ceil(d.baseHp))}/${d.maxBaseHp}`;
    const fill = $('hud-base-fill');
    const pct = Math.max(0, d.baseHp / d.maxBaseHp);
    fill.style.width = `${pct * 100}%`;
    fill.classList.toggle('low', pct < 0.34);
    $('hud-supply').textContent = `${Math.floor(d.supply)}`;
    $('hud-wave').textContent = d.endless ? `${d.wave}` : `${d.wave} / ${d.totalWaves}`;
    $('hud-enemies').textContent = `剩余 ${d.enemies + d.remaining}`;
    const tb = $('hud-tide');
    tb.classList.toggle('low', d.tide === 'low');
    $('hud-tide-text').textContent =
      d.tide === 'high' ? '涨潮 · 礁湾长路' : '退潮 · 浅滩捷径';
    $('btn-speed').textContent = `${d.speed}×`;
    this.updateBuildAffordability(d.supply);
  }

  setPrep(d: { active: boolean; wave: number; time: number; bonus: number }) {
    const banner = $('prep-banner');
    banner.classList.toggle('hidden', !d.active);
    if (!d.active) return;
    $('prep-wave').textContent = `WAVE ${d.wave}`;
    $('prep-countdown').textContent = `${Math.ceil(Math.max(0, d.time))}s`;
    $('early-bonus').textContent = `+${d.bonus}`;
  }

  setBoss(d: { name: string; hp: number; maxHp: number; phase: number } | null) {
    const bar = $('boss-bar');
    if (!d) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    $('boss-name').textContent = d.name;
    $('boss-fill').style.width = `${Math.max(0, (d.hp / d.maxHp) * 100)}%`;
    $('boss-phase').textContent = `阶段 ${d.phase}`;
  }

  setMutedIcon(muted: boolean) {
    const b = $('btn-sound');
    b.textContent = muted ? '✕' : '♪';
    b.classList.toggle('active', muted);
  }
  private syncMuteIcon() {
    if (this.currentSave) this.setMutedIcon(false);
  }

  // -------------------------------------------------------------- tower panel
  selectSlot(slot: number | null, tower: Tower | null, supply: number, sellRate = 0.6) {
    this.selectedSlot = slot;
    if (slot === null || !tower) {
      this.towerPanel.classList.add('hidden');
      document.body.classList.remove('panel-open');
      this.lastPanelSig = '';
      return;
    }
    this.renderTowerPanel(tower, supply, sellRate);
  }

  private statRows(t: Tower, stats = t.stats): [string, string][] {
    const rows: [string, string][] = [];
    if (t.type === 'radar') {
      rows.push(['光环攻速', `+${Math.round(stats.auraSpeed * 100)}%`]);
      rows.push(['光环半径', stats.auraRange.toFixed(1)]);
      rows.push(['标记增伤', `+${Math.round(stats.markBonus * 100)}%`]);
      rows.push(['覆盖炮塔', '—']);
      return rows;
    }
    rows.push(['伤害', stats.damage.toFixed(0)]);
    rows.push(['攻击间隔', `${stats.interval.toFixed(2)}s`]);
    rows.push(['射程', stats.range.toFixed(1)]);
    rows.push(['DPS', (stats.damage / stats.interval).toFixed(0)]);
    if (stats.multiTargets > 1) rows.push(['同时目标', `${Math.round(stats.multiTargets)}`]);
    if (stats.splash > 0) rows.push(['爆炸范围', stats.splash.toFixed(1)]);
    if (stats.slowFactor > 0) rows.push(['减速', `${Math.round(stats.slowFactor * 100)}% / ${stats.slowDuration.toFixed(1)}s`]);
    if (stats.chainCount > 0) rows.push(['连锁', `${Math.round(stats.chainCount)} 次`]);
    if (stats.armorPen > 0) rows.push(['穿甲', `${Math.round(Math.min(1, stats.armorPen) * 100)}%`]);
    if (stats.shieldMult > 1) rows.push(['破盾', `×${stats.shieldMult.toFixed(1)}`]);
    if (stats.pierceCount > 0) rows.push(['穿透', `${Math.round(stats.pierceCount) + 1} 个`]);
    if (stats.burnDps > 0) rows.push(['灼烧', `${stats.burnDps.toFixed(0)}/s`]);
    if (stats.critChance > 0) rows.push(['暴击', `${Math.round(stats.critChance * 100)}%`]);
    return rows;
  }

  private renderTowerPanel(t: Tower, supply: number, sellRate = 0.6) {
    const def = TOWERS[t.type];
    const col = `#${def.color.toString(16).padStart(6, '0')}`;
    const nextLevel = Math.min(5, t.level + 1);
    const nextStats = getTowerStats(t.type, nextLevel, t.branch);
    const cost = t.level >= 5 ? 0 : upgradeCost(t.type, nextLevel);
    const canAfford = supply >= cost;
    const cur = this.statRows(t);
    const nxt = this.statRows(t, nextStats);
    const sig = `${t.uid}:${t.level}:${t.branch}:${t.priority}:${t.kills}:${supply >= upgradeCost(t.type, nextLevel) ? 1 : 0}:${sellRate}`;
    if (sig === this.lastPanelSig && !this.towerPanel.classList.contains('hidden')) return;
    this.lastPanelSig = sig;

    const rows = cur
      .map(([k, v], i) => {
        const nv = nxt[i]?.[1];
        const better = nv && nv !== v && t.level < 5;
        return `<div class="tp-stat"><span>${k}</span><b class="${better ? 'up' : ''}">${v}${
          better ? ` <span style="opacity:.6">→ ${nv}</span>` : ''
        }</b></div>`;
      })
      .join('');

    let special = '';
    if (t.branch) {
      special = `<div class="tp-special">${def.branches[t.branch].signature}</div>`;
    } else {
      special = `<div class="tp-special">${def.desc}</div>`;
    }

    let upgradeArea = '';
    if (t.level >= 5) {
      upgradeArea = `<div class="tp-section">已满级</div><p class="hint">该炮塔已达到最终形态。</p>`;
    } else if (nextLevel === 4) {
      upgradeArea = `<div class="tp-section">选择专精（互斥）</div>
        <div class="branch-row">
          ${(['A', 'B'] as BranchId[])
            .map((b) => {
              const br = def.branches[b];
              return `<button class="branch-btn" data-branch="${b}" ${canAfford ? '' : 'disabled'}>
                <b>${br.name}</b>
                <span>${br.tagline}</span>
                <em>▣ ${cost}</em>
              </button>`;
            })
            .join('')}
        </div>`;
    } else {
      upgradeArea = `<div class="tp-actions">
        <button class="btn btn-primary btn-sm" id="tp-upgrade" ${canAfford ? '' : 'disabled'}>
          <span class="btn-k">升级 → Lv${nextLevel}</span>
          <span class="btn-s">▣ ${cost}${canAfford ? '' : ' · 补给不足'}</span>
        </button>
      </div>`;
    }

    this.towerPanel.innerHTML = `
      <div class="tp-head">
        <div class="tp-icon" style="color:${col}">${TOWER_ICONS[t.type]}</div>
        <div class="tp-title">
          <b>${def.name}</b>
          <span>${def.role}${t.branch ? ` · ${def.branches[t.branch].name}` : ''}</span>
        </div>
        <div class="tp-lv">Lv ${t.level}</div>
        <button class="tp-close" id="tp-close">✕</button>
      </div>
      <div class="tp-stats">${rows}</div>
      ${special}
      ${upgradeArea}
      <div class="tp-section">目标优先级</div>
      <div class="prio-row">
        ${PRIORITIES.map(
          (p) => `<button class="prio-btn ${t.priority === p.id ? 'active' : ''}" data-prio="${p.id}" title="${p.hint}">${p.label}</button>`
        ).join('')}
      </div>
      <div class="tp-actions">
        <button class="btn btn-ghost btn-sm" id="tp-sell">
          <span class="btn-k">出售</span>
          <span class="btn-s">返还 ▣ ${Math.round(t.invested * sellRate)}</span>
        </button>
      </div>
    `;
    this.towerPanel.classList.remove('hidden');
    document.body.classList.add('panel-open');

    const cls = this.towerPanel.querySelector<HTMLButtonElement>('#tp-close');
    if (cls) cls.onclick = () => {
      this.towerPanel.classList.add('hidden');
      document.body.classList.remove('panel-open');
      this.lastPanelSig = '';
    };
    const up = this.towerPanel.querySelector<HTMLButtonElement>('#tp-upgrade');
    if (up) up.onclick = () => this.cb.onUpgrade(t.slot);
    const sell = this.towerPanel.querySelector<HTMLButtonElement>('#tp-sell');
    if (sell) sell.onclick = () => this.cb.onSell(t.slot);
    this.towerPanel.querySelectorAll<HTMLButtonElement>('.branch-btn').forEach((b) => {
      b.onclick = () => this.cb.onUpgrade(t.slot, b.dataset.branch as BranchId);
    });
    this.towerPanel.querySelectorAll<HTMLButtonElement>('.prio-btn').forEach((b) => {
      b.onclick = () => this.cb.onPriority(t.slot, b.dataset.prio as TargetPriority);
    });
  }

  // -------------------------------------------------------------- intel
  toggleIntel() {
    this.intelOpen = !this.intelOpen;
    this.intelPanel.classList.toggle('hidden', !this.intelOpen);
  }

  renderIntel(w: {
    index: number;
    note: string;
    tide: 'high' | 'low';
    groups: { enemy: string; count: number }[];
    boss?: string;
  }) {
    const route = GROUND_ROUTE[w.tide];
    const items = w.groups
      .map((g) => {
        const e = ENEMIES[g.enemy as keyof typeof ENEMIES];
        if (!e) return '';
        const c = `#${e.color.toString(16).padStart(6, '0')}`;
        return `<div class="intel-item"><span class="intel-dot" style="background:${c}"></span><b>${e.name}</b> ×${g.count}<span style="opacity:.6">· ${e.desc}</span></div>`;
      })
      .join('');
    this.intelPanel.innerHTML = `
      <div class="intel-title">第 ${w.index} 波情报</div>
      <div class="intel-note">${w.note}</div>
      <div class="intel-list">${items}</div>
      <div class="intel-route">地面路线：${PATHS[route].name}（${w.tide === 'high' ? '涨潮' : '退潮'}）${
      w.groups.some((g) => g.enemy === 'drone' || g.enemy === 'boss_ray') ? ' · 含空中航线' : ''
    }${w.groups.some((g) => g.enemy === 'skiff') ? ' · 含东侧水道' : ''}</div>
    `;
  }

  // -------------------------------------------------------------- toasts
  toast(text: string, kind: 'info' | 'warn' | 'good' = 'info', dur = 2400) {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    this.toastLayer.appendChild(el);
    while (this.toastLayer.children.length > 4) this.toastLayer.firstElementChild?.remove();
    window.setTimeout(() => {
      el.style.transition = 'opacity .3s';
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 320);
    }, dur);
  }

  // -------------------------------------------------------------- perk
  showPerks(choices: string[], rerolls: number) {
    this.lastPerkChoices = choices;
    const cards = $('perk-cards');
    cards.innerHTML = choices
      .map((id) => {
        const p = PERK_BY_ID.get(id);
        if (!p) return '';
        const tagMap: Record<string, string> = {
          offense: '进攻',
          control: '控制',
          economy: '经济',
          skill: '技能',
          defense: '防御',
        };
        return `<div class="perk-card" data-perk="${id}">
          <span class="perk-tag">${tagMap[p.tag] ?? p.tag}</span>
          <span class="perk-name">${p.name}</span>
          <span class="perk-desc">${p.desc}</span>
          ${p.maxStacks > 1 ? `<span class="perk-stack">可叠加 · 上限 ${p.maxStacks}</span>` : '<span class="perk-stack">唯一</span>'}
        </div>`;
      })
      .join('');
    cards.querySelectorAll<HTMLElement>('.perk-card').forEach((c) => {
      c.onclick = () => this.cb.onPerk(c.dataset.perk!);
    });
    const rr = $('btn-reroll');
    rr.classList.toggle('hidden', rerolls <= 0);
    $('reroll-count').textContent = String(rerolls);
  }

  // -------------------------------------------------------------- result
  showResult(d: {
    win: boolean;
    title: string;
    sub: string;
    stats: [string, string][];
    reward: string;
    actions: { label: string; primary?: boolean; onClick: () => void }[];
  }) {
    $('result-title').textContent = d.title;
    $('result-title').className = `result-title ${d.win ? 'win' : 'lose'}`;
    $('result-sub').textContent = d.sub;
    $('result-stats').innerHTML = d.stats
      .map(([k, v]) => `<div class="rs-item"><span>${k}</span><b>${v}</b></div>`)
      .join('');
    $('result-reward').innerHTML = d.reward;
    const acts = $('result-actions');
    acts.innerHTML = '';
    d.actions.forEach((a) => {
      const b = document.createElement('button');
      b.className = `btn ${a.primary ? 'btn-primary' : 'btn-ghost'}`;
      b.innerHTML = `<span class="btn-k">${a.label}</span>`;
      b.onclick = a.onClick;
      acts.appendChild(b);
    });
    this.show('result');
  }

  // -------------------------------------------------------------- research
  openResearch() {
    // 面板内容由 Game 提供（研究等级 / 研究点），每次打开都重新渲染，避免从主菜单进入时空白
    this.cb.onResearchOpen();
    this.show('research');
  }

  renderResearch(levels: ResearchLevels, points: number) {
    $('rp-value').textContent = String(points);
    const branches: ('economy' | 'defense' | 'tactics')[] = ['economy', 'defense', 'tactics'];
    $('research-grid').innerHTML = branches
      .map((b) => {
        const nodes = RESEARCH.filter((n) => n.branch === b);
        return `<div class="res-col">
          <div class="res-col-title">${BRANCH_LABEL[b]}</div>
          ${nodes
            .map((n) => {
              const lv = levels[n.id] ?? 0;
              const maxed = lv >= n.maxLevel;
              const locked = !canResearch(n, levels) && !maxed;
              const cost = researchCost(n, lv);
              const poor = points < cost;
              return `<div class="res-node ${locked ? 'locked' : ''} ${maxed ? 'maxed' : ''}" data-node="${n.id}">
                <div class="res-node-head">
                  <b>${n.name}</b>
                  <div class="res-pips">${Array.from({ length: n.maxLevel })
                    .map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`)
                    .join('')}</div>
                </div>
                <p>${n.desc}</p>
                <div class="res-effect">${n.valueText(Math.max(1, lv))}${lv > 0 ? `　当前：${n.valueText(lv)}` : ''}</div>
                ${maxed ? '<div class="res-cost" style="color:var(--c-gold)">已满级</div>' : `<div class="res-cost ${poor ? 'poor' : ''}">▣ ${cost} RP</div>`}
                ${locked ? `<div class="res-req">需要：${n.requires ? RESEARCH.find((r) => r.id === n.requires!.id)?.name + ' Lv' + n.requires.level : ''}</div>` : ''}
              </div>`;
            })
            .join('')}
        </div>`;
      })
      .join('');
    $('research-grid').querySelectorAll<HTMLElement>('.res-node').forEach((el) => {
      el.onclick = () => {
        if (el.classList.contains('locked') || el.classList.contains('maxed')) return;
        this.cb.onBuyResearch(el.dataset.node!);
      };
    });
  }

  // -------------------------------------------------------------- settings
  openSettings() {
    if (this.currentSave) {
      this.settingsSnapshot = { ...this.currentSave.settings };
      this.renderSettings(this.currentSave.settings);
    }
    this.show('settings');
  }

  renderSettings(s: Settings) {
    const body = $('settings-body');
    body.innerHTML = `
      <div class="set-row"><label>总音量</label>
        <input type="range" id="set-master" min="0" max="100" value="${Math.round(s.master * 100)}" />
        <span class="val" id="v-master">${Math.round(s.master * 100)}</span></div>
      <div class="set-row"><label>音乐</label>
        <input type="range" id="set-music" min="0" max="100" value="${Math.round(s.music * 100)}" />
        <span class="val" id="v-music">${Math.round(s.music * 100)}</span></div>
      <div class="set-row"><label>音效</label>
        <input type="range" id="set-sfx" min="0" max="100" value="${Math.round(s.sfx * 100)}" />
        <span class="val" id="v-sfx">${Math.round(s.sfx * 100)}</span></div>
      <div class="set-row"><label>画质</label>
        <div class="seg" id="seg-quality">
          ${(['low', 'medium', 'high'] as const)
            .map((q) => `<button data-q="${q}" class="${s.quality === q ? 'active' : ''}">${q === 'low' ? '低' : q === 'medium' ? '中' : '高'}</button>`)
            .join('')}
        </div></div>
      <div class="set-row"><label>伤害数字</label>
        <div class="seg" id="seg-dmg">
          <button data-v="1" class="${s.damageNumbers ? 'active' : ''}">开</button>
          <button data-v="0" class="${!s.damageNumbers ? 'active' : ''}">关</button>
        </div></div>
      <div class="set-row"><label>震屏</label>
        <div class="seg" id="seg-shake">
          <button data-v="1" class="${s.screenShake ? 'active' : ''}">开</button>
          <button data-v="0" class="${!s.screenShake ? 'active' : ''}">关</button>
        </div></div>
      <div class="set-row"><label>特效强度</label>
        <input type="range" id="set-fx" min="30" max="140" value="${Math.round(s.fxIntensity * 100)}" />
        <span class="val" id="v-fx">${Math.round(s.fxIntensity * 100)}%</span></div>
      <div class="set-row" style="border-top:1px solid var(--line);padding-top:12px">
        <label style="color:var(--c-red)">清除进度</label>
        <button class="btn btn-ghost btn-sm" id="btn-reset" style="min-width:120px;align-items:center;text-align:center"><span class="btn-k" style="font-size:12px">重置全部存档</span></button>
      </div>
    `;
    const cur = { ...s };
    const emit = () => this.cb.onSettingsChange({ ...cur });
    const bindRange = (id: string, key: 'master' | 'music' | 'sfx' | 'fxIntensity', div = 100) => {
      const el = body.querySelector<HTMLInputElement>(`#${id}`)!;
      const val = body.querySelector<HTMLElement>(`#v-${id.replace('set-', '')}`)!;
      el.oninput = () => {
        cur[key] = Number(el.value) / div;
        val.textContent = key === 'fxIntensity' ? `${el.value}%` : el.value;
        emit();
      };
    };
    bindRange('set-master', 'master');
    bindRange('set-music', 'music');
    bindRange('set-sfx', 'sfx');
    bindRange('set-fx', 'fxIntensity');

    body.querySelectorAll<HTMLButtonElement>('#seg-quality button').forEach((b) => {
      b.onclick = () => {
        cur.quality = b.dataset.q as Settings['quality'];
        body.querySelectorAll('#seg-quality button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        emit();
      };
    });
    body.querySelectorAll<HTMLButtonElement>('#seg-dmg button').forEach((b) => {
      b.onclick = () => {
        cur.damageNumbers = b.dataset.v === '1';
        body.querySelectorAll('#seg-dmg button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        emit();
      };
    });
    body.querySelectorAll<HTMLButtonElement>('#seg-shake button').forEach((b) => {
      b.onclick = () => {
        cur.screenShake = b.dataset.v === '1';
        body.querySelectorAll('#seg-shake button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        emit();
      };
    });
    body.querySelector<HTMLButtonElement>('#btn-reset')!.onclick = () => {
      if (confirm('确定要清除所有研究进度、记录与存档吗？此操作不可撤销。')) {
        this.cb.onResetProgress();
      }
    };
  }

  // -------------------------------------------------------------- help / tutorial
  openHelp() {
    $('help-body').innerHTML = `
      <h3>核心循环</h3>
      <ul>
        <li>查看下一波情报 → 建造与升级 → 开波 → 释放技能与调整火力 → 获得补给 → 继续投资。</li>
        <li>击杀敌人与完成波次获得<b>补给</b>；提前开波可获得额外补给。</li>
        <li>出售炮塔返还投入的 60%（可被研究提升）。</li>
      </ul>
      <h3>潮汐机制</h3>
      <ul>
        <li><b>涨潮</b>：浅滩被淹没，敌人走西侧<b>礁湾长路</b>。</li>
        <li><b>退潮</b>：露出东侧<b>浅滩捷径</b>，敌人更快抵达基地。</li>
        <li>潮汐只在波次边界切换，地面上的虚线箭头会提前显示下一波实际路线。</li>
      </ul>
      <h3>操作</h3>
      <ul>
        <li>点击底部炮塔卡片 → 点击地面平台建造；点击已建炮塔查看面板。</li>
        <li>单指拖动空白区域平移视角，双指捏合缩放，右上角按钮可复位。</li>
        <li>快捷键：<code>1-6</code> 选择炮塔，<code>Q/W/E</code> 技能，<code>空格</code> 开波/暂停，<code>Esc</code> 暂停。</li>
      </ul>
      <h3>协同要点</h3>
      <ul>
        <li>冻结目标被榴弹或磁轨重击会触发<b>碎裂</b>范围伤害。</li>
        <li>电弧击破护盾后会造成<b>易伤窗口</b>，此时集中爆发收益最高。</li>
        <li>雷达支援塔的光环不无限叠加：第一座全额、第二座半额，其余无效。</li>
        <li>Boss 对连续控制有递减抗性，控制塔仍然有价值但无法永久锁死。</li>
      </ul>
      <h3>Boss 应对</h3>
      <ul>
        <li><b>巨型寄居蟹</b>：甲壳周期性开启，暴露时伤害翻倍，抓住窗口爆发。</li>
        <li><b>机械鳐鱼</b>：空中单位，会召唤护盾无人机，需要充足对空火力。</li>
        <li><b>深海战争巨兽</b>：召唤援军、电磁干扰炮塔、蓄力冲锋，注意地面预警圈。</li>
      </ul>
    `;
    this.show('help');
  }

  startTutorial() {
    this.tutorialStep = 1;
    this.tutorialEl = document.createElement('div');
    this.tutorialEl.className = 'toast good';
    this.tutorialEl.style.cssText =
      'position:absolute;left:50%;top:calc(var(--safe-t) + 132px);transform:translateX(-50%);z-index:22;max-width:80vw;font-size:12.5px;line-height:1.6;pointer-events:none;';
    this.tutorialEl.innerHTML = `第一步：点击底部的 <b>速射炮塔</b> 卡片，然后点地图上的橙色平台建造。 <button class="btn btn-ghost btn-sm" style="margin-top:6px;min-height:30px;align-items:center;text-align:center;display:flex;pointer-events:auto"><span class="btn-k" style="font-size:11px">跳过教学</span></button>`;
    this.tutorialEl.querySelector('button')!.onclick = () => {
      this.endTutorial();
      this.cb.onTutorialSkip();
    };
    $('hud').appendChild(this.tutorialEl);
  }

  tutorialEvent(kind: 'build' | 'upgrade' | 'wave') {
    if (!this.tutorialEl) return;
    const text: Record<string, string> = {
      build: '第二步：点击刚建好的炮塔，在右侧面板点击 <b>升级</b> 提升火力。',
      upgrade: '第三步：点击 <b>立即开波</b> 开始防守，注意敌人走的是哪条路线。',
      wave: '提示：点击右上角 <b>情报</b> 可以随时查看下一波构成。教学结束。',
    };
    this.tutorialEl.innerHTML = text[kind];
    if (kind === 'wave') {
      window.setTimeout(() => this.endTutorial(), 4200);
    }
  }

  endTutorial() {
    this.tutorialEl?.remove();
    this.tutorialEl = null;
  }

  // -------------------------------------------------------------- misc
  flashScreen(color = 'rgba(255,90,74,0.22)') {
    const el = document.createElement('div');
    el.style.cssText = `position:absolute;inset:0;background:${color};pointer-events:none;z-index:6;transition:opacity .4s;`;
    $('app').appendChild(el);
    requestAnimationFrame(() => {
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 420);
    });
  }

  setCursorHint(text: string | null) {
    const el = $('cursor-hint');
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.classList.remove('hidden');
    el.textContent = text;
  }
}
