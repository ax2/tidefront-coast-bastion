import { chromium } from 'playwright';

// 截取 README / Release 用的高清静帧（1440×900）
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.addInitScript(() => {
  localStorage.setItem('tidefront.save.v1', JSON.stringify({
    version: 3,
    research: { eco_1: 2, def_1: 1 },
    researchPoints: 7,
    stats: { bestWave: 12, endlessBest: 23, clears: 1, hardClears: 0, totalKills: 640, totalRuns: 4 },
    settings: { master: 0.7, music: 0.5, sfx: 0.8, quality: 'high', damageNumbers: true, screenShake: true, fxIntensity: 1 },
    campaign: null, unlockedEndless: true, seenTutorial: true, playerName: '指挥官',
  }));
});
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
const wait = (ms) => page.waitForTimeout(ms);
const slot = (id) => page.evaluate((i) => window.__tidefront.slotScreenPos(i), id);

await wait(3000);
await page.screenshot({ path: 'docs/screenshots/menu.jpg', type: 'jpeg', quality: 88 });

await page.click('#btn-campaign');
await wait(1500);
await page.screenshot({ path: 'docs/screenshots/prep.jpg', type: 'jpeg', quality: 88 });

// 建一排塔
await page.evaluate(() => {
  const b = window.__tidefront.battle;
  const plan = [[0, 'gatling'], [2, 'mortar'], [7, 'frost'], [5, 'gatling'], [11, 'arc'], [10, 'rail'], [8, 'gatling'], [3, 'frost'], [14, 'arc'], [13, 'radar']];
  b.supply = 4000;
  for (const [s, t] of plan) {
    b.build(s, t);
    for (let i = 0; i < 4; i++) b.upgrade(s, i === 0 ? 'A' : undefined);
  }
  b.supply = 900;
});
await wait(900);

// 升级面板（4 级分支选择）
const p = await slot(0);
await page.mouse.click(p.x, p.y);
await wait(1400);
await page.screenshot({ path: 'docs/screenshots/tower-panel.jpg', type: 'jpeg', quality: 88 });
await page.click('#tp-close');
await wait(500);

// 战斗
await page.click('#btn-start-wave');
await wait(1200);
await page.evaluate(() => {
  const g = window.__tidefront;
  const b = g.battle;
  // 让敌群出现在基地前方的可视区域，方便截图
  const ids = ['grunt', 'crab', 'turtle', 'shield', 'drone', 'jelly', 'repair', 'skiff'];
  for (let i = 0; i < 16; i++) b.debugSpawn(ids[i % ids.length], 62 + i * 4);
});
await wait(700);
await page.screenshot({ path: 'docs/screenshots/combat.jpg', type: 'jpeg', quality: 88 });

// 战术强化
await page.evaluate(() => window.__tidefront.debugOfferPerk());
await wait(1800);
await page.screenshot({ path: 'docs/screenshots/perk.jpg', type: 'jpeg', quality: 88 });
const card = await page.$('.perk-card');
if (card) { await card.click(); await wait(800); }

// Boss
await page.evaluate(() => window.__tidefront.debugSetWave(20, 3000));
await wait(1200);
await page.click('#btn-start-wave');
await wait(6000);
await page.screenshot({ path: 'docs/screenshots/boss.jpg', type: 'jpeg', quality: 88 });

// 研究树（回菜单）
await page.evaluate(() => window.__tidefront.debugState());
await page.click('#btn-pause');
await wait(600);
await page.click('#btn-quit');
await wait(1400);
await page.click('#btn-research');
await wait(1000);
await page.screenshot({ path: 'docs/screenshots/research.jpg', type: 'jpeg', quality: 88 });
await page.click('#btn-research-close');
await wait(600);

// 设置
await page.click('#btn-settings');
await wait(800);
await page.screenshot({ path: 'docs/screenshots/settings.jpg', type: 'jpeg', quality: 88 });
await page.click('#btn-settings-close');
await wait(500);

console.log('docs shots done');
await browser.close();
