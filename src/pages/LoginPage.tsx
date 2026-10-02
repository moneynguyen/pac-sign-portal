import React, { useState } from 'react';
import type { UserProfile } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { Alert } from '../components/common/Alert';
import { FeedbackModal } from '../components/common/FeedbackModal';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../../server/src/shared/passwordPolicy';
import { Lock, User, KeyRound, ArrowRight } from 'lucide-react';

interface LoginPageProps {
  onLoginSuccess: (user: UserProfile) => void;
  onNavigateAdminLogin: () => void;
  initialPendingUser?: UserProfile;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginSuccess, onNavigateAdminLogin, initialPendingUser }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // First-time password change state
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(initialPendingUser || null);
  const [oldPasswordInput, setOldPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const result = await apiPortalService.login(username, password);
      if ('mfaRequired' in result) {
        setMfaChallenge(result.challengeId);
        return;
      }
      const { user } = result;
      if (user.mustChangePassword) {
        setPendingUser(user);
        setOldPasswordInput(password);
      } else {
        onLoginSuccess(user);
      }
    } catch (err: any) {
      setError(err.message || 'Đăng nhập thất bại.');
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const user = await apiPortalService.verifyMfaLogin(mfaChallenge!, mfaCode);
      if (user.mustChangePassword) {
        setPendingUser(user);
        setOldPasswordInput(password);
        setMfaChallenge(null);
      } else onLoginSuccess(user);
    } catch (err: any) {
      setError(err.message || 'Mã xác thực không hợp lệ.');
    }
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPasswordInput !== confirmPasswordInput) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }
    if (!isValidPassword(newPasswordInput)) { setError(PASSWORD_POLICY_MESSAGE); return; }

    try {
      await apiPortalService.changePassword(pendingUser!.id, oldPasswordInput, newPasswordInput);
      const updatedUser = await apiPortalService.getCurrentUser();
      if (updatedUser) {
        onLoginSuccess(updatedUser);
      }
    } catch (err: any) {
      setError(err.message || 'Không thể đổi mật khẩu.');
    }
  };

  return (
    <div style={{ minHeight: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="card" style={{ width: '100%', maxWidth: '440px', padding: '32px' }}>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '14px',
              background: 'var(--color-primary)',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '24px',
              marginBottom: '12px',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            PAC
          </div>
          <h2 style={{ fontSize: '22px', color: 'var(--color-primary)' }}>Đăng nhập Người dùng</h2>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '13px', marginTop: '4px' }}>
            Đăng nhập bằng tài khoản Local hoặc tài khoản AD đã đồng bộ
          </p>
        </div>

        <FeedbackModal message={error} onClose={() => setError(null)} title="Không thể đăng nhập / xác thực" />

        {!pendingUser && mfaChallenge ? (
          <form onSubmit={handleMfaSubmit}>
            <Alert type="info" title="Xác minh hai bước" message="Nhập mã 6 số từ ứng dụng xác thực, hoặc dùng recovery code." />
            <div className="form-group">
              <label className="form-label">Mã TOTP / recovery code</label>
              <input autoFocus className="form-control" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} autoComplete="one-time-code" required />
            </div>
            <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '12px' }}>Xác minh & đăng nhập</button>
          </form>
        ) : !pendingUser ? (
          <form onSubmit={handleLoginSubmit} noValidate>
            <div className="form-group">
              <label className="form-label">Tên đăng nhập (Username)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  autoComplete="username"
                  className="form-control"
                  style={{ paddingLeft: '36px' }}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ví dụ: nmanh"
                  required
                />
                <User size={18} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--color-text-light)' }} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Mật khẩu</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="password"
                  autoComplete="current-password"
                  className="form-control"
                  style={{ paddingLeft: '36px' }}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu..."
                  required
                />
                <Lock size={18} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--color-text-light)' }} />
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '12px' }}>
              Đăng nhập <ArrowRight size={18} />
            </button>

            <div style={{ textAlign: 'center', marginTop: '20px', fontSize: '13px' }}>
              Bạn là Quản trị viên?{' '}
              <button
                type="button"
                onClick={onNavigateAdminLogin}
                style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
              >
                Đăng nhập Admin
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleChangePasswordSubmit} noValidate>
            <Alert
              type="warning"
              title="Bắt buộc đổi mật khẩu lần đầu"
              message={`Tài khoản ${pendingUser.displayName} cần được thay đổi mật khẩu trước khi tiếp tục sử dụng portal.`}
            />

            <div className="form-group">
              <label className="form-label">Mật khẩu hiện tại</label>
              <input type="password" className="form-control" value={oldPasswordInput} onChange={(e) => setOldPasswordInput(e.target.value)} required />
            </div>

            <div className="form-group">
              <label className="form-label">Mật khẩu mới</label>
              <input type="password" autoComplete="new-password" className="form-control" value={newPasswordInput} onChange={(e) => setNewPasswordInput(e.target.value)} required minLength={8} placeholder="Tối thiểu 8 ký tự, có chữ và số" />
            </div>

            <div className="form-group">
              <label className="form-label">Xác nhận mật khẩu mới</label>
              <input type="password" autoComplete="new-password" className="form-control" value={confirmPasswordInput} onChange={(e) => setConfirmPasswordInput(e.target.value)} required minLength={8} placeholder="Nhập lại mật khẩu mới..." />
            </div>

            <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '12px' }}>
              <KeyRound size={18} /> Cập nhật mật khẩu & Vào hệ thống
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
