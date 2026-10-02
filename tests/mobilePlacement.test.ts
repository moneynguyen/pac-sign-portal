import assert from 'node:assert/strict';
import * as placement from '../src/features/sign/placement.ts';
import type { SignaturePlacement } from '../src/types/portal.ts';

const controls = placement as typeof placement & {
  placeSignatureAtPoint: (p: SignaturePlacement, point: { x: number; y: number }, dims: placement.PageDimensions) => SignaturePlacement;
  moveSignature: (p: SignaturePlacement, dx: number, dy: number, dims: placement.PageDimensions) => SignaturePlacement;
  fitPageScale: (availableWidth: number, pageWidth: number) => number;
  placementPageReady: (p: SignaturePlacement, dimsPageIndex: number, viewedPageIndex: number) => boolean;
};
assert.equal(typeof controls.placeSignatureAtPoint, 'function', 'Touch placement must center and clamp the signature on the chosen point');
const original: SignaturePlacement = { pageIndex: 0, x: 100, y: 100, width: 144, height: 108, pageRotation: 0 };
const dims = { width: 600, height: 800 };
assert.deepEqual(controls.placeSignatureAtPoint(original, { x: 300, y: 400 }, dims), { ...original, x: 228, y: 346 });
assert.deepEqual(controls.placeSignatureAtPoint(original, { x: 599, y: 799 }, dims), { ...original, x: 456, y: 692 });
assert.deepEqual(controls.moveSignature(original, -200, 1000, dims), { ...original, x: 0, y: 692 });
assert.equal(original.x, 100, 'Control operations must not mutate parent state');
assert.equal(controls.fitPageScale(303, 600), 0.505, 'Small phones must fit pages below the previous 50% zoom floor');
assert.equal(controls.fitPageScale(2000, 600), 1, 'Initial fit must not magnify above native size');
assert.equal(controls.fitPageScale(0, 600), 0.1, 'Hidden or very narrow containers must retain a usable positive scale');
assert.equal(typeof controls.placementPageReady, 'function', 'The viewer must reject unloaded or unrelated page bounds');
assert.equal(controls.placementPageReady(original, -1, 0), false, 'Remounting after confirmation must not clamp against default portrait dimensions');
assert.equal(controls.placementPageReady(original, 1, 0), false, 'Returning from a smaller page must wait for correct dimensions');
assert.equal(controls.placementPageReady(original, 1, 1), false, 'Inspector must not move the signature on a different page');
assert.equal(controls.placementPageReady(original, 0, 0), true);
console.log('PASS: touch placement, button movement, boundary clamping and small-phone fitting');
