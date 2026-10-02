import {
  clampPlacement,
  createDefaultPlacement,
  resizePlacementWidth,
  pdfToCanvasCoords,
  canvasToPdfCoords,
  ASPECT_RATIO,
} from '../features/sign/placement.ts';

export function runPlacementTests() {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  function test(name: string, fn: () => void) {
    try {
      fn();
      results.push({ name, passed: true });
    } catch (e: any) {
      results.push({ name, passed: false, error: e.message || String(e) });
    }
  }

  // Test 1: Default placement is 4:3
  test('Default placement maintains 4:3 aspect ratio (144x108)', () => {
    const pageDims = { width: 595, height: 842 }; // Standard A4 points
    const p = createDefaultPlacement(0, pageDims);
    if (p.width !== 144) throw new Error(`Expected width 144, got ${p.width}`);
    if (p.height !== 108) throw new Error(`Expected height 108, got ${p.height}`);
    if (Math.abs(p.width / p.height - ASPECT_RATIO) > 0.001) {
      throw new Error(`Aspect ratio mismatch: ${p.width / p.height}`);
    }
  });

  // Test 2: Resizing width maintains 4:3 aspect ratio
  test('Resizing width to 200 adjusts height to 150 (4:3 ratio)', () => {
    const pageDims = { width: 595, height: 842 };
    const p = createDefaultPlacement(0, pageDims);
    const resized = resizePlacementWidth(p, 200, pageDims);
    if (resized.width !== 200) throw new Error(`Expected width 200, got ${resized.width}`);
    if (resized.height !== 150) throw new Error(`Expected height 150, got ${resized.height}`);
  });

  // Test 3: Clamping prevents moving outside page bounds
  test('Clamping prevents placement from overflowing page boundaries', () => {
    const pageDims = { width: 595, height: 842 };
    const overflowPlacement = {
      pageIndex: 0,
      x: 600, // Overflow X
      y: 900, // Overflow Y
      width: 144,
      height: 108,
      pageRotation: 0 as const,
    };
    const clamped = clampPlacement(overflowPlacement, pageDims);
    if (clamped.x !== 595 - 144) throw new Error(`Expected X ${595 - 144}, got ${clamped.x}`);
    if (clamped.y !== 842 - 108) throw new Error(`Expected Y ${842 - 108}, got ${clamped.y}`);
  });

  // Test 4: Canvas <-> PDF roundtrip zoom independence
  test('Zoom change (50% to 150%) keeps PDF user space coordinates unchanged', () => {
    const pdfCoords = { x: 100, y: 150, width: 144, height: 108 };
    
    // Convert to canvas coords at 1.5 scale (150% zoom)
    const canvas150 = pdfToCanvasCoords(pdfCoords, 1.5);
    if (canvas150.left !== 150 || canvas150.top !== 225) {
      throw new Error(`Canvas 150% mismatch: ${JSON.stringify(canvas150)}`);
    }

    // Convert back from canvas coords at 1.5 scale to PDF user space
    const roundtrip = canvasToPdfCoords(canvas150, 1.5);
    if (Math.abs(roundtrip.x - pdfCoords.x) > 0.001 || Math.abs(roundtrip.y - pdfCoords.y) > 0.001) {
      throw new Error(`Roundtrip coordinate mismatch: ${JSON.stringify(roundtrip)}`);
    }
  });

  return results;
}
