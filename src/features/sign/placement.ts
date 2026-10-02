import type { SignaturePlacement } from '../../types/portal';

export const ASPECT_RATIO_WIDTH = 4;
export const ASPECT_RATIO_HEIGHT = 3;
export const ASPECT_RATIO = ASPECT_RATIO_WIDTH / ASPECT_RATIO_HEIGHT; // 1.333333...

export const DEFAULT_PLACEMENT_WIDTH = 144; // PDF points
export const DEFAULT_PLACEMENT_HEIGHT = 108; // 144 * 0.75 = 108 PDF points

export const MIN_PLACEMENT_WIDTH = 18;
export const MIN_PLACEMENT_HEIGHT = 13.5;

export interface PageDimensions {
  width: number;  // PDF user space points
  height: number; // PDF user space points
}

/**
 * Creates default 4:3 placement centered on a given page
 */
export function createDefaultPlacement(pageIndex: number, pageDims: PageDimensions): SignaturePlacement {
  const width = Math.min(DEFAULT_PLACEMENT_WIDTH, pageDims.width * 0.6);
  const height = width / ASPECT_RATIO;
  
  const x = Math.max(0, (pageDims.width - width) / 2);
  const y = Math.max(0, (pageDims.height - height) / 2);

  return {
    pageIndex,
    x,
    y,
    width,
    height,
    pageRotation: 0,
  };
}

/**
 * Clamps coordinates and maintains 4:3 aspect ratio within page bounds
 */
export function clampPlacement(
  placement: SignaturePlacement,
  pageDims: PageDimensions
): SignaturePlacement {
  let width = Math.max(MIN_PLACEMENT_WIDTH, Math.min(placement.width, pageDims.width));
  let height = width / ASPECT_RATIO;

  if (height > pageDims.height) {
    height = pageDims.height;
    width = height * ASPECT_RATIO;
  }

  const maxX = Math.max(0, pageDims.width - width);
  const maxY = Math.max(0, pageDims.height - height);

  const x = Math.max(0, Math.min(placement.x, maxX));
  const y = Math.max(0, Math.min(placement.y, maxY));

  return {
    ...placement,
    x,
    y,
    width,
    height,
  };
}

/**
 * Resize width maintaining 4:3 aspect ratio
 */
export function resizePlacementWidth(
  placement: SignaturePlacement,
  newWidth: number,
  pageDims: PageDimensions
): SignaturePlacement {
  const clampedW = Math.max(MIN_PLACEMENT_WIDTH, Math.min(newWidth, pageDims.width));
  const newHeight = clampedW / ASPECT_RATIO;

  return clampPlacement(
    {
      ...placement,
      width: clampedW,
      height: newHeight,
    },
    pageDims
  );
}

/**
 * Convert PDF user space coordinates to Canvas Pixel screen space
 */
export function pdfToCanvasCoords(
  pdfCoords: { x: number; y: number; width: number; height: number },
  scale: number
) {
  return {
    left: pdfCoords.x * scale,
    top: pdfCoords.y * scale,
    width: pdfCoords.width * scale,
    height: pdfCoords.height * scale,
  };
}

/**
 * Convert Canvas Pixel screen space to PDF user space coordinates
 */
export function canvasToPdfCoords(
  canvasCoords: { left: number; top: number; width: number; height: number },
  scale: number
) {
  return {
    x: canvasCoords.left / scale,
    y: canvasCoords.top / scale,
    width: canvasCoords.width / scale,
    height: canvasCoords.height / scale,
  };
}
