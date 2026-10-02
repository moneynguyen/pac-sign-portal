import React, { useState, useEffect, useRef } from 'react';
import { pdfjsLib, renderPdfPage } from '../../services/pdfWorker';
import type { SignaturePlacement, UserProfile, CertificateSummary } from '../../types/portal';
import { SignatureOverlay } from './SignatureOverlay';
import { ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Maximize } from 'lucide-react';
import { createDefaultPlacement } from '../../features/sign/placement';

interface PdfViewerProps {
  pdfFileBytes: Uint8Array;
  fileName: string;
  placement: SignaturePlacement;
  user: UserProfile;
  cert: CertificateSummary | null;
  onPlacementChange: (placement: SignaturePlacement) => void;
  template: 'O1' | 'O2' | 'O3';
}

export const PdfViewer: React.FC<PdfViewerProps> = ({
  pdfFileBytes,
  fileName,
  placement,
  user,
  cert,
  onPlacementChange,
  template,
}) => {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [numPages, setNumPages] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.0);
  const [pageDims, setPageDims] = useState<{ width: number; height: number }>({ width: 595, height: 842 });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load PDF Document safely from Uint8Array slice
  useEffect(() => {
    let active = true;
    const loadingTask = pdfjsLib.getDocument({ data: pdfFileBytes.slice() });
    setPdfDoc(null);
    const loadDoc = async () => {
      try {
        const doc = await loadingTask.promise;
        if (active) {
          setPdfDoc(doc);
          setNumPages(doc.numPages);
          setCurrentPage(1);
        }
      } catch (err) {
        if (active) console.error('Error loading PDF document in viewer:', err);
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
          setPageDims({ width: viewport.width, height: viewport.height });
        }

        await renderPdfPage({
          pdfDoc,
          pageNumber: currentPage,
          scale,
          canvas,
          signal: controller.signal,
        });
      } catch (err) {
        if (!controller.signal.aborted) console.error('Error rendering page in viewer:', err);
      }
    };

    render();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [pdfDoc, currentPage, scale]);

  const handleZoomIn = () => setScale((prev) => Math.min(2.0, prev + 0.25));
  const handleZoomOut = () => setScale((prev) => Math.max(0.5, prev - 0.25));
  const handleFitWidth = () => {
    if (!containerRef.current || !pageDims.width) return;
    const containerW = containerRef.current.clientWidth - 48;
    const newScale = Math.max(0.5, Math.min(2.0, containerW / pageDims.width));
    setScale(newScale);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Viewer Toolbar */}
      <div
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
        <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--color-primary)' }}>
          {fileName} ({numPages} trang)
        </div>

        {/* Page Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            className="btn btn-secondary btn-sm"
          >
            <ChevronLeft size={16} /> Trang trước
          </button>
          <span style={{ fontSize: '13px', fontWeight: 500 }}>
            Trang {currentPage} / {numPages}
          </span>
          <button
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            disabled={currentPage >= numPages}
            className="btn btn-secondary btn-sm"
          >
            Trang sau <ChevronRight size={16} />
          </button>

          {placement.pageIndex !== currentPage - 1 ? (
            <button
              onClick={() => onPlacementChange(createDefaultPlacement(currentPage - 1, pageDims))}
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
          <button onClick={handleZoomOut} disabled={scale <= 0.5} className="btn btn-secondary btn-sm" title="Thu nhỏ">
            <ZoomOut size={16} />
          </button>
          <span style={{ fontSize: '13px', fontWeight: 600, minWidth: '45px', textAlign: 'center' }}>
            {Math.round(scale * 100)}%
          </span>
          <button onClick={handleZoomIn} disabled={scale >= 2.0} className="btn btn-secondary btn-sm" title="Phóng to">
            <ZoomIn size={16} />
          </button>
          <button onClick={handleFitWidth} className="btn btn-secondary btn-sm" title="Vừa chiều rộng">
            <Maximize size={16} /> Vừa màn hình
          </button>
        </div>
      </div>

      {/* Main Canvas Scroll Area */}
      <div
        ref={containerRef}
        style={{
          flex: 1,
          overflow: 'auto',
          background: '#E2E8F0',
          padding: '24px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-start',
        }}
      >
        <div
          style={{
            position: 'relative',
            boxShadow: '0 8px 30px rgba(0,0,0,0.15)',
            borderRadius: '4px',
            background: '#FFFFFF',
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
              onChange={onPlacementChange}
              template={template}
            />
          )}
        </div>
      </div>
    </div>
  );
};
