import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, ShieldCheck } from 'lucide-react';
import type { UserProfile, SignaturePlacement, CertificateSummary } from '../../types/portal';
import { moveSignature, resizePlacementWidth, MIN_PLACEMENT_WIDTH } from '../../features/sign/placement';
import { SignatureStamp } from './SignatureStamp';

export function SignatureControls({ user, cert, template, onTemplateChange, placement, pageDims, onPlacementChange, disabled = false }: {
  user: UserProfile; cert: CertificateSummary | null; template: 'O1' | 'O2' | 'O3';
  onTemplateChange: (template: 'O1' | 'O2' | 'O3') => void;
  placement: SignaturePlacement; pageDims: { width: number; height: number };
  onPlacementChange: (placement: SignaturePlacement) => void;
  disabled?: boolean;
}) {
  const choices = [{ id: 'O1', label: 'Ảnh + ngày giờ' }, { id: 'O2', label: 'Ảnh + tên + ngày giờ' }, { id: 'O3', label: 'Chỉ ảnh chữ ký' }] as const;
  return <aside className="signature-controls">
    <div className="inspector-heading"><span className="eyebrow">THIẾT LẬP CHỮ KÝ</span><h2>Mẫu chữ ký</h2><p>Chọn cách hiển thị trên tài liệu.</p></div>
    <div className="template-options" role="group" aria-label="Chọn mẫu chữ ký">
      {choices.map(choice => <button key={choice.id} className={`template-option${template === choice.id ? ' selected' : ''}`} aria-pressed={template === choice.id} onClick={() => onTemplateChange(choice.id)}>
        <span className="template-option-title"><span className="selection-dot" />{choice.id}</span>
        <div className="template-preview"><SignatureStamp imageUrl={user.avatarUrl} displayName={user.displayName} template={choice.id} /></div>
        <span className="template-option-label">{choice.label}</span>
      </button>)}
    </div>
    <fieldset disabled={disabled} className="placement-controls-fieldset">
    {disabled && <p className="control-hint" role="status">Đợi PDF tải xong và chuyển tới trang đang đặt chữ ký để chỉnh vị trí/kích thước.</p>}
    <div className="inspector-section">
      <label className="control-heading" htmlFor="signature-size">Kích thước <span>{Math.round(placement.width)} × {Math.round(placement.height)} pt</span></label>
      <input id="signature-size" type="range" min={MIN_PLACEMENT_WIDTH} max={Math.min(pageDims.width, pageDims.height * 4 / 3, 360)} step="1" value={placement.width}
        onChange={event => onPlacementChange(resizePlacementWidth(placement, Number(event.target.value), pageDims))} />
      <p className="control-hint">Tỷ lệ 4:3 cố định. Ảnh, tên và ngày giờ cùng thu phóng.</p>
    </div>
    <div className="inspector-section">
      <h3 className="control-heading">Di chuyển nhanh</h3>
      <div className="movement-buttons">
        {[{ label: 'lên', dx: 0, dy: -4, icon: ArrowUp }, { label: 'xuống', dx: 0, dy: 4, icon: ArrowDown }, { label: 'trái', dx: -4, dy: 0, icon: ArrowLeft }, { label: 'phải', dx: 4, dy: 0, icon: ArrowRight }].map(({ label, dx, dy, icon: Icon }) => <button key={label} className="btn btn-secondary" aria-label={`Di chuyển ${label}`} onClick={() => onPlacementChange(moveSignature(placement, dx, dy, pageDims))}><Icon size={20} /></button>)}
      </div>
      <p className="control-hint">Chạm vào PDF để đặt chữ ký. Kéo để di chuyển hoặc dùng các nút mũi tên.</p>
    </div>
    </fieldset>
    <div className="inspector-certificate"><ShieldCheck size={20} /><div><strong>{cert?.readyForSigning ? 'Chứng thư đã sẵn sàng' : 'Chứng thư chưa sẵn sàng'}</strong><span>{user.displayName}</span></div></div>
  </aside>;
}
