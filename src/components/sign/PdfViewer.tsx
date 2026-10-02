import React, { useState, useEffect, useRef } from 'react';
import { pdfjsLib, renderPdfPage } from '../../services/pdfWorker';
import type { SignaturePlacement, UserProfile, CertificateSummary } from '../../types/portal';
import { SignatureOverlay } from './SignatureOverlay';
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Maximize } from 'lucide-react';
import { createDefaultPlacement, clampPlacement, fitPageScale, placeSignatureAtPoint, placementPageReady } from '../../features/sign/placement';
import { SignatureControls } from './SignatureControls';

interface PdfViewerProps {
  pdfFileBytes: Uint8Array;
  fileName: string;
  placement: SignaturePlacement;
  user: UserProfile;
  cert: CertificateSummary | null;
  onPlacementChange: (placement: SignaturePlacement) => void;
  template: 'O1' | 'O2' | 'O3';
  onTemplateChange?: (template: 'O1' | 'O2' | 'O3') => void;
}

export const PdfViewer: React.FC<PdfViewerProps> = ({
  pdfFileBytes,
  fileName,
  placement,
  user,
  cert,
  onPlacementChange,
  template,
  onTemplateChange,
}) => {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(placement.pageIndex + 1);
  const [numPages, setNumPages] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.0);
  const [pageDims, setPageDims] = useState({ width: 595, height: 842, pageIndex: -1 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewerError, setViewerError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(true);
  const [autoFit, setAutoFit] = useState(true);

  // Load PDF Document safely from Uint8Array slice
  useEffect(() => {
    let active = true;
    const loadingTask = pdfjsLib.getDocument({ data: pdfFileBytes.slice() });
    setPdfDoc(null);
    setViewerError(null);
    const loadDoc = async () => {
      try {
        const doc = await loadingTask.promise;
        if (active) {
          setPdfDoc(doc);
          setNumPages(doc.numPages);
          setCurrentPage(page => Math.min(page, doc.numPages));
        }
      } catch (err) {
        if (active) { setIsRendering(false); setViewerError(err instanceof Error ? err.message : 'Không thể đọc PDF.'); }
      }
    };
    loadDoc();
    return () => {
      active = false;
      void loadingTask.destroy();
    };
  }, [pdfFileBytes]);

  // Render current page onto canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let isMounted = true;
    const controller = new AbortController();
    const canvas = canvasRef.current;

    const render = async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (!isMounted) return;
        const viewport = page.getViewport({ scale: 1.0 });
        if (isMounted) {
          setPageDims({ width: viewport.width, height: viewport.height, pageIndex: currentPage - 1 });
        }

        await renderPdfPage({
          pdfDoc,
          pageNumber: currentPage,
          scale,
          canvas,
          signal: controller.signal,
        });
        if (isMounted) setIsRendering(false);
      } catch (err) {
        if (!controller.signal.aborted && isMounted) { setIsRendering(false); setViewerError(err instanceof Error ? err.message : 'Không thể xem trước PDF.'); }
      }
    };

    setIsRendering(true);
    setViewerError(null);
    render();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [pdfDoc, currentPage, scale]);

  useEffect(() => {
    if (!autoFit || !containerRef.current) return;
    const container = containerRef.current;
    const fit = () => setScale(fitPageScale(container.clientWidth - 32, pageDims.width));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    return () => observer.disconnect();
  }, [autoFit, pageDims.width]);

  useEffect(() => {
    if (!placementPageReady(placement, pageDims.pageIndex, currentPage - 1)) return;
    const clamped = clampPlacement(placement, pageDims);
    if (clamped.x !== placement.x || clamped.y !== placement.y || clamped.width !== placement.width || clamped.height !== placement.height) onPlacementChange(clamped);
  }, [placement, pageDims, currentPage, onPlacementChange]);

  const handleZoomIn = () => { setAutoFit(false); setScale((prev) => Math.min(2.0, prev + 0.1)); };
  const handleZoomOut = () => { setAutoFit(false); setScale((prev) => Math.max(0.1, prev - 0.1)); };
  const handleFitWidth = () => {
    if (!containerRef.current || !pageDims.width) return;
    setAutoFit(true);
    setScale(fitPageScale(containerRef.current.clientWidth - 32, pageDims.width));
  };

  return (
    <div className={`sign-editor${onTemplateChange ? '' : ' sign-editor-preview-only'}`}>
      <div className="pdf-viewer">
      {/* Viewer Toolbar */}
      <div
        className="pdf-toolbar"
        style={{
          background: '#FFFFFF',
          borderBottom: '1px solid var(--color-border)',
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          flexWrap: 'wrap',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div className="pdf-file-name" style={{ fontWeight: 600, fontSize: '14px', color: 'var(--color-primary)' }}>
          {fileName} ({numPages} trang)
        </div>

        {/* Page Navigation */}
        <div className="pdf-page-controls" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="btn btn-secondary btn-sm"
            aria-label="Trang trước"
          >
            <ChevronLeft size={16} /> <span className="desktop-control-label">Trang trước</span>
          </button>
          <span style={{ fontSize: '13px', fontWeight: 500 }}>
            Trang {currentPage} / {numPages}
          </span>
          <button
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            disabled={currentPage >= numPages}
            className="btn btn-secondary btn-sm"
            aria-label="Trang sau"
          >
            <span className="desktop-control-label">Trang sau</span> <ChevronRight size={16} />
          </button>

          {placement.pageIndex !== currentPage - 1 ? (
            <button
              onClick={() => onPlacementChange(createDefaultPlacement(currentPage - 1, pageDims))}
              disabled={isRendering || pageDims.pageIndex !== currentPage - 1}
              className="btn btn-primary btn-sm"
              style={{ marginLeft: '12px' }}
            >
              Đặt vị trí ký lên Trang {currentPage}
            </button>
          ) : (
            <span className="badge badge-success" style={{ marginLeft: '12px' }}>
              Chữ ký trên Trang {currentPage}
            </span>
          )}
        </div>

        {/* Zoom Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button onClick={handleZoomOut} disabled={scale <= 0.1} className="btn btn-secondary btn-sm" aria-label="Thu nhỏ PDF" title="Thu nhỏ">
            <ZoomOut size={16} />
          </button>
          <span style={{ fontSize: '13px', fontWeight: 600, minWidth: '45px', textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>
          <button onClick={handleZoomIn} disabled={scale >= 2.0} className="btn btn-secondary btn-sm" aria-label="Phóng to PDF" title="Phóng to">
            <ZoomIn size={16} />
          </button>
          <button onClick={handleFitWidth} className="btn btn-secondary btn-sm" aria-label="PDF vừa chiều rộng" title="Vừa chiều rộng">
            <Maximize size={16} /> Vừa màn hình
          </button>
        </div>
      </div>

      {/* Main Canvas Scroll Area */}
      <div
        ref={containerRef}
        className="pdf-scroll-area"
        style={{
          flex: 1,
          overflow: 'auto',
          background: '#E2E8F0',
          padding: '16px',
          display: 'flex',
          justifyContent: 'flex-start',
          alignItems: 'flex-start',
        }}
      >
        <div
          className="pdf-page-canvas"
          onClick={event => {
            if (isRendering || viewerError || pageDims.pageIndex !== currentPage - 1) return;
            const rect = event.currentTarget.getBoundingClientRect();
            onPlacementChange(placeSignatureAtPoint({ ...placement, pageIndex: currentPage - 1 }, { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale }, pageDims));
          }}
          style={{
            position: 'relative',
            boxShadow: '0 8px 30px rgba(0,0,0,0.15)',
            borderRadius: '4px',
            background: '#FFFFFF',
            margin: '0 auto',
            flexShrink: 0,
          }}
        >
          <canvas ref={canvasRef} style={{ display: 'block', borderRadius: '4px' }} />

          {/* Render Signature Overlay if placement is on current page */}
          {placement.pageIndex === currentPage - 1 && (
            <SignatureOverlay
              placement={placement}
              scale={scale}
              pageDims={pageDims}
              user={user}
              cert={cert}
              onChange={next => { if (!isRendering && placementPageReady(placement, pageDims.pageIndex, currentPage - 1)) onPlacementChange(next); }}
              template={template}
            />
          )}
        </div>
      </div>
      {isRendering && <p className="pdf-loading" role="status">Đang nạp xem trước PDF…</p>}
      {viewerError && <p className="pdf-error" role="alert">Không thể nạp PDF: {viewerError}</p>}
      </div>
      {onTemplateChange && <SignatureControls user={user} cert={cert} template={template} onTemplateChange={onTemplateChange} placement={placement} pageDims={pageDims} onPlacementChange={onPlacementChange}
        disabled={isRendering || Boolean(viewerError) || !placementPageReady(placement, pageDims.pageIndex, currentPage - 1)} />}
    </div>
  );
};
