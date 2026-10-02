import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface RenderPageOptions {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  canvas: HTMLCanvasElement;
  signal?: AbortSignal;
}

export async function renderPdfPage({ pdfDoc, pageNumber, scale, canvas, signal }: RenderPageOptions) {
  signal?.throwIfAborted();
  const page = await pdfDoc.getPage(pageNumber);
  signal?.throwIfAborted();
  const viewport = page.getViewport({ scale });
  // Each task owns its canvas; StrictMode/rapid zoom cannot share PDF.js state.
  const scratch = canvas.ownerDocument.createElement('canvas');
  const context = scratch.getContext('2d');
  if (!context) throw new Error('Cannot get 2D canvas context');
  scratch.height = viewport.height;
  scratch.width = viewport.width;
  const task = page.render({ canvasContext: context, viewport, canvas: scratch });
  const cancel = () => task.cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
    signal?.throwIfAborted();
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  canvas.height = viewport.height;
  canvas.width = viewport.width;
  canvas.getContext('2d')?.drawImage(scratch, 0, 0);
  return viewport;
}
