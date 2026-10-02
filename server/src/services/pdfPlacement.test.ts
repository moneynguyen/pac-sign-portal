import assert from 'node:assert/strict';
import test from 'node:test';
import { PDFDocument, degrees } from 'pdf-lib';
import { placementToPdfRect } from './pdfPlacement.js';

async function pageWithBox(rotation: number) {
  const document = await PDFDocument.create();
  const page = document.addPage([600, 800]);
  page.setCropBox(20, 30, 500, 700);
  if (rotation) page.setRotation(degrees(rotation));
  return Buffer.from(await document.save());
}

test('maps top-left 4:3 placement through crop box and all page rotations', async () => {
  const rect0 = await placementToPdfRect(await pageWithBox(0), { pageIndex: 0, x: 10, y: 20, width: 120, height: 90 });
  assert.deepEqual(rect0, [30, 620, 150, 710]);

  const rect90 = await placementToPdfRect(await pageWithBox(90), { pageIndex: 0, x: 10, y: 20, width: 120, height: 90 });
  assert.deepEqual(rect90, [40, 40, 130, 160]);

  const rect180 = await placementToPdfRect(await pageWithBox(180), { pageIndex: 0, x: 10, y: 20, width: 120, height: 90 });
  assert.deepEqual(rect180, [390, 50, 510, 140]);

  const rect270 = await placementToPdfRect(await pageWithBox(270), { pageIndex: 0, x: 10, y: 20, width: 120, height: 90 });
  assert.deepEqual(rect270, [410, 600, 500, 720]);
});

test('rejects placements outside page, invalid ratio, and invalid index', async () => {
  const pdf = await pageWithBox(0);
  await assert.rejects(() => placementToPdfRect(pdf, { pageIndex: 0, x: 450, y: 20, width: 120, height: 90 }));
  await assert.rejects(() => placementToPdfRect(pdf, { pageIndex: 0, x: 0, y: 0, width: 120, height: 80 }));
  await assert.rejects(() => placementToPdfRect(pdf, { pageIndex: 1, x: 0, y: 0, width: 120, height: 90 }));
});
