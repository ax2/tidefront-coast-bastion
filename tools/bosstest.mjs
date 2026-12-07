import { chromium } from 'playwright';
// 在“第 10 波典型防御”下单独检验机械鳐鱼是否能在抵达基地前被击杀
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
page.on('pageerror', e => console.log('ERR', e.message));
await page.addInitScript(() => localStorage.removeItem('tidefront.save.v1'));
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
await page.waitForTimeout(2300);
await page.click('#btn-campaign');
await page.waitForTimeout(600);
await page.evaluate(() => {
  const b = window.__tidefront.battle;
  b.supply = 5000;
  // 模拟第 10 波玩家常见配置：14 座塔，平均 3 级
  const plan = [[0,'gatling'],[7,'gatling'],[2,'gatling'],[5,'gatling'],[11,'mortar'],[10,'rail'],[8,'frost'],[3,'frost'],[13,'radar'],[14,'arc'],[9,'gatling'],[4,'mortar'],[12,'arc'],[16,'rail']];
  for (const [s,t] of plan) {
    b.build(s,t);
    for (let i=0;i<2;i++) b.upgrade(s, 'A');
  }
  b.supply = 0;
});
await page.evaluate(() => { window.__tidefront.debugTimeScale = 3; window.__tidefront.debugSetWave(10, 0); });
await page.waitForTimeout(400);
await page.evaluate(() => { const b = window.__tidefront.battle; b.baseHp = 40; b.callWave(); b.debugSpawn('boss_ray', 4); });
let last = null;
for (let i = 0; i < 110; i++) {
  await page.waitForTimeout(1000);
  const s = await page.evaluate(() => {
    const b = window.__tidefront.battle;
    const boss = b.enemies.find(e => e.type === 'boss_ray');
    return boss ? { hp: Math.round(boss.hp), shield: Math.round(boss.shield), p: Math.round(boss.dist) } : { dead: true, baseHp: b.baseHp };
  });
  if (s.dead) { console.log('RESULT boss gone, baseHp=' + s.baseHp); break; }
  last = s;
}
if (last) console.log('RESULT boss survived: hp=' + last.hp + ' shield=' + last.shield + ' dist=' + last.p);
await browser.close();
