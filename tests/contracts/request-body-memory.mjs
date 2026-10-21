// Runs in a separate --expose-gc process so the contract test measures only this
// reader, with chunks generated on demand rather than prebuffered by the fixture.
import { pathToFileURL } from 'node:url';
const { readJsonBody } = await import(pathToFileURL(process.argv[2]).href);
const chunks = 300_000;
let release;
const paused = new Promise(resolve => { release = resolve; });
let controller;
let sent = 0;
const stream = new ReadableStream({
  start(value) { controller = value; },
  pull(value) { if (sent++ < chunks) value.enqueue(Uint8Array.of(32)); else release(); },
}, { highWaterMark: 0 });
const request = new Request('http://fixture.test', { method: 'POST', body: stream, duplex: 'half' });
global.gc();
const before = process.memoryUsage().heapUsed;
const work = readJsonBody(request, { maxBytes: chunks + 1, timeoutMs: 15000 });
await paused;
await new Promise(resolve => setImmediate(resolve));
global.gc();
const retained = process.memoryUsage().heapUsed - before;
controller.enqueue(Uint8Array.of(48));
controller.close();
const value = await work;
console.log(JSON.stringify({ chunks, retained, value }));
