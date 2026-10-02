import assert from 'node:assert/strict';
import { renderPdfPage } from '../src/services/renderPdfPage.ts';

const active = new Set();
const painted: number[] = [];
const tasks: { resolve: () => void; reject: (error: Error) => void }[] = [];
function makeCanvas() {
  return { width: 0, height: 0, getContext: () => ({ drawImage: () => painted.push(1) }), ownerDocument: { createElement: () => makeCanvas() } };
}
const canvas = makeCanvas();
const pdfDoc = {
  getPage: async () => ({
    getViewport: () => ({ width: 300, height: 400 }),
    render: ({ canvas: target }: { canvas: unknown }) => {
      if (active.has(target)) throw new Error('same canvas used concurrently');
      active.add(target);
      let resolve!: () => void;
      let reject!: (error: Error) => void;
      const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; }).finally(() => active.delete(target));
      tasks.push({ resolve, reject });
      return { promise, cancel: () => reject(new Error('cancelled')) };
    },
  }),
};
const controller = new AbortController();
const first = renderPdfPage({ pdfDoc, canvas, scale: 1, pageNumber: 1, signal: controller.signal } as never);
const second = renderPdfPage({ pdfDoc, canvas, scale: 2, pageNumber: 1 } as never);
const settled = Promise.allSettled([first, second]);
await new Promise(resolve => setImmediate(resolve));
controller.abort();
for (const task of tasks) task.resolve();
const results = await settled;
assert.equal(results[1].status, 'fulfilled', 'A second render must not collide with the first canvas');
assert.equal(results[0].status, 'rejected', 'Aborted render must not publish stale pixels');
assert.equal(painted.length, 1, 'Only the non-aborted render may paint the visible canvas');
console.log('PASS: overlapping canvas renders are isolated and cancelled renders cannot repaint');
