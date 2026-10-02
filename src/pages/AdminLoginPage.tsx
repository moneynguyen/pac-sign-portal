import React, { useState } from 'react';
import type { UserProfile } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { Alert } from '../components/common/Alert';
import { FeedbackModal } from '../components/common/FeedbackModal';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../../server/src/shared/passwordPolicy';
import { ShieldCheck, Lock, User, ArrowRight, KeyRound } from 'lucide-react';

interface AdminLoginPageProps {
  onLoginSuccess: (user: UserProfile) => void;
  onNavigateUserLogin: () => void;
}

export const AdminLoginPage: React.FC<AdminLoginPageProps> = ({ onLoginSuccess, onNavigateUserLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mfaChallenge, setMfaChallenge] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [pendingUser, setPendingUser] = useState<UserProfile | null>(null);
  const [oldPasswordInput, setOldPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    try {
      const result = await apiPortalService.login(username, password);
      if ('mfaRequired' in result) {
        setMfaChallenge(result.challengeId);
        return;
      }
      const { user } = result;
      if (!user.roles.includes('Admin')) {
        await apiPortalService.logout();
        setError('Tài khoản này không có quyền Quản trị viên (Admin).');
        return;
      }
      if (user.mustChangePassword) {
        setPendingUser(user);
        setOldPasswordInput(password);
        return;
      }
      onLoginSuccess(user);
    } catch (err: any) {
      setError(err.message || 'Đăng nhập Admin thất bại.');
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const user = await apiPortalService.verifyMfaLogin(mfaChallenge!, mfaCode);
      if (!user.roles.includes('Admin')) {
        await apiPortalService.logout();
        setError('Tài khoản này không có quyền Quản trị viên (Admin).');
        return;
      }
      if (user.mustChangePassword) {
        setPendingUser(user);
        setOldPasswordInput(password);
        setMfaChallenge(null);
        return;
      }
      onLoginSuccess(user);
    } catch (err: any) {
      setError(err.message || 'Mã xác thực MFA không hợp lệ.');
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
      if (!updatedUser?.roles.includes('Admin')) {
        throw new Error('Không thể khôi phục phiên Admin sau khi đổi mật khẩu.');
      }
      onLoginSuccess(updatedUser);
    } catch (err: any) {
      setError(err.message || 'Không thể đổi mật khẩu.');
    }
  };

  return (
    <div style={{ minHeight: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="card" style={{ width: '100%', maxWidth: '440px', padding: '32px', borderTop: '4px solid var(--color-primary)' }}>
        <div style={{ textAlign: 'center', marginBottom: '24px' }}>
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '12px',
            }}
          >
            <ShieldCheck size={32} />
          </div>
          <h2 style={{ fontSize: '22px', color: 'var(--color-primary)' }}>Đăng nhập Quản Trị Viên</h2>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '13px', marginTop: '4px' }}>
            Khu vực dành riêng cho Admin quản lý User, Ảnh chữ ký & Chứng thư PFX
          </p>
        </div>

        <FeedbackModal message={error} onClose={() => setError(null)} title="Không thể đăng nhập / xác thực" />

        {!pendingUser && mfaChallenge ? <form onSubmit={handleMfaSubmit}>
          <Alert type="info" title="Xác minh hai bước" message="Nhập mã 6 số từ ứng dụng xác thực, hoặc dùng recovery code." />
          <div className="form-group">
            <label className="form-label">Mã TOTP / recovery code</label>
            <input autoFocus className="form-control" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} autoComplete="one-time-code" required />
          </div>
          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '12px' }}>Xác minh & đăng nhập quản trị</button>
        </form> : !pendingUser ? <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Tên đăng nhập Admin</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                autoComplete="username"
                className="form-control"
                style={{ paddingLeft: '36px' }}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                required
              />
              <User size={18} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--color-text-light)' }} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Mật khẩu Admin</label>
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
            Đăng nhập Quản trị <ArrowRight size={18} />
          </button>

          <div style={{ textAlign: 'center', marginTop: '20px', fontSize: '13px' }}>
            Quay lại{' '}
            <button
              type="button"
              onClick={onNavigateUserLogin}
              style={{ background: 'none', border: 'none', color: 'var(--color-primary)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
            >
              Cổng đăng nhập User
            </button>
          </div>
        </form> : <form onSubmit={handleChangePasswordSubmit} noValidate>
          <Alert
            type="warning"
            title="Bắt buộc đổi mật khẩu Admin"
            message={`Tài khoản ${pendingUser.displayName} đang dùng mật khẩu tạm thời. Hãy đổi mật khẩu trước khi quản trị hệ thống.`}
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
            <input type="password" autoComplete="new-password" className="form-control" value={confirmPasswordInput} onChange={(e) => setConfirmPasswordInput(e.target.value)} required minLength={8} />
          </div>
          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: '12px' }}>
            <KeyRound size={18} /> Đổi mật khẩu & Vào quản trị
          </button>
        </form>}
      </div>
    </div>
  );
};
