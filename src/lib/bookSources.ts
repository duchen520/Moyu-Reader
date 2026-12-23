import { invoke } from '@tauri-apps/api/core';

export interface Source {
  bookSourceName: string;
  bookSourceUrl: string;
  searchUrl: string;
  ruleSearch: { bookList: string; name: string; author?: string; bookUrl: string };
  ruleBookInfo?: { tocUrl?: string };
  ruleToc: { nextTocUrl?: string; chapterList: string; chapterName: string; chapterUrl: string };
  ruleContent: { nextContentUrl?: string; content: string };
}
export interface Entry { title: string; url: string; author?: string }
export const fetchSource = (url: string) => invoke<string>('source_fetch', { url });

function address(path: string, base?: string) {
  if (!path || typeof path !== 'string') throw Error('缺少链接');
  const url = new URL(path, base);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      (base && url.origin !== new URL(base).origin)) throw Error('请使用同站 HTTPS 链接');
  url.hash = '';
  return url.href;
}

// Only CSS and plain text/link extraction. Never evaluate source expressions.
function split(rule: string, field: 'list' | 'text' | 'href') {
  if (typeof rule !== 'string' || !rule.trim() || rule.length > 300 ||
      /##|\|\||&&|<js>|@js:|:has\(|[{}]/i.test(rule)) throw Error('不支持此规则');
  let css = rule.trim().replace(/^@css:/i, '');
  if (field !== 'list') {
    if (css === field) css = '';
    else if (css.endsWith('@' + field)) css = css.slice(0, -field.length - 1);
  }
  if (!css && field === 'list') throw Error('缺少列表选择器');
  if (css.includes('@')) throw Error('不支持此提取方式');
  return css;
}

function parseSource(value: Source): Source {
  const { bookSourceName, bookSourceUrl, searchUrl, ruleSearch: s, ruleToc: t, ruleContent: c } = value;
  if (typeof bookSourceName !== 'string' || !bookSourceName.trim() || bookSourceName.length > 100 ||
      typeof searchUrl !== 'string' || searchUrl.length > 2048 || !searchUrl.includes('{{key}}') ||
      /[{}]/.test(searchUrl.replaceAll('{{key}}','').replaceAll('{{page}}','')) ||
      t.nextTocUrl || c.nextContentUrl) throw Error('需要单页目录、正文和 {{key}} 搜索');
  const base = address(bookSourceUrl);
  address(searchUrl, base);
  const check = (rule: string, type: 'list' | 'text' | 'href') => {
    const css = split(rule, type);
    if (css) document.createDocumentFragment().querySelector(css);
    return rule;
  };
  const toc = value.ruleBookInfo?.tocUrl;
  return { bookSourceName: bookSourceName.trim(), bookSourceUrl: base, searchUrl,
    ruleSearch: { bookList: check(s.bookList,'list'), name: check(s.name,'text'),
      author: s.author ? check(s.author,'text') : undefined, bookUrl: check(s.bookUrl,'href') },
    ruleBookInfo: toc ? { tocUrl: check(toc,'href') } : undefined,
    ruleToc: { chapterList: check(t.chapterList,'list'), chapterName: check(t.chapterName,'text'),
      chapterUrl: check(t.chapterUrl,'href') },
    ruleContent: { content: check(c.content,'text') } };
}

export function mergeSources(previous: Source[], raw: string) {
  if (raw.length > 4194304) throw Error('书源文件超过 4 MB');
  let data;
  try { data = JSON.parse(raw.replace(/^\uFEFF/,'')); } catch { throw Error('无法解析 JSON，请检查文件格式'); }
  const items = Array.isArray(data) ? data : [data];
  const sources = new Map(previous.map(s => [s.bookSourceUrl,s]));
  let added = 0, updated = 0, skipped = 0;
  if (items.length > 3000) throw Error('一次最多检查 3000 条规则');
  for (const item of items) {
    try {
      const source = parseSource(item);
      if (sources.has(source.bookSourceUrl)) updated++;
      else if (sources.size >= 300) { skipped++; continue; }
      else added++;
      sources.set(source.bookSourceUrl,source);
    } catch { skipped++; }
  }
  if (!added && !updated) throw Error('没有兼容的书源。仅支持 HTTPS、GET 搜索和静态 CSS 规则。');
  return { sources: [...sources.values()], added, updated, skipped };
}

async function page(url: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const html = await fetchSource(url);
  signal.throwIfAborted();
  // Template contents are inert. Never mount these nodes in the application.
  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;
  root.querySelectorAll('script,style,noscript,iframe,object,svg,template').forEach(el => el.remove());
  root.querySelectorAll('br').forEach(el => el.replaceWith('\n'));
  root.querySelectorAll('p,div,li').forEach(el => el.append('\n'));
  return root;
}

function extract(root: ParentNode, rule: string, type: 'text' | 'href' = 'text') {
  const css = split(rule,type);
  const nodes = css ? Array.from(root.querySelectorAll(css)) : [root as Element];
  if (type === 'href') return nodes[0]?.getAttribute('href')?.trim() || '';
  return nodes.map(n => n.textContent?.trim()).filter(Boolean).join('\n').replace(/\n\s*\n/g,'\n').trim();
}

function entries(root: ParentNode, base: string, list: string, name: string, link: string, author?: string) {
  const found = new Map<string, Entry>();
  for (const row of Array.from(root.querySelectorAll(split(list,'list'))).slice(0,10000)) {
    const title = extract(row,name);
    const href = extract(row,link,'href');
    if (!title || !href || href.startsWith('#')) continue;
    try {
      const url = address(href,base);
      found.set(url,{ title, url, author: author ? extract(row,author) : undefined });
    } catch { /* Ignore non-book and cross-site links. */ }
  }
  return [...found.values()];
}

export async function search(source: Source, key: string, signal: AbortSignal) {
  const url = address(source.searchUrl.replaceAll('{{key}}', encodeURIComponent(key)).replaceAll('{{page}}','1'), source.bookSourceUrl);
  const r = source.ruleSearch;
  return entries(await page(url,signal), url, r.bookList,r.name,r.bookUrl,r.author).slice(0,50);
}

export async function catalog(source: Source, book: Entry, signal: AbortSignal) {
  const rule = source.ruleBookInfo?.tocUrl;
  const url = rule ? address(extract(await page(book.url,signal),rule,'href'), book.url) : book.url;
  const t = source.ruleToc;
  return entries(await page(url,signal),url,t.chapterList,t.chapterName,t.chapterUrl);
}

export async function chapter(source: Source, entry: Entry, signal: AbortSignal) {
  const content = extract(await page(entry.url,signal),source.ruleContent.content);
  if (!content) throw Error('未找到正文，请检查书源规则');
  return { id: crypto.randomUUID(), title: entry.title, content };
}
