import { chromium } from 'playwright';
import fs from 'node:fs';

// 1 分钟演示视频录制：主菜单 → 建塔 → 升级/分支 → 战斗/技能 → Boss → 强化
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: 'shots/video', size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.addInitScript(() => {
  localStorage.removeItem('tidefront.save.v1');
});
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });

const wait = (ms) => page.waitForTimeout(ms);
const slot = (id) => page.evaluate((i) => window.__tidefront.slotScreenPos(i), id);

const buildAt = async (id, tower, tail = 800) => {
  const p = await slot(id);
  // 建造卡是开关：已经处于该塔的建造模式时不要再点，否则会取消
  const armed = await page.evaluate(() => window.__tidefront.debugState().buildType);
  if (armed !== tower) {
    await page.click(`.build-card[data-tower="${tower}"]`);
    await wait(450);
  }
  await page.mouse.move(p.x, p.y);
  await wait(450); // 让玩家看清射程预览圈
  await page.mouse.click(p.x, p.y);
  await wait(tail);
};

await wait(3200); // 启动 + 主菜单镜头扫视
await page.click('#btn-campaign');
await wait(1500); // 备战横幅

await buildAt(0, 'gatling', 900);
await buildAt(2, 'gatling', 600);
await buildAt(11, 'mortar', 600);
await buildAt(7, 'frost', 900);

// 升级面板 + 4 级分支选择（演示用：补足补给以便连续升级）
await page.evaluate(() => window.__tidefront.debugGrant(700));
await wait(400);
const p0 = await slot(0);
await page.mouse.click(p0.x, p0.y);
await wait(1400);
for (let i = 0; i < 3; i++) {
  const b = await page.$('#tp-upgrade');
  if (!b || (await b.isDisabled())) break;
  try { await b.click({ timeout: 4000 }); } catch { break; }
  await wait(950);
}
await wait(1500); // 分支按钮出现
const br = await page.$('.branch-btn[data-branch="A"]');
if (br) { await br.click(); await wait(1200); }
await page.click('#tp-close');
await wait(600);

// 开波 + 战斗
await page.click('#btn-start-wave');
await wait(1200);
await wait(4200);

// 空袭
await page.click('.skill-btn[data-skill="airstrike"]');
await wait(900);
const strike = await page.evaluate(() => {
  const g = window.__tidefront;
  const b = g.battle;
  const e = [...b.enemies].sort((x, y) => y.dist - x.dist)[0];
  return e ? g.projectPoint(e.pos.x, 0, e.pos.z) : { x: 640, y: 360 };
});
await page.mouse.move(strike.x, strike.y);
await wait(600);
await page.mouse.click(strike.x, strike.y);
await wait(2400);

// 寒冰脉冲
await page.click('.skill-btn[data-skill="freeze"]');
await wait(700);
await page.mouse.click(strike.x + 30, strike.y + 10);
await wait(1800);
await wait(2200);

// Boss 战（第 5 波巨型寄居蟹）
await page.evaluate(() => window.__tidefront.debugSetWave(5, 1600));
await wait(1500);
await page.evaluate(() => {
  const g = window.__tidefront;
  const b = g.battle;
  b.build(10, 'rail'); b.build(14, 'arc'); b.build(3, 'gatling');
  for (const s of [0, 2, 7, 10, 11, 14, 3]) {
    for (let i = 0; i < 4; i++) if (!b.upgrade(s, 'A')) break;
  }
});
await wait(900);
await page.click('#btn-start-wave');
await wait(6200); // Boss 入场 + 血条 + 阶段

// 战术强化三选一
await page.evaluate(() => window.__tidefront.debugOfferPerk());
await wait(2600);
const card = await page.$('.perk-card');
if (card) { await card.click(); await wait(1300); }

// 拉远看全局
await page.mouse.move(640, 400);
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 120); await wait(180); }
await wait(2600);

const video = page.video();
await page.close();
const path = await video.path();
console.log('VIDEO', path);
await ctx.close();
await browser.close();
const out = 'shots/video/demo-raw.webm';
fs.copyFileSync(path, out);
console.log('SAVED', out, fs.statSync(out).size);
