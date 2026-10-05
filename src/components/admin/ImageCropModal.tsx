import React, { useState, useRef, useEffect } from 'react';
import { Modal } from '../common/Modal';
import { FeedbackModal } from '../common/FeedbackModal';
import { SignatureStamp } from '../sign/SignatureStamp';
import { transparentSignatureImage } from '../../services/signatureTransparency';
import type { UserProfile } from '../../types/portal';
import { Upload, RotateCcw, ZoomIn, Check, Eye } from 'lucide-react';

interface ImageCropModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onSaveAvatar: (userId: string, croppedBase64: string) => Promise<void>;
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  isOpen,
  user,
  onClose,
  onSaveAvatar,
}) => {
  const [imageSrc, setImageSrc] = useState<string | null>(user?.avatarUrl || null);
  const [success, setSuccess] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<'O1' | 'O2' | 'O3'>('O1');
  const dragStartRef = useRef<{ x: number; y: number; origPan: { x: number; y: number } }>({
    x: 0,
    y: 0,
    origPan: { x: 0, y: 0 },
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setImageSrc(event.target.result as string);
          setZoom(1.0);
          setPan({ x: 0, y: 0 });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  useEffect(() => {
    if (!canvasRef.current || !imageSrc) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    setIsProcessing(true);
    setPreviewSrc(null);

    const img = new Image();
    let active = true;
    img.onload = () => {
      if (!active) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2 + pan.x, canvas.height / 2 + pan.y);
      ctx.scale(zoom, zoom);

      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
      setPreviewSrc(canvas.toDataURL('image/png'));
      setIsProcessing(false);
    };
    transparentSignatureImage(imageSrc).then(source => {
      if (active) img.src = source;
    }).catch(error => {
      if (active) {
        setIsProcessing(false);
        setError(error instanceof Error ? error.message : 'Không thể xử lý ảnh chữ ký.');
      }
    });
    return () => { active = false; };
  }, [imageSrc, zoom, pan]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origPan: { ...pan },
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    const deltaX = e.clientX - dragStartRef.current.x;
    const deltaY = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.origPan.x + deltaX,
      y: dragStartRef.current.origPan.y + deltaY,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleReset = () => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
  };

  const handleSave = async () => {
    if (!canvasRef.current || !user || isProcessing || !previewSrc) return;
    const croppedBase64 = canvasRef.current.toDataURL('image/png');
    try { setIsSaving(true); setSuccess(null); await onSaveAvatar(user.id, croppedBase64); setSuccess('Đã lưu ảnh chữ ký. Ảnh mới áp dụng cho những lần ký tiếp theo.'); }
    catch (error) { setError(error instanceof Error ? error.message : 'Không thể lưu mẫu ảnh chữ ký.'); }
    finally { setIsSaving(false); }
  };

  if (!user) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Cắt & Căn chỉnh ảnh chữ ký 4:3 — ${user.displayName}`} maxWidth="680px">
      <FeedbackModal type={error ? 'error' : 'success'} message={error || success} onClose={() => { setError(null); setSuccess(null); }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div>
          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={16} /> Chọn ảnh chữ ký mới (PNG/JPEG)
            <input type="file" accept="image/png, image/jpeg" style={{ display: 'none' }} onChange={handleFileChange} />
          </label>
        </div>

        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '8px' }}>
            Khung cắt tỷ lệ 4:3 (Kéo ảnh để di chuyển, dùng thanh trượt để phóng to / thu nhỏ)
          </div>

          <div
            style={{
              position: 'relative',
              width: '400px',
              height: '300px',
              margin: '0 auto',
              border: '2px dashed var(--color-primary)',
              borderRadius: '8px',
              overflow: 'hidden',
              backgroundColor: '#FFFFFF',
              backgroundImage: 'conic-gradient(#E2E8F0 25%, transparent 0 50%, #E2E8F0 0 75%, transparent 0)',
              backgroundSize: '16px 16px',
              cursor: isDragging ? 'grabbing' : 'grab',
              boxShadow: 'var(--shadow-md)',
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <canvas ref={canvasRef} width={400} height={300} style={{ display: 'block' }} />

            <div
              style={{
                position: 'absolute',
                top: '8px',
                left: '8px',
                background: 'var(--color-primary)',
                color: '#FFFFFF',
                fontSize: '11px',
                padding: '2px 8px',
                borderRadius: '4px',
                fontWeight: 600,
              }}
            >
              Cố định 4:3
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
          <ZoomIn size={18} style={{ color: 'var(--color-text-muted)' }} />
          <input
            type="range"
            min="0.5"
            max="3.0"
            step="0.05"
            value={zoom}
            onChange={(e) => setZoom(parseFloat(e.target.value))}
            style={{ width: '200px', accentColor: 'var(--color-primary)' }}
          />
          <span style={{ fontSize: '13px', fontWeight: 600, minWidth: '40px' }}>{Math.round(zoom * 100)}%</span>

          <button onClick={handleReset} className="btn btn-secondary btn-sm" title="Đặt lại vị trí ban đầu">
            <RotateCcw size={14} /> Đặt lại
          </button>
        </div>

        <div
          style={{
            background: 'var(--color-bg)',
            padding: '16px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '8px' }}>
            <Eye size={16} /> Xem trước chữ ký trên PDF (khung 4:3)
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', marginBottom: '16px' }}>
            Mẫu xem trước
            <select className="form-control" value={previewTemplate} onChange={(event) => setPreviewTemplate(event.target.value as 'O1' | 'O2' | 'O3')}>
              <option value="O1">O1 — Ảnh chữ ký + ngày giờ (mặc định)</option>
              <option value="O2">O2 — Ảnh chữ ký + họ tên + ngày giờ</option>
              <option value="O3">O3 — Chỉ ảnh chữ ký (ký nháy)</option>
            </select>
          </label>

          <div
            style={{
              width: '240px',
              height: '180px',
              margin: '0 auto',
              maxWidth: '100%',
              background: '#FFFFFF',
            }}
          >
            <SignatureStamp imageUrl={previewSrc || imageSrc} displayName={user.displayName} template={previewTemplate} />
          </div>
          <p style={{ fontSize: '12px', color: 'var(--color-text-muted)', margin: '12px 0 0', lineHeight: 1.5 }}>
            Ngày giờ chỉ để minh họa; khi ký sẽ lấy thời gian ký thực tế. Chỉ ảnh đã cắt được lưu, không kèm tên/ngày giờ. Người dùng chọn mẫu khi ký tài liệu.
          </p>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button onClick={handleSave} className="btn btn-primary" disabled={isSaving || isProcessing || !previewSrc}>
            <Check size={16} /> {isSaving ? 'Đang lưu…' : isProcessing ? 'Đang xử lý ảnh…' : 'Xác nhận & Lưu mẫu chữ ký'}
          </button>
        </div>
      </div>
    </Modal>
  );
};
