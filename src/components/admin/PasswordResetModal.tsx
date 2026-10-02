import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import type { UserProfile } from '../../types/portal';
import { Alert } from '../common/Alert';
import { FeedbackModal } from '../common/FeedbackModal';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../../../server/src/shared/passwordPolicy';
import { KeyRound } from 'lucide-react';

interface PasswordResetModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onSubmit: (userId: string, newTempPass: string) => Promise<void>;
}

export const PasswordResetModal: React.FC<PasswordResetModalProps> = ({
  isOpen,
  user,
  onClose,
  onSubmit,
}) => {
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!user) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidPassword(newPassword)) {
      setError(PASSWORD_POLICY_MESSAGE);
      return;
    }
    try {
      setIsSubmitting(true);
      await onSubmit(user.id, newPassword);
      setNewPassword('');
      setSaved(true);
    } catch (err: any) {
      setError(err.message || 'Không thể cấp lại mật khẩu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Đặt lại mật khẩu cho: ${user.displayName}`}>
      <form onSubmit={handleSubmit} noValidate>
        <FeedbackModal message={error} onClose={() => setError(null)} />

        <Alert
          type="warning"
          title="Lưu ý đặt lại mật khẩu"
          message="Admin không thể xem được mật khẩu cũ. Mật khẩu mới sẽ được thiết lập làm mật khẩu tạm và bắt buộc người dùng đổi mật khẩu ở lần đăng nhập tiếp theo."
        />

        <div className="form-group">
          <label className="form-label">Mật khẩu tạm thời mới *</label>
          <input
            type="password"
            className="form-control"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={8}
            autoComplete="new-password"
            required
          />
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Tối thiểu 8 ký tự, có chữ và số.</p>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting || saved}>
            <KeyRound size={16} /> {isSubmitting ? 'Đang lưu…' : saved ? 'Đã lưu — nhấn X để đóng' : 'Đặt lại mật khẩu'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
