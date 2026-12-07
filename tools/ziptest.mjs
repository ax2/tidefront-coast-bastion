import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
const url = 'file:///C:/Users/ax2/AppData/Local/Temp/winpkg/index.html';
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(3000);
const st = await page.evaluate(() => {
  const g = window.__tidefront;
  return g ? { screen: g.debugState().screen, prompt: g.prompt.length, hasThree: !!g.world } : null;
});
console.log('ZIP RUN', JSON.stringify(st), 'errors:', errs.slice(0,3).join('|') || 'none');
await page.click('#btn-campaign');
await page.waitForTimeout(1500);
const battle = await page.evaluate(() => window.__tidefront.debugState());
console.log('battle ok:', battle.screen, battle.phase, battle.supply);
await browser.close();
