import { useEffect, useRef, useState } from 'react';
import { catalog, chapter, fetchSource, mergeSources, search, type Entry, type Source } from '../lib/bookSources';
import type { Book } from '../types';

const enabledKey = 'moyu.sources.enabled';
const listKey = 'moyu.sources.list';
const message = (e: unknown) => e instanceof Error ? e.message : String(e);

export function BookSources({ save }: { save: (book: Book) => Promise<void> }) {
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(enabledKey) === 'true'; } catch { return false; }
  });
  const [notice, setNotice] = useState('');
  const [sources, setSources] = useState<Source[]>(() => {
    try {
      const raw = localStorage.getItem(listKey);
      return raw && raw !== '[]' ? mergeSources([],raw).sources : [];
    } catch { return []; }
  });
  const [index, setIndex] = useState(0);
  const source = sources[index];
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Entry[]>([]);
  const [book, setBook] = useState<Entry>();
  const [toc, setToc] = useState<Entry[]>([]);
  const [first, setFirst] = useState(1);
  const [last, setLast] = useState(1);
  const [busy, setBusy] = useState(false);
  const task = useRef<AbortController | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => task.current?.abort(), []);

  function clear() {
    setResults([]); setBook(undefined); setToc([]); setNotice('');
  }
  function cancel() {
    task.current?.abort(); task.current = null; setBusy(false); setNotice('已取消');
  }
  function toggle() {
    try {
      localStorage.setItem(enabledKey, String(!enabled));
      cancel(); clear(); setInput(''); setQuery(''); setEnabled(!enabled);
    } catch { setNotice('设置保存失败，请检查本地存储'); }
  }
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (!enabled || task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true); setNotice('处理中…');
    try { await action(controller.signal); }
    catch (e) { if (!controller.signal.aborted) setNotice(message(e)); }
    finally { if (task.current === controller) { task.current = null; setBusy(false); } }
  }
  function store(next: Source[]) {
    localStorage.setItem(listKey, JSON.stringify(next));
    setSources(next); setIndex(0); clear();
  }
  async function load(raw: string | File, signal: AbortSignal) {
    if (typeof raw !== 'string' && raw.size > 4194304) throw Error('文件超过 4 MB');
    const text = typeof raw === 'string' ? (/^https:\/\//i.test(raw) ? await fetchSource(raw) : raw) : await raw.text();
    signal.throwIfAborted();
    const next = mergeSources(sources,text);
    store(next.sources); setInput('');
    setIndex(next.added ? sources.length : 0);
    setNotice('新增 ' + next.added + ' 个，更新 ' + next.updated + ' 个，跳过 ' + next.skipped + ' 个');
  }
  async function find(signal: AbortSignal) {
    clear(); setNotice('正在搜索…');
    const found = await search(source,query.trim(),signal);
    setResults(found); setNotice(found.length ? '选择一本书查看目录' : '没有匹配结果，请检查关键词或规则');
  }
  async function select(entry: Entry, signal: AbortSignal) {
    const chapters = await catalog(source, entry, signal);
    if (!chapters.length) throw Error('没有解析到章节，请检查目录规则');
    setBook(entry); setToc(chapters); setFirst(1); setLast(Math.min(10,chapters.length)); setNotice('');
  }
  async function download(signal: AbortSignal) {
    if (!book || !Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > toc.length)
      throw Error('请选择有效的章节范围');
    const chapters = [];
    let length = 0;
    for (let i = first; i <= last; i++) {
      setNotice('正在导入第 ' + i + ' 章，共选中 ' + (last-first+1) + ' 章');
      const item = await chapter(source,toc[i-1],signal);
      length += item.content.length;
      if (length > 10000000) throw Error('正文过长，请缩小章节范围');
      chapters.push(item);
      if (i < last) await new Promise(resolve => setTimeout(resolve,500));
    }
    signal.throwIfAborted();
    const suffix = first === 1 && last === toc.length ? '' : '（' + first + '–' + last + '）';
    await save({ id: 'local-' + crypto.randomUUID(), title: book.title + suffix, author: book.author || '未知作者',
      source: 'local', description: '来自 ' + source.bookSourceName, coverStyle: 2, chapters, addedAt: Date.now() });
  }
  return <section className="settings-card startup-settings" aria-label="第三方书源">
    <div className="control-block">
      <label htmlFor="source-toggle">导入第三方书源</label>
      <button id="source-toggle" role="switch" aria-checked={enabled} className="preference-switch" onClick={toggle}>
        <span className="switch-track" aria-hidden="true"><span /></span>{enabled ? '已开启' : '已关闭'}
      </button>
      <p>默认关闭。关闭后保留书源和已存书籍，停止后续请求。</p>
      {enabled && <div className="source-panel">
        <p>支持部分「阅读」JSON 书源（HTTPS、静态 CSS）。仅导入可信来源，搜索词会发送给所选网站。请仅保存获授权的内容。</p>
        <fieldset disabled={busy}>
          <input hidden ref={file} type="file" accept=".json,application/json" onChange={e => {
            const data = e.target.files?.[0]; e.target.value = ''; if (data) void run(s => load(data,s));
          }} />
          <div className="source-row">
            <button onClick={() => file.current?.click()}>选择 JSON 文件</button>
            <input aria-label="书源内容" placeholder="粘贴 JSON 或 HTTPS 链接" value={input} onChange={e => setInput(e.target.value)} />
            <button disabled={!input.trim()} onClick={() => run(s => load(input.trim(),s))}>导入</button>
          </div>
          {source && <>
            <div className="source-row">
              <select aria-label="当前书源" value={index} onChange={e => { setIndex(Number(e.target.value)); clear(); }}>
                {sources.map((s,i) => <option key={s.bookSourceUrl} value={i}>{s.bookSourceName} · {new URL(s.bookSourceUrl).host}</option>)}
              </select>
              <button onClick={() => { if (confirm('移除此书源？已存书籍会保留。')) {
                try { store(sources.filter(s => s !== source)); } catch (e) { setNotice(message(e)); }
              } }}>移除</button>
            </div>
            <form className="source-row" onSubmit={e => { e.preventDefault(); if (query.trim()) void run(find); }}>
              <input aria-label="书源关键词" placeholder="输入书名或作者" maxLength={100} value={query} onChange={e => setQuery(e.target.value)} />
              <button disabled={!query.trim()}>搜索书源</button>
            </form>
            {book ? <>
              <div className="source-row"><button onClick={() => { setBook(undefined); setNotice(''); }}>返回</button>
                <strong>{book.title} · {toc.length} 章</strong></div>
              <div className="source-row">
                <select aria-label="起始章节" value={first} onChange={e => setFirst(Number(e.target.value))}>
                  {toc.map((c,i) => <option key={c.url} value={i+1}>{i+1}. {c.title}</option>)}
                </select>至
                <select aria-label="结束章节" value={last} onChange={e => setLast(Number(e.target.value))}>
                  {toc.map((c,i) => <option key={c.url} value={i+1}>{i+1}. {c.title}</option>)}
                </select>
                <button onClick={() => run(download)}>保存到书架</button>
              </div>
            </> : <div className="source-results">{results.map(r => <button key={r.url} onClick={() => run(s => select(r,s))}>
              {r.title} {r.author}</button>)}</div>}
          </>}
        </fieldset>
        {busy && <button onClick={cancel}>取消</button>}
      </div>}
      {notice && <p role="status">{notice}</p>}
    </div>
  </section>;
}
