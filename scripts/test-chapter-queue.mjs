import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/chapterQueue.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { ChapterQueue } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

const queue = new ChapterQueue();
const started = [];
const gate = Promise.withResolvers();
const inFlight = queue.request('old-active', () => 'nearby', () => {
  started.push('old-active');
  return gate.promise;
});
let oldPriority = 'nearby';
const discarded = queue.request('old-queued', () => oldPriority, async () => started.push('old-queued'));
assert.deepEqual(started, ['old-active'], 'prefetch may not consume the last available slot');
oldPriority = 'stale';
const newRead = queue.request('new-current', () => 'current', async () => started.push('new-current'));
await newRead;
await discarded;
assert.deepEqual(started, ['old-active', 'new-current'], 'foreground starts while older prefetch is active');
console.log('PASS foreground priority and stale queued prefetch removal');

let currentPriority = 'nearby';
const next = queue.request('next', () => currentPriority, async () => started.push('next'));
currentPriority = 'current';
assert.equal(queue.request('next', () => 'current', async () => started.push('duplicate')), next);
await next;
assert.deepEqual(started, ['old-active', 'new-current', 'next']);
gate.resolve();
await inFlight;
await assert.rejects(queue.request('retry', () => 'current', async () => { throw new Error('expected'); }), /expected/);
await queue.request('retry', () => 'current', async () => started.push('retry'));
assert.equal(started.at(-1), 'retry');
console.log('PASS promotion, shared requests and retry after failure');
