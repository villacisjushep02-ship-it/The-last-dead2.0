import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch({
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => console.log('[page]', m.text()));
page.on('pageerror', (e) => console.log('[error]', e.message));

const views = [0.35, -0.5, 1.2];
for (let i = 0; i < views.length; i++) {
  await page.goto(`http://localhost:4173/?shot=1&yaw=${views[i]}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `screenshots/view-${i + 1}.png` });
}
await browser.close();
