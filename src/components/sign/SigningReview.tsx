import React, { useState, useEffect, useRef } from 'react';
import type { SignaturePlacement, UserProfile, CertificateSummary } from '../../types/portal';
import { pdfjsLib, renderPdfPage } from '../../services/pdfWorker';
import { FileText, ShieldCheck, User, CheckSquare, Square, ArrowLeft, Lock, Eye, Loader2 } from 'lucide-react';
import { SignatureStamp } from './SignatureStamp';

interface SigningReviewProps {
  fileName: string;
  pdfFileBytes: Uint8Array;
  placement: SignaturePlacement;
  user: UserProfile;
  cert: CertificateSummary;
  onBack: () => void;
  onConfirmSign: () => void;
  isSigning: boolean;
  template: 'O1' | 'O2' | 'O3';
}

export const SigningReview: React.FC<SigningReviewProps> = ({
  fileName,
  pdfFileBytes,
  placement,
  user,
  cert,
  onBack,
  onConfirmSign,
  isSigning,
  template,
}) => {
  const [hasConsented, setHasConsented] = useState(true);
  const [isPreviewLoading, setIsPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewScale, setPreviewScale] = useState(0.8);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Render live PDF page preview on review screen safely from Uint8Array slice
  useEffect(() => {
    let isMounted = true;
    const controller = new AbortController();
    const canvas = canvasRef.current;
    const loadingTask = pdfjsLib.getDocument({ data: pdfFileBytes.slice() });

    const loadAndRenderPreview = async () => {
      if (!pdfFileBytes || !canvasRef.current) return;
      setIsPreviewLoading(true);
      setPreviewError(null);

      try {
        const pdfDoc = await loadingTask.promise;
        if (!isMounted) return;

        const targetPageNum = Math.min(placement.pageIndex + 1, pdfDoc.numPages);
        const page = await pdfDoc.getPage(targetPageNum);
        if (!isMounted || !canvas) return;
        
        const unscaledViewport = page.getViewport({ scale: 1.0 });
        const containerWidth = previewContainerRef.current ? previewContainerRef.current.clientWidth - 32 : 600;
        const computedScale = Math.min(0.9, Math.max(0.4, containerWidth / unscaledViewport.width));

        if (isMounted) {
          setPreviewScale(computedScale);
        }

        await renderPdfPage({
          pdfDoc,
          pageNumber: targetPageNum,
          scale: computedScale,
          canvas,
          signal: controller.signal,
        });

        if (isMounted) {
          setIsPreviewLoading(false);
        }
      } catch (err: any) {
        if (!controller.signal.aborted) console.error('Error rendering review PDF preview:', err);
        if (isMounted) {
          setIsPreviewLoading(false);
          setPreviewError('Không thể nạp bản xem trước PDF: ' + (err.message || err));
        }
      }
    };

    loadAndRenderPreview();

    return () => {
      isMounted = false;
      controller.abort();
      void loadingTask.destroy();
    };
  }, [pdfFileBytes, placement.pageIndex]);

  const overlayLeftPx = placement.x * previewScale;
  const overlayTopPx = placement.y * previewScale;
  const overlayWidthPx = placement.width * previewScale;
  const overlayHeightPx = placement.height * previewScale;

  return (
    <div style={{ maxWidth: '840px', margin: '24px auto', padding: '0 16px' }}>
      <div className="card">
        <h2 style={{ fontSize: '20px', color: 'var(--color-primary)', marginBottom: '4px' }}>
          Xác nhận thông tin ký số
        </h2>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '13.5px', marginBottom: '20px' }}>
          Vui lòng kiểm tra bản xem trước PDF và thông tin chứng thư ký số trước khi bấm xác nhận.
        </p>

        {/* Section 1: Visual PDF Preview Canvas */}
        <div
          ref={previewContainerRef}
          style={{
            background: '#F1F5F9',
            padding: '16px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
            marginBottom: '20px',
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <div style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Eye size={16} /> Xem trước trang PDF sẽ ký (Trang {placement.pageIndex + 1})
            </div>
            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
              Khung ký 4:3 tại position X: {Math.round(placement.x)}, Y: {Math.round(placement.y)}
            </span>
          </div>

          {isPreviewLoading && (
            <div style={{ padding: '40px', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} />
              <span>Đang nạp xem trước PDF...</span>
            </div>
          )}

          {previewError && (
            <div style={{ color: 'var(--color-danger-text)', padding: '16px', fontSize: '13px' }}>
              {previewError}
            </div>
          )}

          <div
            style={{
              position: 'relative',
              display: isPreviewLoading || previewError ? 'none' : 'inline-block',
              boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
              borderRadius: '4px',
              backgroundColor: '#FFFFFF',
              margin: '0 auto',
            }}
          >
            <canvas ref={canvasRef} style={{ display: 'block', borderRadius: '4px' }} />

            {/* Visual Signature Overlay Stamp on Preview */}
            <div
              style={{
                position: 'absolute',
                left: `${overlayLeftPx}px`,
                top: `${overlayTopPx}px`,
                width: `${overlayWidthPx}px`,
                height: `${overlayHeightPx}px`,
                backgroundColor: 'transparent',
                boxSizing: 'border-box',
                padding: 0,
                display: 'flex',
                overflow: 'hidden',
                pointerEvents: 'none',
              }}
            >
              <SignatureStamp imageUrl={user.avatarUrl} displayName={user.displayName} template={template} />
            </div>
          </div>
        </div>

        {/* Section 2: Document & Signer Info */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
          <div
            style={{
              background: '#F8FAFC',
              padding: '14px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '8px', fontSize: '13.5px' }}>
              <FileText size={16} /> Thông tin tài liệu
            </div>
            <div style={{ fontSize: '13px', lineHeight: 1.6 }}>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Tên tệp:</span> <strong>{fileName}</strong></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Trang ký:</span> <strong>Trang {placement.pageIndex + 1}</strong></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Khung 4:3:</span> <strong>{Math.round(placement.width)} × {Math.round(placement.height)} pt</strong></div>
            </div>
          </div>

          <div
            style={{
              background: '#F8FAFC',
              padding: '14px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '8px', fontSize: '13.5px' }}>
              <User size={16} /> Danh tính người ký
            </div>
            <div style={{ fontSize: '13px', lineHeight: 1.6 }}>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Họ tên:</span> <strong>{user.displayName}</strong></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Username:</span> <strong>{user.username}</strong></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>Phòng ban:</span> <strong>{user.department || 'N/A'}</strong></div>
            </div>
          </div>
        </div>

        {/* Section 3: Certificate Details */}
        <div
          style={{
            background: '#F8FAFC',
            padding: '14px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
            marginBottom: '20px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '8px', fontSize: '13.5px' }}>
            <ShieldCheck size={16} /> Chứng thư ký số PFX
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '13px' }}>
            <div><span style={{ color: 'var(--color-text-muted)' }}>Mã Serial:</span> <strong style={{ fontFamily: 'monospace' }}>{cert.serial}</strong></div>
            <div><span style={{ color: 'var(--color-text-muted)' }}>Trạng thái:</span> <span className="badge badge-success">Hợp lệ (PAdES ready)</span></div>
            <div style={{ gridColumn: 'span 2' }}><span style={{ color: 'var(--color-text-muted)' }}>Subject:</span> <span style={{ fontSize: '12px' }}>{cert.subject}</span></div>
          </div>
        </div>

        {/* Consent Checkbox */}
        <div
          onClick={() => setHasConsented(!hasConsented)}
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '12px',
            padding: '14px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border-strong)',
            backgroundColor: hasConsented ? 'var(--color-primary-light)' : '#FFFFFF',
            cursor: 'pointer',
            marginBottom: '20px',
            transition: 'all var(--transition-fast)',
          }}
        >
          <div style={{ color: 'var(--color-primary)', marginTop: '2px' }}>
            {hasConsented ? <CheckSquare size={20} /> : <Square size={20} />}
          </div>
          <div style={{ fontSize: '13.5px', lineHeight: 1.4, color: 'var(--color-text-main)' }}>
            <strong>Tôi đã kiểm tra kỹ bản xem trước tài liệu và đồng ý ký số</strong> bằng chứng thư cá nhân thuộc quyền sở hữu của tôi.
          </div>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button onClick={onBack} disabled={isSigning} className="btn btn-secondary">
            <ArrowLeft size={16} /> Quay lại điều chỉnh
          </button>

          <button
            onClick={onConfirmSign}
            disabled={!hasConsented || isSigning}
            className="btn btn-primary btn-lg"
          >
            {isSigning ? (
              <>Đang ký số...</>
            ) : (
              <>
                <Lock size={18} /> Xác nhận & Thực hiện ký
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
