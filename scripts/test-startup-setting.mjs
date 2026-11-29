import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const url = 'http://127.0.0.1:1566';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '1566', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(url)).ok) break; } catch {}
    await delay(100);
  }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(() => {
    let enabled = false;
    window.isTauri = true;
    window.__startupCalls = [];
    window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
      if (command === 'backup_list') return { path: '', backups: [] };
      if (command === 'startup_setting') {
        window.__startupCalls.push(args.enabled);
        if (args.enabled !== null) enabled = args.enabled;
        return enabled ? 'enabled' : 'disabled';
      }
      return null;
    } };
  });
  await page.goto(url);
  await page.locator('.side-nav button').filter({ hasText: '阅读设置' }).click();
  const button = page.locator('#windows-startup');
  await button.filter({ hasText: '已关闭' }).waitFor();
  await button.click();
  await button.filter({ hasText: '已开启' }).waitFor();
  assert.equal(await button.getAttribute('aria-checked'), 'true');
  await button.click();
  await button.filter({ hasText: '已关闭' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.__startupCalls), [null, true, false]);
  console.log('PASS Startup Settings reads state once and round-trips enable/disable via mocked Windows commands.');
} finally {
  await browser?.close();
  server.kill();
}
