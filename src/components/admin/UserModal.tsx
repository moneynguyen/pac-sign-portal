import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import type { AppRole } from '../../types/portal';
import { FeedbackModal } from '../common/FeedbackModal';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../../../server/src/shared/passwordPolicy';

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    username: string;
    displayName: string;
    email: string;
    department: string;
    roles: AppRole[];
    initialPassword: string;
  }) => Promise<void>;
}

export const UserModal: React.FC<UserModalProps> = ({ isOpen, onClose, onSubmit }) => {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [isSigner, setIsSigner] = useState(true);
  const [isAdminRole, setIsAdminRole] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!username.trim()) {
      setError('Vui lòng nhập tên đăng nhập.');
      return;
    }
    if (!displayName.trim()) {
      setError('Vui lòng nhập họ và tên hiển thị.');
      return;
    }
    if (!isSigner && !isAdminRole) {
      setError('Vui lòng chọn ít nhất một vai trò (Signer hoặc Admin).');
      return;
    }
    if (!isValidPassword(initialPassword)) { setError(PASSWORD_POLICY_MESSAGE); return; }
    if (!e.currentTarget.checkValidity()) { setError('Vui lòng kiểm tra email và các trường thông tin.'); return; }

    const roles: AppRole[] = [];
    if (isSigner) roles.push('Signer');
    if (isAdminRole) roles.push('Admin');

    try {
      setIsSubmitting(true);
      await onSubmit({
        username: username.trim(),
        displayName: displayName.trim(),
        email: email.trim(),
        department: department.trim(),
        roles,
        initialPassword,
      });
      setSaved(true);
      setInitialPassword('');
    } catch (err: any) {
      setError(err.message || 'Không thể tạo người dùng.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Tạo người dùng mới (Local Account)">
      <form onSubmit={handleSubmit} noValidate>
        <FeedbackModal message={error} onClose={() => setError(null)} />

        <div className="form-group">
          <label className="form-label">Tên đăng nhập (Username) *</label>
          <input
            type="text"
            className="form-control"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Ví dụ: nmanh"
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label">Họ và tên hiển thị *</label>
          <input
            type="text"
            className="form-control"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Ví dụ: Nguyễn Minh Anh"
            required
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div className="form-group">
            <label className="form-label">Email công ty (Tùy chọn)</label>
            <input
              type="email"
              className="form-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nmanh@example.com"
            />
          </div>
          <div className="form-group">
            <label className="form-label">Phòng ban (Tùy chọn)</label>
            <input
              type="text"
              className="form-control"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Phòng Kế Toán"
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Vai trò ứng dụng</label>
          <div style={{ display: 'flex', gap: '16px', marginTop: '4px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isSigner}
                onChange={(e) => setIsSigner(e.target.checked)}
              />
              Signer (Người ký)
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isAdminRole}
                onChange={(e) => setIsAdminRole(e.target.checked)}
              />
              Admin (Quản trị)
            </label>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Mật khẩu ban đầu</label>
          <input
            type="password"
            className="form-control"
            value={initialPassword}
            onChange={(e) => setInitialPassword(e.target.value)}
            minLength={8}
            autoComplete="new-password"
            required
          />
          <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            Tối thiểu 8 ký tự, có chữ và số. Yêu cầu đổi mật khẩu ở lần đăng nhập đầu tiên.
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>
          <button type="submit" className="btn btn-primary" disabled={isSubmitting || saved}>
            {isSubmitting ? 'Đang tạo…' : saved ? 'Đã tạo — nhấn X để đóng' : 'Tạo người dùng'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
