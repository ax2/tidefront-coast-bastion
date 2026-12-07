import { chromium } from 'playwright';

// 验收脚本：失败路径 / 存档继续 / 设置持久化 / 研究生效 / 无尽解锁 / 重开清理 / 音频
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const results = [];
const check = (name, ok, extra = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`;
  results.push(line);
  console.log(line);
};
const wait = (ms) => page.waitForTimeout(ms);
const readSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('tidefront.save.v1') || 'null'));
const BASE_SAVE = {
  version: 3, research: {}, researchPoints: 0,
  stats: { bestWave: 0, endlessBest: 0, clears: 0, hardClears: 0, totalKills: 0, totalRuns: 0 },
  settings: { master: 0.8, music: 0.6, sfx: 0.8, quality: 'medium', damageNumbers: true, screenShake: true, fxIntensity: 1 },
  campaign: null, unlockedEndless: false, seenTutorial: true, playerName: '指挥官',
};
const open = async (patch = {}) => {
  await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
  await page.evaluate((s) => localStorage.setItem('tidefront.save.v1', JSON.stringify(s)), { ...BASE_SAVE, ...patch });
  await page.reload({ waitUntil: 'load' });
  await wait(2500);
};

// ================= A. 失败路径 + 重开清理 =================
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
await page.evaluate(() => localStorage.removeItem('tidefront.save.v1'));
await page.reload({ waitUntil: 'load' });
await wait(2500);
await page.click('#btn-campaign');
await wait(700);
await page.evaluate(() => {
  const g = window.__tidefront;
  g.debugTimeScale = 4;
  g.debugSetWave(19, 0); // 后期波次、不建塔：敌人会直接漏到基地
  g.battle.baseHp = 2; // 任意一次漏防即失败
  g.battle.callWave();
});
let phase = '';
for (let i = 0; i < 45; i++) {
  await wait(1000);
  phase = await page.evaluate(() => window.__tidefront.debugState().phase);
  if (phase === 'lost') break;
}
check('失败路径：基地耐久归零 → lost', phase === 'lost', 'phase=' + phase);
await wait(1600);
const res = await page.evaluate(() => {
  const el = document.querySelector('#result');
  return { visible: el ? !el.classList.contains('hidden') : false, title: (document.querySelector('#result-title') || {}).textContent.trim() };
});
check('失败结算界面出现', res.visible && res.title.length > 0, res.title);
await page.screenshot({ path: 'docs/screenshots/defeat.jpg', type: 'jpeg', quality: 88 });

await page.click('#result-actions button >> nth=0');
await wait(1600);
const afterRestart = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  return { enemies: b.enemyCount(), towers: b.towers.length, supply: Math.round(b.supply), phase: b.phase };
});
check('重试后战斗状态被清理', afterRestart.towers === 0 && afterRestart.enemies === 0, JSON.stringify(afterRestart));

// ================= B. 存档快照 + 继续 + 设置 =================
await page.evaluate(() => {
  const g = window.__tidefront;
  g.debugSetWave(1, 900);
  g.battle.callWave();
});
let snap = null;
for (let i = 0; i < 40; i++) {
  await wait(1000);
  const s = await readSave();
  if (s && s.campaign) { snap = s.campaign; break; }
}
check('波次结束后写入战役快照', !!snap, snap ? `wave=${snap.wave} hp=${snap.baseHp} towers=${snap.towers.length}` : 'null');

await page.reload({ waitUntil: 'load' });
await wait(2600);
const cont = await page.evaluate(() => {
  const b = document.querySelector('#btn-continue');
  return { hidden: b ? b.classList.contains('hidden') : true, text: ((document.querySelector('#continue-info') || {}).textContent || '').trim() };
});
check('刷新后出现"继续战役"', !cont.hidden, cont.text.replace(/\s+/g, ' ').slice(0, 40));
await page.click('#btn-continue');
await wait(2400);
const resumed = await page.evaluate(() => window.__tidefront.debugState());
check('继续战役恢复到存档波次', resumed.screen === 'battle' && resumed.wave >= 1, `wave=${resumed.wave} hp=${resumed.baseHp} towers=${resumed.towers.length}`);

await page.click('#btn-pause');
await wait(600);
await page.click('#btn-pause-settings');
await wait(800);
await page.click('#seg-quality button[data-q="low"]');
await page.click('#seg-dmg button[data-v="0"]');
await page.evaluate(() => {
  const el = document.querySelector('#set-master');
  el.value = '31';
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
await wait(700);
await page.reload({ waitUntil: 'load' });
await wait(2600);
const settings = (await readSave()).settings;
check(
  '设置写入并跨刷新保留',
  settings.quality === 'low' && Math.abs(settings.master - 0.31) < 0.02 && settings.damageNumbers === false,
  JSON.stringify(settings)
);

// ================= C. 研究 + 无尽 + 音频 =================
await open({ researchPoints: 40 });
await page.click('#btn-research');
await wait(1000);
const before = await page.evaluate(() => ({ rp: window.__tidefront.save.researchPoints, lv: window.__tidefront.save.research.eco_supply || 0 }));
await page.click('.res-node[data-node="eco_supply"]');
await wait(800);
const after = await page.evaluate(() => ({ rp: window.__tidefront.save.researchPoints, lv: window.__tidefront.save.research.eco_supply || 0 }));
check('研究节点可购买并扣研究点', after.lv === before.lv + 1 && after.rp < before.rp, `lv ${before.lv}->${after.lv}, rp ${before.rp}->${after.rp}`);
await page.screenshot({ path: 'docs/screenshots/research.jpg', type: 'jpeg', quality: 88 });
await page.click('#btn-research-close');
await wait(600);
await page.click('#btn-campaign');
await wait(1400);
const supply = await page.evaluate(() => Math.round(window.__tidefront.battle.supply));
check('研究加成进入战斗生效（起始补给 > 340）', supply > 340, 'startSupply=' + supply);

await open({ unlockedEndless: true });
const endless = await page.evaluate(() => {
  const b = document.querySelector('#btn-endless');
  return { disabled: b ? b.disabled : true, text: b ? b.textContent.replace(/\s+/g, ' ').trim() : '' };
});
check('无尽模式通关后解锁可点', endless.disabled === false, endless.text.slice(0, 26));
await page.click('#btn-endless');
await wait(2600);
const endlessState = await page.evaluate(() => window.__tidefront.debugState());
check('无尽模式可以进入战斗', endlessState.screen === 'battle', JSON.stringify({ wave: endlessState.wave, phase: endlessState.phase }));

const audio1 = await page.evaluate(() => window.__tidefront.debugAudio());
await page.click('#btn-sound');
await wait(700);
const muted = await page.evaluate(() => window.__tidefront.debugAudio());
await page.click('#btn-sound');
await wait(500);
const unmuted = await page.evaluate(() => window.__tidefront.debugAudio());
check(
  '音频交互后 running，静音归零且可恢复',
  audio1.state === 'running' && muted.master < 0.02 && unmuted.master > 0.05,
  JSON.stringify({ audio1, muted, unmuted })
);

console.log('\n---- 汇总 ----');
console.log(results.join('\n'));
console.log('PAGE ERRORS:', errors.length ? errors.slice(0, 5).join(' | ') : 'none');
await browser.close();
