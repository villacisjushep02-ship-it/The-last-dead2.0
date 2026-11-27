import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => console.log('[page]', m.text()));
page.on('pageerror', (e) => console.log('[error]', e.message));

const views = ['yaw=0&pz=8', 'yaw=0.9&pz=4&px=3&pitch=0.2', 'yaw=0&pz=-3&px=0&pitch=0.05', 'yaw=2.4&pz=6&px=-4&pitch=0.15&light=0'];
for (let i = 0; i < views.length; i++) {
  await page.goto(`http://localhost:4173/?shot=1&${views[i]}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `screenshots/view-${i + 1}.png` });
}
await browser.close();
