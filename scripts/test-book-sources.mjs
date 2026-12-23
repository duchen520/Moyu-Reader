import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const fixture = {
  bookSourceName: '书源测试', bookSourceUrl: 'https://books.example.org',
  searchUrl: '/search?q={{key}}&page={{page}}',
  ruleSearch: { bookList: '@css:.book', name: 'a@text', bookUrl: 'a@href', author: 'i@text' },
  ruleBookInfo: { tocUrl: '.contents@href' },
  ruleToc: { chapterList: 'li a', chapterName: 'text', chapterUrl: 'href' },
  ruleContent: { content: '#body@text' },
};
const server = await createServer({server:{port:1497,host:'127.0.0.1',strictPort:true}});
let browser;
try {
  await server.listen();
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://**/*', route => route.abort());
  await page.addInitScript(data => {
    window.calls = [];
    window.__TAURI_INTERNALS__ = { invoke: async (cmd,args) => {
      if (cmd !== 'source_fetch') throw Error(cmd);
      window.calls.push(args.url);
      const url = new URL(args.url);
      if (url.pathname === '/rules') return JSON.stringify(data);
      if (url.searchParams.get('q') === '星 海' && url.searchParams.get('page') === '1')
        return '<div class="book"><a href="/book">星海行记</a><i>小墨</i></div>';
      if (url.pathname === '/book') return '<a class="contents" href="/toc">目录</a>';
      if (url.pathname === '/toc') return '<li><a href="/1">启程</a></li><li><a href="/2">返航</a></li><li><a href="https://other.example/">跨站</a></li>';
      if (url.pathname === '/1' || url.pathname === '/2')
        return '<div id="body"><script>throw Error("untrusted")</script><p>帆船驶出港口</p><p>风平浪静</p></div>';
      throw Error(args.url);
    }};
  },fixture);
  const nav = label => page.locator('.side-nav button').filter({hasText:label}).click();
  const toggle = page.locator('#source-toggle');
  const input = page.getByLabel('书源内容');
  const click = name => page.getByRole('button',{ name, exact:true }).click();
  const see = text => page.getByText(text).first().waitFor();
  await page.goto('http://127.0.0.1:1497');
  await nav('阅读设置');
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  assert.equal(await input.count(),0);
  await toggle.click();
  await input.fill('bad');
  await click('导入'); await see('无法解析 JSON');
  await page.locator('.source-panel input[type=file]').setInputFiles({name:'books.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify([fixture,null,{...fixture,searchUrl:'@js:alert(1)'},{...fixture,bookSourceUrl:'http://localhost'}]))});
  await see('新增 1 个，更新 0 个，跳过 3 个');
  assert.deepEqual(await page.evaluate(() => window.calls),[]);
  await input.fill('https://books.example.org/rules'); await click('导入'); await see('更新 1 个');
  await page.reload(); await nav('阅读设置');
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  await page.getByLabel('书源关键词').fill('星 海'); await click('搜索书源');
  await click('星海行记 小墨'); await see('星海行记 · 2 章');
  await click('保存到书架');
  await page.locator('.book-title-btn').filter({hasText:'星海行记'}).waitFor();
  assert.equal(await page.evaluate(() => window.calls.length),5);
  await nav('阅读设置'); await toggle.click();
  await page.reload(); await nav('阅读设置');
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  await toggle.click();
  page.once('dialog',d=>d.accept()); await click('移除');
  assert.equal(await page.getByLabel('当前书源').count(),0);
  await toggle.click(); await nav('本地书架');
  await page.locator('.book-title-btn').filter({hasText:'星海行记'}).click();
  await see('帆船驶出港口');
  assert.deepEqual(await page.evaluate(() => window.calls),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS default off, file/URL, invalid rules, deduplication, persistence, search, catalog, chapter download, removal and offline reading');
} finally { await browser?.close(); await server.close(); }
