import * as pdfjsLib from 'pdfjs-dist';

// Configure PDF.js worker URL with unpkg/cdnjs CDN fallback for reliable browser rendering
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version || '4.10.38'}/build/pdf.worker.min.mjs`;

export { pdfjsLib };

export { renderPdfPage } from './renderPdfPage';
