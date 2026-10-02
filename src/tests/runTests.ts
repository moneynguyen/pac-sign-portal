import { runPlacementTests } from './placement.test.ts';

console.log('--- RUNNING PAC SIGN PORTAL UNIT TESTS ---');
const results = runPlacementTests();
let passedCount = 0;

results.forEach((r) => {
  if (r.passed) {
    passedCount++;
    console.log(`✓ PASS: ${r.name}`);
  } else {
    console.error(`✗ FAIL: ${r.name} - ${r.error}`);
  }
});

console.log(`\nTEST SUMMARY: ${passedCount}/${results.length} passed.`);
if (passedCount !== results.length) {
  throw new Error(`Test suite failed: ${results.length - passedCount} test(s) failed.`);
}
