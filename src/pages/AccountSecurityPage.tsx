import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { FeedbackModal } from '../components/common/FeedbackModal';
import { apiPortalService } from '../services/apiPortalService';
import { isValidPassword, PASSWORD_POLICY_MESSAGE } from '../../server/src/shared/passwordPolicy';
import type { MfaStatus } from '../types/portal';
import type { UserProfile } from '../types/portal';
import { ImageCropModal } from '../components/admin/ImageCropModal';

export const AccountSecurityPage: React.FC<{ authSource?: string; currentUser?: UserProfile; onUserUpdated?: (user: UserProfile) => void }> = ({ authSource, currentUser, onUserUpdated }) => {
  const [cropOpen, setCropOpen] = useState(false);
  const canUpdateImage = Boolean(currentUser?.roles.includes('Signer') && currentUser.signingEnabled && currentUser.hasCroppedAvatar && currentUser.avatarUrl && !currentUser.isLocked);
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  useEffect(() => {
    void apiPortalService.getMfaStatus().then(setStatus).catch(() => setNotice({ type: 'error', message: 'Không tải được trạng thái MFA.' }));
  }, []);
  const change = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isValidPassword(newPassword)) { setNotice({ type: 'error', message: PASSWORD_POLICY_MESSAGE }); return; }
    if (newPassword !== confirmation) { setNotice({ type: 'error', message: 'Mật khẩu xác nhận không khớp.' }); return; }
    setBusy(true);
    try {
      await apiPortalService.changePassword('', oldPassword, newPassword);
      setOldPassword(''); setNewPassword(''); setConfirmation('');
      setNotice({ type: 'success', message: 'Đổi mật khẩu thành công.' });
    } catch (e) { setNotice({ type: 'error', message: e instanceof Error ? e.message : 'Không thể đổi mật khẩu.' }); }
    finally { setBusy(false); }
  };
  return <div style={{ maxWidth: 680, margin: '0 auto', padding: 24 }}>
    <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--color-primary)' }}><ShieldCheck size={26} /> Bảo mật tài khoản</h1>
    <FeedbackModal type={notice?.type} message={notice?.message || null} onClose={() => setNotice(null)} />
    {currentUser?.roles.includes('Signer') && <section className="card" style={{ padding: 24, marginTop: 20 }}>
      <h2 style={{ fontSize: 18 }}>Ảnh chữ ký của tôi</h2>
      <p style={{ margin: '12px 0' }}>Bạn có thể thay ảnh sau khi Admin đã thiết lập ảnh, chứng thư và bật quyền ký. Ảnh mới áp dụng ngay cho các lần ký tiếp theo; PDF đã ký không thay đổi. Chứng thư PFX vẫn do Admin quản lý.</p>
      {currentUser.avatarUrl && <img src={currentUser.avatarUrl} alt="Ảnh chữ ký hiện tại" style={{ width: '100%', maxWidth: 240, aspectRatio: '4/3', objectFit: 'contain', display: 'block', marginBottom: 16 }} />}
      {!canUpdateImage && <p style={{ marginBottom: 12 }}>Tài khoản chưa đủ điều kiện cập nhật ảnh. Vui lòng liên hệ Admin.</p>}
      <button className="btn btn-primary" type="button" disabled={!canUpdateImage} onClick={() => setCropOpen(true)}>Cập nhật ảnh chữ ký</button>
      {cropOpen && <ImageCropModal isOpen user={currentUser} onClose={() => setCropOpen(false)} onSaveAvatar={async (_id, avatarUrl) => {
        await apiPortalService.updateMyAvatar(avatarUrl);
        onUserUpdated?.({ ...currentUser, avatarUrl, hasCroppedAvatar: true });
      }} />}
    </section>}
    <section className="card" style={{ padding: 24, marginTop: 20 }}>
      <h2 style={{ fontSize: 18 }}>Ứng dụng xác thực TOTP</h2>
      <p style={{ margin: '12px 0' }}>{status ? `Trạng thái: ${status.enrolled ? 'Đã thiết lập' : status.required ? 'Cần thiết lập khi đăng nhập' : 'Admin chưa bật MFA'}` : 'Đang tải trạng thái…'}</p>
      <p>Admin quản lý bật/tắt MFA và reset TOTP. Nếu đổi điện thoại hoặc mất ứng dụng xác thực, hãy liên hệ Admin để reset; lần đăng nhập sau sẽ hiện QR mới.</p>
    </section>
    {authSource !== 'ldap' && <form className="card" onSubmit={change} style={{ padding: 24, marginTop: 20 }}>
      <h2 style={{ fontSize: 18 }}>Đổi mật khẩu tài khoản local</h2>
      <p style={{ fontSize: 13, margin: '12px 0' }}>Tối thiểu 8 ký tự, có chữ và số. Tài khoản AD đổi mật khẩu trong hệ thống AD.</p>
      <label className="form-group" style={{ display: 'block' }}><span className="form-label">Mật khẩu hiện tại</span><input type="password" autoComplete="current-password" className="form-control" value={oldPassword} onChange={e => setOldPassword(e.target.value)} required /></label>
      <label className="form-group" style={{ display: 'block' }}><span className="form-label">Mật khẩu mới</span><input type="password" autoComplete="new-password" className="form-control" value={newPassword} onChange={e => setNewPassword(e.target.value)} required /></label>
      <label className="form-group" style={{ display: 'block' }}><span className="form-label">Nhập lại mật khẩu mới</span><input type="password" autoComplete="new-password" className="form-control" value={confirmation} onChange={e => setConfirmation(e.target.value)} required /></label>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang đổi…' : 'Đổi mật khẩu'}</button>
    </form>}
  </div>;
};
