import { PDFDocument } from 'pdf-lib';

export interface DisplayPlacement {
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Converts PDF.js' rotated, crop-relative, top-left placement to PDF user space. */
export async function placementToPdfRect(
  pdfBytes: Uint8Array,
  placement: DisplayPlacement,
): Promise<[number, number, number, number]> {
  const { pageIndex, x, y, width, height } = placement;
  if (
    !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= 100
    || ![x, y, width, height].every(Number.isFinite)
    || x < 0 || y < 0 || width <= 0 || height <= 0
    || Math.abs(width / height - 4 / 3) > 0.01
  ) throw new Error('Signature placement is invalid.');

  let document: PDFDocument;
  try {
    document = await PDFDocument.load(pdfBytes, { updateMetadata: false });
  } catch {
    throw new Error('PDF structure is invalid or unsupported.');
  }
  const page = document.getPages()[pageIndex];
  if (!page || document.getPageCount() > 100) throw new Error('Signature page is outside the document.');
  const crop = page.getCropBox();
  const cropX = crop.x;
  const cropY = crop.y;
  const cropW = crop.width;
  const cropH = crop.height;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (![0, 90, 180, 270].includes(rotation)) throw new Error('PDF page rotation is not supported.');
  const displayWidth = rotation === 90 || rotation === 270 ? cropH : cropW;
  const displayHeight = rotation === 90 || rotation === 270 ? cropW : cropH;
  if (x + width > displayWidth || y + height > displayHeight) throw new Error('Signature placement is outside the page.');

  let pdfX: number;
  let pdfY: number;
  let pdfW = width;
  let pdfH = height;
  if (rotation === 0) {
    pdfX = cropX + x;
    pdfY = cropY + cropH - y - height;
  } else if (rotation === 90) {
    pdfX = cropX + y;
    pdfY = cropY + x;
    pdfW = height;
    pdfH = width;
  } else if (rotation === 180) {
    pdfX = cropX + cropW - x - width;
    pdfY = cropY + y;
  } else {
    pdfX = cropX + cropW - y - height;
    pdfY = cropY + cropH - x - width;
    pdfW = height;
    pdfH = width;
  }
  return [pdfX, pdfY, pdfX + pdfW, pdfY + pdfH];
}
