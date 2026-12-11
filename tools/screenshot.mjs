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
  'yaw=0&pz=8&rot=0&pitch=0.1&phase=0.05',
  'yaw=0&pz=8&rot=4.71&weapon=rifle&aim=1&phase=0.1',
  'yaw=0&pz=8&rot=4.71&anim=run&phase=0.1&at=1.1',
  'yaw=0&pz=8&rot=4.71&weapon=bat&anim=swing&at=0.36&phase=0.1',
  'yaw=0&pz=8&rot=5.4&weapon=pistol&anim=fire&aim=1&at=0.5&phase=0.9',
  'yaw=0&pz=8&rot=4.71&weapon=rifle&anim=reload&at=1.3&phase=0.1',
  'yaw=2.4&pz=4&px=-7&phase=0.9',
  'yaw=0.5&pz=10&px=2&crouch=1&phase=0.05&weapon=pistol&aim=1&rot=3.64',
  'yaw=0&pz=8&rot=4.71&weapon=fists&anim=punch&at=0.25&phase=0.1',
  'yaw=0&pz=8&rot=4.71&anim=jump&at=0.62&weapon=pistol&phase=0.1',
  'yaw=0&pz=8&rot=4.71&anim=jump&at=1.0&weapon=pistol&phase=0.1',
  'yaw=0.5&pz=8&rot=0.3&pitch=0.15&weapon=rifle&phase=0.05&at=1.5',
  'yaw=0&pz=14&px=-10&pitch=0.25&phase=0.1'
];
for (let i = 0; i < views.length; i++) {
  console.log('VIEW', i + 1, views[i]);
  await page.goto(`http://localhost:4173/?shot=1&${views[i]}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `screenshots/view-${i + 1}.png` });
}
await browser.close();
