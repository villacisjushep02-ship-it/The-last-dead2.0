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
  'yaw=0&pz=8&rot=0&pitch=0.12&dist=1.7&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.6&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.6&anim=walk&at=1.50&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.6&anim=walk&at=1.62&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.8&anim=run&at=1.50&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.8&anim=run&at=1.58&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.6&crouch=1&anim=walk&at=1.5&weapon=pistol&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.6&anim=jump&at=0.55&weapon=pistol&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.6&anim=jump&at=0.98&weapon=pistol&phase=0.05',
  'yaw=0&pz=8&rot=4.71&weapon=rifle&aim=1&dist=2.4&phase=0.1',
  'yaw=0&pz=8&rot=4.71&weapon=rifle&anim=reload&at=1.3&dist=2.4&phase=0.1',
  'yaw=0&pz=8&rot=4.71&weapon=bat&anim=swing&at=0.36&dist=2.6&phase=0.1',
  'yaw=0&pz=8&rot=2.4&pitch=0.1&dist=2.2&weapon=pistol&phase=0.05',
  'yaw=0&pz=8&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.4&crouch=1&weapon=pistol&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=pistol&aim=1&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=pistol&anim=fire&at=0.04&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.8&anim=run&at=1.54&weapon=pistol&phase=0.05',
  'yaw=0&pz=8&rot=0&pitch=0.3&dist=0.95&weapon=fists&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=pistol&anim=reload&at=0.5&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=pistol&anim=reload&at=1.0&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=pistol&anim=reload&at=1.5&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=pistol&aim=1&anim=walk&mva=0.9&at=1.3&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&crouch=1&anim=walk&at=1.4&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=bat&anim=swing&at=0.3&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=bat&anim=swing&at=0.45&phase=0.05',
  'yaw=0&pz=8&rot=4.71&pitch=-0.14&dist=3.2&weapon=rifle&aim=1&phase=0.05'
];
for (let i = 0; i < views.length; i++) {
  console.log('VIEW', i + 1, views[i]);
  await page.goto(`http://localhost:4173/?shot=1&${views[i]}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `screenshots/view-${i + 1}.png` });
}
await browser.close();
