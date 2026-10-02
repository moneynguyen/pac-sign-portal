import assert from 'node:assert/strict';
import { removeWhiteSignatureBackground } from '../src/services/signatureTransparency.ts';

const pixels = new Uint8ClampedArray([
  255, 255, 255, 255,
  248, 247, 248, 255,
  242, 242, 242, 255,
  20, 80, 150, 255,
  0, 0, 0, 255,
  15, 90, 70, 120,
  255, 255, 255, 0,
]);
removeWhiteSignatureBackground(pixels);
assert.deepEqual([...pixels], [
  255, 255, 255, 0,
  248, 247, 248, 0,
  242, 242, 242, 153,
  20, 80, 150, 255,
  0, 0, 0, 255,
  15, 90, 70, 120,
  255, 255, 255, 0,
]);
console.log('PASS: white signature backgrounds become transparent; colored/black ink and original alpha are retained');
