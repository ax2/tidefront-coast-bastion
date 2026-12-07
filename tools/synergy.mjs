import { chromium } from 'playwright';

// 机制验收：冻结碎裂 / 电弧破盾易伤 / 雷达光环 / 目标优先级 / 潮汐换路
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const results = [];
const check = (name, ok, extra = '') => {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`;
  results.push(line);
  console.log(line);
};

await page.addInitScript(() => localStorage.removeItem('tidefront.save.v1'));
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
await page.waitForTimeout(2400);
await page.click('#btn-campaign');
await page.waitForTimeout(700);

// 准备：给足补给，建齐相关塔
await page.evaluate(() => {
  const b = window.__tidefront.battle;
  b.supply = 6000;
  b.build(13, 'radar');   // 光环半径 12，14 号位在 10.4 之内
  b.build(14, 'gatling');
  b.build(12, 'arc');
  b.build(11, 'mortar');
  b.build(8, 'frost');
});

// 1) 冻结碎裂：冻结一个敌人，用重击打它，附近敌人应受到溅射伤害
const shatter = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  b.callWave();
  return true;
});
await page.waitForTimeout(600);
const shatterRes = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  const a = b.debugSpawn('turtle', 80);
  const c = b.debugSpawn('grunt', 80);
  c.pos.copy(a.pos).add({ x: 0.6, y: 0, z: 0.6 });
  b.applyFreeze(a, 2.5);
  const before = c.hp;
  b.damageEnemy(a, 200, { isHeavy: true, source: 'tower', towerId: 'mortar' });
  return { skip: false, before, after: c.hp, frozen: b.isFrozen(a) };
});
check(
  '冻结目标被重击 → 碎裂溅射伤害邻近敌人',
  !shatterRes.skip && shatterRes.after < shatterRes.before,
  JSON.stringify(shatterRes)
);

// 2) 电弧破盾 → 易伤窗口
const shieldRes = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  const e = b.debugSpawn('shield', 40);
  const tower = b.towerBySlot.get(12);
  const before = e.shield;
  b.damageEnemy(e, 9999, { towerId: 'arc', source: 'tower', tower });
  return { before, shield: Math.round(e.shield), vuln: e.vulnUntil > b.time, vulnAmt: e.vulnAmt };
});
check(
  '电弧击破护盾 → 进入易伤窗口',
  shieldRes.shield === 0 && shieldRes.vuln === true,
  JSON.stringify(shieldRes)
);

// 3) 雷达光环：附近炮塔获得攻速加成
const auraRes = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  const radar = b.towerBySlot.get(13);
  const near = b.towerBySlot.get(14);
  return { auraSpeed: radar.stats.auraSpeed, nearBuff: near.buffSpeed || 0, nearInterval: near.stats.interval };
});
check('雷达光环为附近炮塔提供攻速加成', auraRes.auraSpeed > 0 && auraRes.nearBuff > 0, JSON.stringify(auraRes));

// 4) 目标优先级真的改变选目标
const prioRes = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  const t = b.towerBySlot.get(14);
  // 造两个都在射程内的目标：一个离基地近、一个血厚
  const a = b.debugSpawn('grunt', 90);
  const c = b.debugSpawn('turtle', 88);
  a.dist = 90;
  c.dist = 88;
  c.hp = 9999;
  a.pos.copy(c.pos).add({ x: 3, y: 0, z: 0 });
  t.pos.copy(c.pos).add({ x: 0, y: 0, z: 4 });
  // 其它敌人推到航线起点，避免干扰这次比较
  for (const e of b.enemies) if (e !== a && e !== c) e.dist = 0;
  t.priority = 'first';
  const first = b.pickTargetForTest(t);
  t.priority = 'strong';
  const strong = b.pickTargetForTest(t);
  t.priority = 'first';
  return {
    skip: false,
    firstIsA: first === a,
    strongIsC: strong === c,
    firstType: first ? first.type : null,
    firstDist: first ? Math.round(first.dist) : null,
    aDist: a.dist,
    range: t.stats.range,
    dA: Math.round(t.pos.distanceTo(a.pos)),
    dC: Math.round(t.pos.distanceTo(c.pos)),
    aAlive: a.alive, aHp: Math.round(a.hp), aPathLen: Math.round(a.path.length), cPathLen: Math.round(c.path.length), tTargets: t.def.targets,
  };
});
check(
  '切换目标优先级 → 锁定不同目标',
  !prioRes.skip && prioRes.firstIsA && prioRes.strongIsC,
  JSON.stringify(prioRes)
);

// 5) 潮汐换路：高/低潮的地面路线不同
const tideRes = await page.evaluate(() => {
  const b = window.__tidefront.battle;
  b.tide = 'high';
  const highRoute = b.currentGroundRoute ? b.currentGroundRoute() : null;
  b.tide = 'low';
  const lowRoute = b.currentGroundRoute ? b.currentGroundRoute() : null;
  return { highRoute, lowRoute };
});
check('潮汐切换改变地面进攻路线', tideRes.highRoute !== tideRes.lowRoute && !!tideRes.highRoute, JSON.stringify(tideRes));

console.log('\n---- 机制验收 ----');
console.log(results.join('\n'));
console.log('PAGE ERRORS:', errors.length ? errors.slice(0, 4).join(' | ') : 'none');
await browser.close();
