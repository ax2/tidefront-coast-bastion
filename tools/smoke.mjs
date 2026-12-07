import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
const logs = [];
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
await page.goto('http://127.0.0.1:5183/', { waitUntil: 'load' });
await page.waitForTimeout(3500);
await page.screenshot({ path: '/tmp/shot-menu.png' });
const info = await page.evaluate(() => ({
  menuVisible: !document.getElementById('menu').classList.contains('hidden'),
  bootVisible: !document.getElementById('boot').classList.contains('hidden'),
  fatal: !document.getElementById('fatal').classList.contains('hidden'),
  canvas: !!document.querySelector('canvas'),
}));
console.log(JSON.stringify(info));
console.log(logs.slice(0, 40).join('\n'));
await browser.close();
