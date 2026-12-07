import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => {
  localStorage.setItem('tidefront.save.v1', JSON.stringify({
    version: 3, research: {}, researchPoints: 0,
    stats: { bestWave: 0, endlessBest: 0, clears: 0, hardClears: 0, totalKills: 0, totalRuns: 0 },
    settings: { master: 0, music: 0, sfx: 0, quality: 'low', damageNumbers: false, screenShake: false, fxIntensity: 1 },
    campaign: null, unlockedEndless: false, seenTutorial: true, playerName: '指挥官',
  }));
});
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
await page.waitForTimeout(2000);
await page.click('#btn-campaign');
await page.waitForTimeout(600);

// slot, tower, branch — ordered by build priority; covers west reef + east shallows from wave 1
const PLAN = [
  [0, 'gatling', 'A'],   // 西岸礁台：高潮流
  [7, 'gatling', 'A'],   // 浅滩咽喉：低潮流
  [2, 'gatling', 'A'],   // 礁湾转角
  [5, 'gatling', 'A'],   // 东岸沙脊
  [11, 'mortar', 'B'],   // 北岸中段交汇
  [10, 'rail', 'A'],     // 中央高地
  [8, 'frost', 'A'],     // 东侧腹地
  [3, 'frost', 'A'],     // 西侧腹地
  [13, 'radar', 'A'],    // 最后防线
  [14, 'arc', 'A'],      // 基地前沿
  [9, 'gatling', 'B'],
  [4, 'mortar', 'B'],
  [12, 'arc', 'A'],
  [16, 'rail', 'B'],
  [1, 'rail', 'A'],
  [6, 'gatling', 'B'],
  [15, 'arc', 'B'],
  [17, 'mortar', 'A'],
];

const spend = async () => page.evaluate(({ PLAN }) => {
  const b = window.__tidefront.battle;
  const acts = [];
  for (let guard = 0; guard < 80; guard++) {
    const cands = [];
    for (const [slot, type] of PLAN) {
      if (b.towerBySlot.has(slot)) continue;
      const cost = b.buildCost(type);
      if (b.supply >= cost) cands.push({ kind: 'build', slot, type, cost });
    }
    for (const [slot] of PLAN) {
      const t = b.towerBySlot.get(slot);
      if (!t || t.level >= 5) continue;
      const c = window.__tidefront.upgradePrice(slot);
      if (c != null && b.supply >= c) cands.push({ kind: 'up', slot, cost: c });
    }
    if (!cands.length) break;
    cands.sort((x, y) => x.cost - y.cost);
    const buildCand = cands.find((c) => c.kind === 'build');
    const pick = b.towers.length < 6 && buildCand ? buildCand : cands[0];
    const plan = PLAN.find((p) => p[0] === pick.slot);
    if (pick.kind === 'build') {
      if (!b.build(pick.slot, pick.type)) break;
      acts.push(`build ${pick.slot}:${pick.type}`);
    } else {
      const t = b.towerBySlot.get(pick.slot);
      const branch = plan ? plan[2] : 'A';
      const lv = t.level;
      if (!b.upgrade(pick.slot, lv + 1 === 4 ? branch : undefined)) break;
      acts.push(`up ${pick.slot}:${t.type} ${lv}->${lv + 1}${lv + 1 === 4 ? branch : ''}`);
    }
  }
  return acts;
}, { PLAN });

await page.evaluate(() => { window.__tidefront.debugTimeScale = 8; });
await page.evaluate(() => window.__tidefront.debugGrant(300));
await spend();

let last = '';
let guard = 0;
const done = new Set();
const shots = new Set();
while (guard++ < 1400) {
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const g = window.__tidefront; const b = g.battle;
    if (b.phase !== 'wave') return;
    const alive = b.enemies.filter((e) => e.alive);
    if (!alive.length) return;
    // 找最密集的点：取血量最高敌人附近的簇
    const heavy = [...alive].sort((x, y) => y.hp - x.hp)[0];
    if (b.skillReady('repair') && b.baseHp < b.maxBaseHp * 0.72) b.castSkill('repair');
    if (b.skillReady('freeze') && alive.length >= 5) b.castSkill('freeze', heavy.pos.clone());
    if (b.skillReady('airstrike') && alive.length >= 4) b.castSkill('airstrike', heavy.pos.clone());
  });
  const st = await page.evaluate(() => window.__tidefront.debugState());
  const line = `w=${st.wave} ph=${st.phase} hp=${st.baseHp} sup=${st.supply} en=${st.enemies} k=${st.kills} lk=${st.leaked} tw=${st.towers.length} lv=${st.towers.reduce((a, t) => a + t.level, 0)} perks=${st.perks.length} boss=${st.boss ? st.boss.name + ':' + st.boss.hp : '-'}`;
  if (line !== last) { console.log(line); last = line; }

  if (st.phase === 'perk') {
    const cards = await page.$$('.perk-card');
    if (cards.length) {
      const id = await cards[0].evaluate((e) => e.dataset.perk);
      console.log('  perk ->', id);
      await cards[0].click();
      await page.waitForTimeout(400);
    }
    continue;
  }
  if (st.phase === 'prep' && !done.has(st.wave)) {
    done.add(st.wave);
    const acts = await spend();
    if (acts.length) console.log('  act:', acts.join(', '));
  }
  if (st.phase === 'wave' && st.boss && !shots.has(st.wave)) {
    shots.add(st.wave);
    await page.screenshot({ path: `shots/70-boss-w${st.wave}.png` });
    console.log('  shot boss wave', st.wave);
  }
  if (st.phase === 'won' || st.phase === 'lost') {
    console.log('END:', st.phase, 'wave', st.wave, 'hp', st.baseHp);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'shots/71-result.png' });
    break;
  }
}
console.log('ERRORS:', errors.slice(0, 8).join(' | ') || 'none');
await browser.close();
