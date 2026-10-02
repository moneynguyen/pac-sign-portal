import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import type { UserProfile } from '../../types/portal';
import { Check } from 'lucide-react';
import { Alert } from '../common/Alert';
import { FeedbackModal } from '../common/FeedbackModal';

interface CertificateModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onImportCert: (
    userId: string,
    pfxFile: File,
    password: string,
  ) => Promise<void>;
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  isOpen,
  user,
  onClose,
  onImportCert,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pfxPassword, setPfxPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!user) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setSaved(false);
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedFile) {
      setError('Vui lòng chọn tệp chứng thư .pfx / .p12.');
      return;
    }
    if (!pfxPassword.trim()) {
      setError('Vui lòng nhập mật khẩu bảo vệ tệp PFX.');
      return;
    }

    try {
      setIsSubmitting(true);
      await onImportCert(user.id, selectedFile, pfxPassword);
      setPfxPassword('');
      setSaved(true);
    } catch (err: any) {
      setError(err.message || 'Không thể thiết lập chứng thư.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Thiết lập Chứng thư Ký số PFX — ${user.displayName}`}>
      <form onSubmit={handleSubmit} noValidate>
        <FeedbackModal message={error} onClose={() => setError(null)} />

        <Alert
          type="info"
          title="Nhập chứng thư PFX"
          message="Server sẽ kiểm tra tệp và mật khẩu, sau đó mã hóa PFX cùng mật khẩu trước khi lưu."
        />

        <div className="form-group">
          <label className="form-label">Tệp chứng thư (.pfx / .p12) *</label>
          <input
            type="file"
            accept=".pfx,.p12"
            className="form-control"
            onChange={handleFileChange}
            required
          />
          {selectedFile && (
            <div style={{ fontSize: '12px', color: 'var(--color-primary)', marginTop: '4px' }}>
              Đã chọn: {selectedFile.name}
            </div>
          )}
        </div>

        <div className="form-group">
          <label className="form-label">Mật khẩu bảo vệ tệp PFX *</label>
          <input
            type="password"
            className="form-control"
            value={pfxPassword}
            onChange={(e) => setPfxPassword(e.target.value)}
            placeholder="Nhập mật khẩu giải mã PFX..."
            required
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>
          <button type="submit" disabled={!selectedFile || isSubmitting || saved} className="btn btn-primary">
            <Check size={16} /> {isSubmitting ? 'Đang kiểm tra...' : saved ? 'Đã lưu — nhấn X để đóng' : 'Xác nhận & Lưu chứng thư PFX'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
