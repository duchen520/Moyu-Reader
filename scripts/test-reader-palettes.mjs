import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const url = 'http://127.0.0.1:1496';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '1496', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) break; } catch {}
    await delay(150);
  }
  browser = await chromium.launch({ headless: true, executablePath: process.env.TEST_CHROME || undefined });
  const page = await browser.newPage({ viewport: { width: 900, height: 750 } });
  await page.route('https://**/*', route => route.abort());
  await page.goto(url);
  const labels = ['暖米纸', '苔绿', '雾蓝', '浅玫瑰', '炭灰', '星夜蓝', '墨水黑'];
  const localNav = page.locator('.side-nav button').filter({ hasText: '本地书架' });
  const settingsNav = page.locator('.side-nav button').filter({ hasText: '阅读设置' });
  const openBook = () => page.getByRole('button', {name: '阅读 配色测试', exact: true}).click();
  const group = () => page.getByRole('group', {name: '阅读配色'});
  await page.locator('input[type=file]').setInputFiles({ name: '配色测试.txt', mimeType: 'text/plain', buffer: Buffer.from('第一章 测试正文\n这是一行阅读对比度测试。'.repeat(6)) });
  const distinct = new Set();
  for (const name of labels) {
    await settingsNav.click();
    await group().getByRole('button', {name, exact: true}).click();
    assert.equal(await group().getByRole('button', {name, exact: true}).getAttribute('aria-pressed'), 'true');
    assert.ok(await group().evaluate(g => g.scrollWidth <= g.clientWidth + 1));
    await localNav.click();
    await openBook();
    await page.locator('.story-content p').first().waitFor();
    const style = await page.locator('.reader-custom-paper').evaluate(canvas => {
      const computed = getComputedStyle(canvas);
      const luminance = text => text.match(/\d+/g).slice(0, 3).map(Number)
        .map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)
        .reduce((sum, x, i) => sum + x * [.2126, .7152, .0722][i], 0);
      const bg = luminance(computed.backgroundColor);
      const contrast = color => { const fg = luminance(color); return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05); };
      const targets = ['.story-content p', '.page-decoration', '.chapter-subtitle'].map(sel => canvas.querySelector(sel)).filter(Boolean);
      return {bg: computed.backgroundColor, minimum: Math.min(...targets.map(el => contrast(getComputedStyle(el).color)))};
    });
    distinct.add(style.bg);
    assert.ok(style.minimum >= 4.5, name + ' contrast must reach 4.5:1: ' + style.minimum);
    assert.equal(await page.locator('.app-shell.theme-paper').count(), 1, 'reader palette must not change shell');
    await page.getByRole('button', {name: '返回书架', exact: true}).click();
    console.log('PASS ' + name + ' (' + style.minimum.toFixed(2) + ':1 minimum)');
  }
  assert.equal(distinct.size, labels.length);
  await page.reload();
  await settingsNav.click();
  assert.equal(await group().getByRole('button', {name: '墨水黑', exact: true}).getAttribute('aria-pressed'), 'true');
  await group().getByRole('button', {name: '跟随应用主题', exact: true}).click();
  assert.equal(await group().getByRole('button', {name: '跟随应用主题', exact: true}).getAttribute('aria-pressed'), 'true');
  await localNav.click();
  await openBook();
  await page.locator('.story-content p').first().waitFor();
  assert.equal(await page.locator('.reader-custom-paper').count(), 0);
  const backup = await page.evaluate(async () => {
    const {validateBackup} = await import('/src/lib/backups.ts');
    const {preferencesFrom} = await import('/src/lib/profile.ts');
    const data = p => ({schema:1, version:'0.5.27', books:[], progress:{}, preferences:{theme:'night', ...p}});
    return [validateBackup(data({})).preferences.readerPalette, validateBackup(data({readerPalette:'mist'})).preferences.readerPalette, preferencesFrom({readerPalette:'unknown'}).readerPalette];
  });
  assert.deepEqual(backup, [undefined, 'mist', undefined]);
  console.log('PASS reload, fallback, old backups and palette backup round trip');
} finally { await browser?.close(); server.kill(); }
