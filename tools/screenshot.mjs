import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 600 } });
page.on('console', (m) => { const t = m.text(); if (!t.includes('GPU stall')) console.log('[page]', t); });
page.on('pageerror', (e) => console.log('[error]', e.message));

const views = [
  'yaw=0&pz=8&phase=0.05',
  'yaw=0.9&pz=4&px=3&pitch=0.2&phase=0.05',
  'yaw=0&pz=-3&pitch=0.05&phase=0.3&anim=Walk',
  'yaw=2.4&pz=6&px=-4&pitch=0.15&phase=0.9',
  'yaw=0.5&pz=10&px=2&crouch=1&pitch=0.12&phase=0.05',
  'yaw=1.57&pz=8&crouch=1&pitch=0.05&phase=0.1',
  'yaw=1.57&pz=8&pitch=0.05&phase=0.1'
];
for (let i = 0; i < views.length; i++) {
  console.log('VIEW', i + 1, views[i]);
  await page.goto(`http://localhost:4173/?shot=1&${views[i]}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `screenshots/view-${i + 1}.png` });
}
await browser.close();
