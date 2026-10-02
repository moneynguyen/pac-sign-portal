import React, { useState, useEffect } from 'react';
import type { CertificateSummary, UserProfile } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { UserModal } from '../components/admin/UserModal';
import { PasswordResetModal } from '../components/admin/PasswordResetModal';
import { ImageCropModal } from '../components/admin/ImageCropModal';
import { CertificateModal } from '../components/admin/CertificateModal';
import { FeedbackModal } from '../components/common/FeedbackModal';
import { Modal } from '../components/common/Modal';
import { Users, UserPlus, Image, ShieldCheck, Lock, Unlock, KeyRound, Search, HelpCircle, RotateCcw } from 'lucide-react';

interface AdminUsersPageProps {
  currentUser: UserProfile;
}

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ currentUser }) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [certificates, setCertificates] = useState<Record<string, CertificateSummary | null>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [alertMessage, setAlertMessage] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Active Modals state
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [selectedUserForResetPass, setSelectedUserForResetPass] = useState<UserProfile | null>(null);
  const [selectedUserForCrop, setSelectedUserForCrop] = useState<UserProfile | null>(null);
  const [selectedUserForCert, setSelectedUserForCert] = useState<UserProfile | null>(null);
  const [mfaAction, setMfaAction] = useState<{ user: UserProfile; enabled: boolean | null } | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaDone, setMfaDone] = useState(false);

  const refreshData = async () => {
    try {
      const nextUsers = await apiPortalService.getUsers();
      const certEntries = await Promise.all(nextUsers.map(async (user) => [user.id, await apiPortalService.getCertificate(user.id)] as const));
      setUsers(nextUsers);
      setCertificates(Object.fromEntries(certEntries));
    } catch (err: any) {
      setAlertMessage({ type: 'error', msg: err.message || 'Không thể nạp dữ liệu quản trị.' });
    }
  };

  useEffect(() => {
    void Promise.resolve().then(refreshData);
  }, []);

  const handleCreateUser = async (data: any) => {
      await apiPortalService.createUser(data);
      setAlertMessage({ type: 'success', msg: `Đã tạo tài khoản "${data.username}" thành công.` });
      await refreshData();
  };

  const handleResetPassword = async (userId: string, tempPass: string) => {
      await apiPortalService.resetPassword(userId, tempPass);
      setAlertMessage({ type: 'success', msg: 'Đã đặt lại mật khẩu tạm thời thành công.' });
      await refreshData();
  };

  const handleSaveAvatar = async (userId: string, croppedBase64: string) => {
      await apiPortalService.updateUserAvatar(userId, croppedBase64);
      setAlertMessage({ type: 'success', msg: 'Đã lưu mẫu ảnh chữ ký 4:3 thành công.' });
      await refreshData();
  };

  const handleImportCert = async (userId: string, pfxFile: File, password: string) => {
      const certData = await apiPortalService.importCertificate(userId, pfxFile, password);
      setAlertMessage({ type: 'success', msg: `Đã gắn chứng thư PFX SN: ${certData.serial} thành công.` });
      await refreshData();
  };

  const handleToggleLock = async (userId: string) => {
    try {
      const isLocked = await apiPortalService.toggleLockUser(userId);
      setAlertMessage({ type: 'success', msg: `Đã ${isLocked ? 'khóa' : 'mở khóa'} tài khoản.` });
      refreshData();
    } catch (err: any) {
      setAlertMessage({ type: 'error', msg: err.message });
    }
  };

  const handleMfaAction = async () => {
    if (!mfaAction) return;
    const { user, enabled } = mfaAction;
    setMfaBusy(true);
    try {
      if (enabled === null) await apiPortalService.resetUserMfa(user.id);
      else await apiPortalService.setUserMfa(user.id, enabled);
      setMfaDone(true);
      setAlertMessage({ type: 'success', msg: enabled === null ? `Đã đặt lại MFA cho ${user.username}.` : `Đã ${enabled ? 'bật' : 'tắt'} MFA cho ${user.username}.` });
      if (user.id !== currentUser.id) await refreshData();
    } catch (err: any) {
      setAlertMessage({ type: 'error', msg: err.message || 'Không thể cập nhật MFA.' });
    } finally { setMfaBusy(false); }
  };

  const handleToggleEnableSigning = async (userId: string, currentState: boolean) => {
    try {
      await apiPortalService.toggleSigningEnabled(userId, !currentState);
      setAlertMessage({ type: 'success', msg: `Đã ${!currentState ? 'bật' : 'tắt'} quyền ký số.` });
      refreshData();
    } catch (err: any) {
      setAlertMessage({ type: 'error', msg: err.message });
    }
  };

  const getEnableCheckReason = (user: UserProfile): { canEnable: boolean; reason: string } => {
    if (!user.roles.includes('Signer')) {
      return { canEnable: false, reason: 'Tài khoản chưa có vai trò Signer' };
    }
    if (!user.hasCroppedAvatar || !user.avatarUrl) {
      return { canEnable: false, reason: 'Chưa có mẫu ảnh chữ ký 4:3 được cắt' };
    }
    const cert = certificates[user.id];
    if (!cert) {
      return { canEnable: false, reason: 'Chưa được gắn chứng thư PFX' };
    }
    if (!cert.hasPrivateKey) {
      return { canEnable: false, reason: 'Chứng thư PFX thiếu Private Key' };
    }
    if (!cert.readyForSigning) {
      return { canEnable: false, reason: 'Chưa lưu đủ tệp PFX và mật khẩu chứng thư' };
    }
    if (cert.status !== 'valid' && cert.status !== 'expiring') {
      return { canEnable: false, reason: `Chứng thư đang ở trạng thái ${cert.status.toUpperCase()}` };
    }
    return { canEnable: true, reason: 'Đủ điều kiện bật Enable ký' };
  };

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.department.toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (filterStatus === 'READY') return u.signingEnabled;
    if (filterStatus === 'DISABLED') return !u.signingEnabled;
    if (filterStatus === 'LOCKED') return u.isLocked;
    if (filterStatus === 'NO_AVATAR') return !u.hasCroppedAvatar;
    if (filterStatus === 'NO_CERT') return !certificates[u.id];

    return true;
  });

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '24px', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Users size={28} /> Quản lý Người dùng & Cấp quyền Ký số
          </h1>
          <p style={{ color: 'var(--color-text-muted)', fontSize: '14px' }}>
            Quản lý tài khoản local, cắt ảnh chữ ký 4:3, chứng thư PFX và phân quyền ký.
          </p>
        </div>

        <button onClick={() => setIsUserModalOpen(true)} className="btn btn-primary btn-lg">
          <UserPlus size={18} /> Tạo người dùng mới
        </button>
      </div>

      <FeedbackModal type={alertMessage?.type} message={alertMessage?.msg || null} onClose={() => setAlertMessage(null)} />

      {/* Filter Toolbar */}
      <div className="card" style={{ marginBottom: '20px', padding: '16px', display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: '260px' }}>
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '36px' }}
            placeholder="Tìm theo username, tên hiển thị, phòng ban..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <Search size={18} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--color-text-light)' }} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>Lọc trạng thái:</span>
          <select
            className="form-control"
            style={{ width: '200px' }}
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="ALL">Tất cả người dùng</option>
            <option value="READY">Sẵn sàng ký (Enabled)</option>
            <option value="DISABLED">Chưa được Enable ký</option>
            <option value="NO_AVATAR">Chưa có ảnh 4:3</option>
            <option value="NO_CERT">Chưa có PFX</option>
            <option value="LOCKED">Đã bị khóa</option>
          </select>
        </div>
      </div>

      {/* Users Table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>Người dùng / xác thực</th>
              <th>Vai trò</th>
              <th>MFA / TOTP</th>
              <th>Ảnh chữ ký 4:3</th>
              <th>Chứng thư PFX</th>
              <th>Bật / Tắt Ký</th>
              <th>Trạng thái TK</th>
              <th style={{ textAlign: 'right' }}>Thao tác Admin</th>
            </tr>
          </thead>
          <tbody>
            {filteredUsers.map((u) => {
              const cert = certificates[u.id];
              const { canEnable, reason } = getEnableCheckReason(u);

              return (
                <tr key={u.id}>
                  <td>
                    <div style={{ fontWeight: 600, color: 'var(--color-text-main)' }}>{u.displayName}</div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                      Username: <code style={{ background: '#F1F5F9', padding: '1px 4px', borderRadius: '4px' }}>{u.username}</code> | {u.department || 'N/A'}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 5 }}>
                      <span className="badge badge-neutral" style={{ fontSize: 10 }}>{u.authSource === 'ldap' ? 'LDAP / AD' : 'Local'}</span>
                      {u.authSource === 'ldap' && u.directoryEnabled === false && <span className="badge badge-danger" style={{ fontSize: 10 }}>Đã tắt trong AD</span>}
                    </div>
                  </td>

                  <td>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                      {u.roles.map((role) => (
                        <span key={role} className="badge badge-neutral" style={{ fontSize: '11px' }}>
                          {role}
                        </span>
                      ))}
                    </div>
                  </td>

                  <td>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input type="checkbox" aria-label={`Bật MFA cho ${u.username}`} checked={Boolean(u.mfaRequired || u.mfaEnabled)}
                        onChange={(event) => { setMfaDone(false); setMfaAction({ user: u, enabled: event.target.checked }); }} />
                      {u.mfaEnabled ? 'Đã bật' : u.mfaRequired ? 'Chờ thiết lập TOTP' : 'Tắt'}
                    </label>
                  </td>
                  <td>
                    {u.hasCroppedAvatar ? (
                      <button
                        onClick={() => setSelectedUserForCrop(u)}
                        className="btn btn-secondary btn-sm"
                        style={{ gap: '4px', border: '1px solid #A7F3D0', color: '#065F46', background: '#ECFDF5' }}
                      >
                        <Image size={14} /> Đã cắt 4:3 (Xem)
                      </button>
                    ) : (
                      <button onClick={() => setSelectedUserForCrop(u)} className="btn btn-secondary btn-sm" style={{ color: 'var(--color-warning-text)' }}>
                        <Image size={14} /> Cần cắt ảnh
                      </button>
                    )}
                  </td>

                  <td>
                    {cert ? (
                      <div>
                        {cert.status === 'valid' && (
                          <span className="badge badge-success" title={cert.subject}>
                            SN: {cert.serial} (Hợp lệ)
                          </span>
                        )}
                        {cert.status === 'expiring' && (
                          <span className="badge badge-warning" title={cert.subject}>
                            SN: {cert.serial} (Sắp hết hạn)
                          </span>
                        )}
                        {cert.status === 'expired' && (
                          <span className="badge badge-danger" title={cert.subject}>
                            SN: {cert.serial} (Hết hạn)
                          </span>
                        )}
                        {cert.status === 'not_yet_valid' && (
                          <span className="badge badge-warning" title={cert.subject}>
                            SN: {cert.serial} (Chưa tới ngày hiệu lực)
                          </span>
                        )}
                        {cert.status === 'identity_mismatch' && (
                          <span className="badge badge-danger" title={cert.subject}>
                            SN: {cert.serial} (CN không khớp người dùng)
                          </span>
                        )}
                        {(cert.status === 'revoked' || cert.status === 'invalid') && (
                          <span className="badge badge-danger" title={cert.subject}>
                            SN: {cert.serial} ({cert.status === 'revoked' ? 'Đã thu hồi' : 'Không thể kiểm tra PFX'})
                          </span>
                        )}
                      </div>
                    ) : (
                      <button onClick={() => setSelectedUserForCert(u)} className="btn btn-secondary btn-sm" style={{ color: 'var(--color-danger-text)' }}>
                        <ShieldCheck size={14} /> Nhập PFX
                      </button>
                    )}
                  </td>

                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <input
                        type="checkbox"
                        checked={u.signingEnabled}
                        disabled={!canEnable && !u.signingEnabled}
                        onChange={() => handleToggleEnableSigning(u.id, u.signingEnabled)}
                        style={{ width: '18px', height: '18px', cursor: canEnable || u.signingEnabled ? 'pointer' : 'not-allowed' }}
                      />
                      <span style={{ fontSize: '12px', fontWeight: 600, color: u.signingEnabled ? 'var(--color-primary)' : 'var(--color-text-muted)' }}>
                        {u.signingEnabled ? 'Enabled' : 'Disabled'}
                      </span>
                      {!canEnable && !u.signingEnabled && (
                        <span title={`Không thể bật: ${reason}`} style={{ color: 'var(--color-warning-text)', cursor: 'help' }}>
                          <HelpCircle size={14} />
                        </span>
                      )}
                    </div>
                  </td>

                  <td>
                    {u.isLocked ? (
                      <span className="badge badge-danger">
                        <Lock size={12} /> Đã khóa
                      </span>
                    ) : (
                      <span className="badge badge-success">
                        <Unlock size={12} /> Hoạt động
                      </span>
                    )}
                  </td>

                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: '6px' }}>
                      <button
                        onClick={() => setSelectedUserForCrop(u)}
                        className="btn btn-secondary btn-sm"
                        title="Cắt ảnh chữ ký tỷ lệ 4:3"
                      >
                        <Image size={14} />
                      </button>

                      <button
                        onClick={() => setSelectedUserForCert(u)}
                        className="btn btn-secondary btn-sm"
                        title="Thiết lập chứng thư PFX"
                      >
                        <ShieldCheck size={14} />
                      </button>

                      <button
                        onClick={() => setSelectedUserForResetPass(u)}
                        className="btn btn-secondary btn-sm"
                        title="Đặt lại mật khẩu"
                      >
                        <KeyRound size={14} />
                      </button>

                      <button
                        onClick={() => handleToggleLock(u.id)}
                        className={`btn btn-sm ${u.isLocked ? 'btn-danger' : 'btn-secondary'}`}
                        title={u.isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                      >
                        {u.isLocked ? <Unlock size={14} /> : <Lock size={14} />}
                      </button>

                      {u.mfaEnabled && <button
                        onClick={() => { setMfaDone(false); setMfaAction({ user: u, enabled: null }); }}
                        className="btn btn-secondary btn-sm"
                        title={`Đặt lại MFA cho ${u.username}`}
                        aria-label={`Đặt lại MFA cho ${u.username}`}
                      ><RotateCcw size={14} /></button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Modals */}
      <Modal isOpen={Boolean(mfaAction)} title={mfaAction?.enabled === null ? 'Đặt lại MFA' : `${mfaAction?.enabled ? 'Bật' : 'Tắt'} MFA cho ${mfaAction?.user.username || ''}`}
        onClose={() => {
          const reloadSession = mfaDone && mfaAction?.user.id === currentUser.id;
          setMfaAction(null);
          if (reloadSession) window.location.reload();
        }}>
        <p>{mfaAction?.enabled === null ? 'Xóa TOTP, mã khôi phục và QR đang chờ xác nhận. Tài khoản sẽ bắt buộc thiết lập lại bằng QR mới khi đăng nhập.'
          : mfaAction?.enabled ? 'Chỉ áp dụng cho tài khoản này. Nếu chưa có TOTP, người dùng sẽ phải thiết lập sau khi đăng nhập trước khi sử dụng portal.'
          : 'Tắt MFA và xóa TOTP, recovery codes, các yêu cầu xác thực của tài khoản này.'}</p>
        <button type="button" className="btn btn-primary" onClick={handleMfaAction} disabled={mfaBusy || mfaDone} style={{ marginTop: 16 }}>
          {mfaBusy ? 'Đang cập nhật…' : mfaDone ? 'Đã cập nhật — nhấn X để đóng' : 'Xác nhận'}
        </button>
      </Modal>
      {isUserModalOpen && (
        <UserModal isOpen onClose={() => setIsUserModalOpen(false)} onSubmit={handleCreateUser} />
      )}

      {selectedUserForResetPass && (
        <PasswordResetModal
          isOpen
          user={selectedUserForResetPass}
          onClose={() => setSelectedUserForResetPass(null)}
          onSubmit={handleResetPassword}
        />
      )}

      {selectedUserForCrop && (
        <ImageCropModal
          isOpen
          user={selectedUserForCrop}
          onClose={() => setSelectedUserForCrop(null)}
          onSaveAvatar={handleSaveAvatar}
        />
      )}

      {selectedUserForCert && (
        <CertificateModal
          isOpen
          user={selectedUserForCert}
          onClose={() => setSelectedUserForCert(null)}
          onImportCert={handleImportCert}
        />
      )}
    </div>
  );
};
