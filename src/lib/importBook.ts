import { importTxt } from './importTxt';
import { importEpub } from './importEpub';
import type { Book } from '../types';

function importLargeTxt(file: File): Promise<Book> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./importTxt.worker.ts', import.meta.url), { type: 'module' });
    const finish = (response: { book: Book } | { error: string }) => {
      worker.terminate();
      if ('book' in response) resolve(response.book);
      else reject(new Error(response.error));
    };
    worker.onmessage = (event: MessageEvent<{ book: Book } | { error: string }>) => finish(event.data);
    worker.onerror = worker.onmessageerror = () => finish({ error: 'TXT 导入线程发生错误，请重试。' });
    try { worker.postMessage(file); }
    catch { finish({ error: '无法将文件交给 TXT 导入线程。' }); }
  });
}

export async function importBook(file: File): Promise<Book> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.epub') || file.type === 'application/epub+zip') {
    return importEpub(file);
  }
  if (name.endsWith('.txt') || file.type === 'text/plain') {
    return file.size >= 2 * 1024 * 1024 ? importLargeTxt(file) : importTxt(file);
  }
  throw new Error('目前仅支持导入 .txt 与 .epub 电子书文件。');
}
