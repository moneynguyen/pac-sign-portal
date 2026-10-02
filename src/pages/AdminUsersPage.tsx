import React, { useState, useEffect } from 'react';
import type { CertificateSummary, UserProfile } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { UserModal } from '../components/admin/UserModal';
import { PasswordResetModal } from '../components/admin/PasswordResetModal';
import { ImageCropModal } from '../components/admin/ImageCropModal';
import { CertificateModal } from '../components/admin/CertificateModal';
import { FeedbackModal } from '../components/common/FeedbackModal';
import { Modal } from '../components/common/Modal';
import { SignatureStamp } from '../components/sign/SignatureStamp';
import { filterUsersBySource, sortAdminUsers, type UserSourceFilter, type UserSortKey, type SortDirection } from '../features/admin/userSourceFilter';
import { UserPlus, Image, ShieldCheck, Lock, Unlock, KeyRound, Search, RotateCcw, Trash2 } from 'lucide-react';

interface AdminUsersPageProps {
  currentUser: UserProfile;
}

export const AdminUsersPage: React.FC<AdminUsersPageProps> = ({ currentUser }) => {
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [certificates, setCertificates] = useState<Record<string, CertificateSummary | null>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterSource, setFilterSource] = useState<UserSourceFilter>('ALL');
  const [sortKey, setSortKey] = useState<UserSortKey>('displayName');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const changeSort = (key: UserSortKey) => { setSortKey(key); setSortDirection(key === sortKey && sortDirection === 'asc' ? 'desc' : 'asc'); };
  const [roleAction, setRoleAction] = useState<{ user: UserProfile; enabled: boolean } | null>(null);
  const [roleBusy, setRoleBusy] = useState(false);
  const [roleDone, setRoleDone] = useState(false);
  const [alertMessage, setAlertMessage] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Active Modals state
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [selectedUserForResetPass, setSelectedUserForResetPass] = useState<UserProfile | null>(null);
  const [selectedUserForCrop, setSelectedUserForCrop] = useState<UserProfile | null>(null);
  const [selectedUserForCert, setSelectedUserForCert] = useState<UserProfile | null>(null);
  const [mfaAction, setMfaAction] = useState<{ user: UserProfile; enabled: boolean | null } | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaDone, setMfaDone] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteDone, setDeleteDone] = useState(false);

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

  const handleDeleteUser = async () => {
    if (!deleteTarget || deleteBusy || deleteDone || deleteConfirmation !== deleteTarget.username) return;
    setDeleteBusy(true);
    try {
      await apiPortalService.deleteUser(deleteTarget.id, deleteConfirmation);
      setDeleteDone(true);
      setDetailUserId(null);
      setUsers(previous => previous.filter(user => user.id !== deleteTarget.id));
      setCertificates(previous => {
        const remaining = { ...previous };
        delete remaining[deleteTarget.id];
        return remaining;
      });
      await refreshData();
    } catch (error) {
      setAlertMessage({ type: 'error', msg: error instanceof Error ? error.message : 'Không thể xóa tài khoản.' });
    } finally { setDeleteBusy(false); }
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

  const handleSignerRole = async () => {
    if (!roleAction || roleBusy || roleDone) return;
    setRoleBusy(true);
    try {
      await apiPortalService.setSignerRole(roleAction.user.id, roleAction.enabled);
      setRoleDone(true);
      setUsers(previous => previous.map(user => user.id !== roleAction.user.id ? user : {
        ...user,
        roles: roleAction.enabled ? [...new Set([...user.roles, 'Signer' as const])] : user.roles.filter(role => role !== 'Signer'),
        signingEnabled: roleAction.enabled ? user.signingEnabled : false,
      }));
      await refreshData();
    } catch (error) {
      setAlertMessage({ type: 'error', msg: error instanceof Error ? error.message : 'Không thể cập nhật vai trò Người ký.' });
    } finally { setRoleBusy(false); }
  };

  const getEnableCheckReason = (user: UserProfile): { canEnable: boolean; reason: string } => {
    if (!user.roles.includes('Signer')) {
      return { canEnable: false, reason: 'Chưa có vai trò Người ký. Cấp vai trò bên dưới trước khi bật quyền ký.' };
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

  const filteredUsers = filterUsersBySource(users, filterSource).filter((u) => {
    const matchesSearch =
      u.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.department || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (u.email || '').toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (filterStatus === 'READY') return u.signingEnabled;
    if (filterStatus === 'DISABLED') return !u.signingEnabled;
    if (filterStatus === 'LOCKED') return u.isLocked;
    if (filterStatus === 'NO_AVATAR') return !u.hasCroppedAvatar;
    if (filterStatus === 'NO_CERT') return !certificates[u.id];

    return true;
  });
  const sortedUsers = sortAdminUsers(filteredUsers, sortKey, sortDirection);

  const detailUser = users.find(user => user.id === detailUserId);
  const detailCert = detailUser ? certificates[detailUser.id] : null;
  const certLabels: Record<string, string> = { valid: 'Hợp lệ', expiring: 'Sắp hết hạn', expired: 'Hết hạn', not_yet_valid: 'Chưa có hiệu lực', identity_mismatch: 'Không khớp danh tính', revoked: 'Đã thu hồi', invalid: 'Không hợp lệ', missing: 'Chưa có PFX' };
  return (
    <div className="admin-users-page">
      <div className="page-heading">
        <div><span className="eyebrow">QUẢN TRỊ HỆ THỐNG</span><h1>Quản lý người dùng</h1><p>Tài khoản, mẫu chữ ký, chứng thư cá nhân và bảo mật.</p></div>
        <button onClick={() => setIsUserModalOpen(true)} className="btn btn-primary"><UserPlus size={18} /> Tạo người dùng</button>
      </div>
      <div className="admin-stats">
        {[{ label: 'Tổng người dùng', count: users.length }, { label: 'Được cấp quyền ký', count: users.filter(user => user.signingEnabled).length }, { label: 'Bật / yêu cầu MFA', count: users.filter(user => user.mfaEnabled || user.mfaRequired).length }, { label: 'Tài khoản bị khóa', count: users.filter(user => user.isLocked).length }].map(stat => <div className="admin-stat" key={stat.label}><span>{stat.label}</span><strong>{stat.count}</strong></div>)}
      </div>
      <div className="card admin-filters">
        <label className="admin-search filter-field">Tìm kiếm
          <span className="search-input-wrap"><input type="search" aria-label="Tìm người dùng" className="form-control" placeholder="Tên, tài khoản, email, phòng ban…" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} />
          <Search size={18} aria-hidden="true" /></span>
        </label>
        <label className="filter-field">Nguồn tài khoản
          <select aria-label="Lọc nguồn tài khoản" className="form-control" value={filterSource} onChange={event => setFilterSource(event.target.value as UserSourceFilter)}>
            <option value="ALL">Tất cả nguồn</option><option value="local">Local</option><option value="ldap">AD / Domain</option>
          </select>
        </label>
        <label className="filter-field">Trạng thái
        <select aria-label="Lọc trạng thái người dùng" className="form-control" value={filterStatus} onChange={event => setFilterStatus(event.target.value)}>
          <option value="ALL">Tất cả người dùng</option><option value="READY">Đã bật quyền ký</option><option value="DISABLED">Chưa bật quyền ký</option>
          <option value="NO_AVATAR">Chưa có ảnh chữ ký</option><option value="NO_CERT">Chưa có PFX</option><option value="LOCKED">Đã bị khóa</option>
        </select>
        </label>
      </div>
      <label className="mobile-user-sort filter-field">Sắp xếp
        <select className="form-control" value={`${sortKey}:${sortDirection}`} onChange={event => { const [key,direction] = event.target.value.split(':'); setSortKey(key as UserSortKey); setSortDirection(direction as SortDirection); }}>
          <option value="displayName:asc">Tên người dùng A–Z</option><option value="displayName:desc">Tên người dùng Z–A</option>
          <option value="department:asc">Phòng ban A–Z</option><option value="department:desc">Phòng ban Z–A</option>
        </select>
      </label>
      <div className="table-container">
        <table className="table admin-users-table"><thead><tr>
          <th aria-sort={sortKey === 'displayName' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}><button className="table-sort" onClick={() => changeSort('displayName')}>Người dùng <span aria-hidden="true">{sortKey === 'displayName' ? sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span></button></th>
          <th>Email</th><th aria-sort={sortKey === 'department' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}><button className="table-sort" onClick={() => changeSort('department')}>Phòng ban <span aria-hidden="true">{sortKey === 'department' ? sortDirection === 'asc' ? '↑' : '↓' : '↕'}</span></button></th>
          <th>Thiết lập ký</th><th>MFA / TOTP</th><th>Quyền ký</th><th>Tài khoản</th><th>Thao tác</th></tr></thead>
          <tbody>{sortedUsers.map(user => {
            const cert = certificates[user.id];
            const { canEnable, reason } = getEnableCheckReason(user);
            return <tr key={user.id}>
              <td><div className="admin-user-identity"><div className="user-avatar" aria-hidden="true">{user.displayName.trim().split(/\s+/).slice(-2).map(word => word[0]).join('')}</div>
                <div><strong>{user.displayName}</strong><small>{user.username}</small><small>{user.authSource === 'ldap' ? 'LDAP / AD' : 'Local'} · {user.roles.length ? user.roles.map(role => role === 'Admin' ? 'Quản trị' : 'Người ký').join(', ') : 'Chưa cấp vai trò'}</small>
                {user.authSource === 'ldap' && user.directoryEnabled === false && <span className="badge badge-danger">Đã tắt trong AD</span>}</div></div></td>
              <td data-label="Email" className="user-email-cell">{user.email || '—'}</td>
              <td data-label="Phòng ban">{user.department || '—'}</td>
              <td data-label="Thiết lập ký"><div className="asset-status-list">
                <span className={`badge ${user.hasCroppedAvatar ? 'badge-success' : 'badge-warning'}`}><Image size={13} />{user.hasCroppedAvatar ? 'Đã có ảnh ký' : 'Chưa có ảnh ký'}</span>
                <span className={`badge ${cert?.readyForSigning && ['valid', 'expiring'].includes(cert.status) ? 'badge-success' : 'badge-warning'}`}><ShieldCheck size={13} />{cert ? certLabels[cert.status] || 'Cần kiểm tra PFX' : 'Chưa có PFX'}</span>
              </div></td>
              <td data-label="MFA / TOTP"><span className={`badge ${user.mfaEnabled ? 'badge-success' : user.mfaRequired ? 'badge-warning' : 'badge-neutral'}`}>{user.mfaEnabled ? 'Đã bật' : user.mfaRequired ? 'Chờ thiết lập' : 'Tắt'}</span></td>
              <td data-label="Quyền ký"><label className="signing-toggle" title={!canEnable && !user.signingEnabled ? reason : undefined}>
                <input type="checkbox" aria-label={`Bật quyền ký cho ${user.username}`} checked={user.signingEnabled} disabled={!canEnable && !user.signingEnabled} onChange={() => handleToggleEnableSigning(user.id, user.signingEnabled)} />
                {user.signingEnabled ? 'Đã bật' : 'Chưa bật'}</label></td>
              <td data-label="Tài khoản"><span className={`badge ${user.isLocked ? 'badge-danger' : 'badge-success'}`}>{user.isLocked ? 'Đã khóa' : 'Hoạt động'}</span></td>
              <td data-label="Thao tác"><button className="btn btn-secondary" aria-label={`Quản lý ${user.displayName}`} onClick={() => setDetailUserId(user.id)}>Quản lý</button></td>
            </tr>;
          })}
          {!filteredUsers.length && <tr><td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--color-text-muted)' }}>Không có người dùng phù hợp.</td></tr>}
          </tbody>
        </table>
      </div>
      <Modal isOpen={Boolean(detailUser)} title={`Quản lý · ${detailUser?.displayName || ''}`} onClose={() => setDetailUserId(null)} maxWidth="760px">
        {detailUser && <>
          <p style={{ color: 'var(--color-text-muted)', marginBottom: 20 }}>{detailUser.username} · {detailUser.email || 'Chưa có email'} · {detailUser.authSource === 'ldap' ? 'LDAP / AD' : 'Local'}</p>
          <div className="user-detail-grid">
            <div className="user-detail-card"><h4>Ảnh chữ ký</h4>
              {detailUser.avatarUrl ? <div className="user-detail-signature"><SignatureStamp imageUrl={detailUser.avatarUrl} displayName={detailUser.displayName} template="O1" /></div> : <p>Chưa có ảnh chữ ký.</p>}
              <button className="btn btn-secondary" onClick={() => setSelectedUserForCrop(detailUser)}><Image size={16} />Nhập / chỉnh ảnh ký</button>
            </div>
            <div className="user-detail-card"><h4>Chứng thư PFX</h4>
              {detailCert ? <p><strong>{certLabels[detailCert.status]}</strong><br />Hết hạn: {new Date(detailCert.validTo).toLocaleDateString('vi-VN')}<br />Serial: {detailCert.serial}<br />{detailCert.subject}</p> : <p>Chưa nhập chứng thư.</p>}
              <button className="btn btn-secondary" onClick={() => setSelectedUserForCert(detailUser)}><ShieldCheck size={16} />Nhập / thay PFX</button>
            </div>
            <div className="user-detail-card"><h4>MFA / TOTP</h4>
              <label className="signing-toggle"><input type="checkbox" aria-label={`Bật MFA cho ${detailUser.username}`} checked={Boolean(detailUser.mfaRequired || detailUser.mfaEnabled)} onChange={event => { setMfaDone(false); setMfaAction({ user: detailUser, enabled: event.target.checked }); }} />{detailUser.mfaEnabled ? 'Đã thiết lập' : detailUser.mfaRequired ? 'Chờ thiết lập TOTP' : 'Chưa bật'}</label>
              <p>Áp dụng riêng cho tài khoản này.</p>
              {detailUser.mfaEnabled && <button className="btn btn-secondary" onClick={() => { setMfaDone(false); setMfaAction({ user: detailUser, enabled: null }); }}><RotateCcw size={16} />Reset TOTP</button>}
            </div>
            <div className="user-detail-card"><h4>Quyền ký & mật khẩu</h4>
              <label className="signing-toggle"><input type="checkbox" aria-label={`Vai trò Người ký cho ${detailUser.username}`} checked={detailUser.roles.includes('Signer')} disabled={roleBusy} onChange={event => { setRoleDone(false); setRoleAction({ user: detailUser, enabled: event.target.checked }); }} />Vai trò Người ký</label>
              <p>Cấp vai trò không tự bật quyền ký. Thu hồi vai trò sẽ tắt quyền ký.</p>
              <p>{getEnableCheckReason(detailUser).reason}</p>
              <label className="signing-toggle"><input type="checkbox" aria-label={`Bật quyền ký cho ${detailUser.username}`} checked={detailUser.signingEnabled} disabled={!getEnableCheckReason(detailUser).canEnable && !detailUser.signingEnabled} onChange={() => handleToggleEnableSigning(detailUser.id, detailUser.signingEnabled)} />Bật quyền ký</label>
              {detailUser.authSource !== 'ldap' && <button className="btn btn-secondary" onClick={() => setSelectedUserForResetPass(detailUser)}><KeyRound size={16} />Đặt lại mật khẩu</button>}
            </div>
          </div>
          <div className="user-detail-danger" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}><button className={`btn ${detailUser.isLocked ? 'btn-secondary' : 'btn-danger'}`} onClick={() => handleToggleLock(detailUser.id)}>{detailUser.isLocked ? <Unlock size={16} /> : <Lock size={16} />}{detailUser.isLocked ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}</button>
            <button className="btn btn-danger" disabled={detailUser.id === currentUser.id} title={detailUser.id === currentUser.id ? 'Không thể tự xóa tài khoản đang đăng nhập' : undefined} onClick={() => { setDeleteConfirmation(''); setDeleteDone(false); setDeleteTarget(detailUser); }}><Trash2 size={16} />Xóa vĩnh viễn</button>
          </div>
        </>}
      </Modal>

      {/* Modals */}
      <Modal isOpen={Boolean(roleAction)} title={`${roleAction?.enabled ? 'Cấp' : 'Thu hồi'} vai trò Người ký`} onClose={() => { if (!roleBusy) setRoleAction(null); }}>
        {roleAction && <>
          <p>{roleDone ? `Đã ${roleAction.enabled ? 'cấp' : 'thu hồi'} vai trò cho ${roleAction.user.username}. Nhấn X để đóng.` : `${roleAction.enabled ? 'Cấp' : 'Thu hồi'} vai trò Người ký cho ${roleAction.user.displayName} (${roleAction.user.username})?`}</p>
          {!roleDone && <><p style={{ marginTop: 12 }}>{roleAction.enabled ? 'Sau khi cấp vai trò, cần ảnh chữ ký và PFX hợp lệ rồi mới bật quyền ký.' : 'Quyền ký sẽ bị tắt ngay. Ảnh, PFX, MFA và lịch sử được giữ nguyên.'}</p>
            <button className="btn btn-primary" style={{ marginTop: 16 }} disabled={roleBusy} onClick={handleSignerRole}>{roleBusy ? 'Đang cập nhật…' : 'Xác nhận'}</button></>}
        </>}
      </Modal>
      <Modal isOpen={Boolean(deleteTarget)} title="Xóa vĩnh viễn tài khoản" onClose={() => { if (!deleteBusy) setDeleteTarget(null); }}>
        {deleteTarget && (deleteDone ? <p role="status">Đã xóa tài khoản <strong>{deleteTarget.username}</strong>. Nhật ký ký được giữ lại. Nhấn X để đóng.</p> : <>
          <p>Thao tác không thể hoàn tác trong ứng dụng. Tài khoản <strong>{deleteTarget.displayName} ({deleteTarget.username})</strong>, ảnh chữ ký, PFX và MFA sẽ bị xóa; phiên đăng nhập cũ mất quyền truy cập. Nhật ký ký/audit được giữ lại.</p>
          <p style={{ marginTop: 12 }}>Bản backup cũ vẫn có thể chứa dữ liệu đã xóa.{deleteTarget.authSource === 'ldap' ? ' Tài khoản LDAP có thể được tạo lại khi đồng bộ AD.' : ''}</p>
          <label htmlFor="delete-user-confirmation" style={{ display: 'block', marginTop: 16 }}>Nhập chính xác <strong>{deleteTarget.username}</strong> để xác nhận</label>
          <input id="delete-user-confirmation" className="form-control" value={deleteConfirmation} onChange={event => setDeleteConfirmation(event.target.value)} disabled={deleteBusy} autoComplete="off" spellCheck={false} style={{ marginTop: 8 }} />
          <button className="btn btn-danger" onClick={handleDeleteUser} disabled={deleteBusy || deleteConfirmation !== deleteTarget.username} style={{ marginTop: 16 }}>{deleteBusy ? 'Đang xóa…' : 'Xác nhận xóa vĩnh viễn'}</button>
        </>)}
      </Modal>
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
      <FeedbackModal type={alertMessage?.type} message={alertMessage?.msg || null} onClose={() => setAlertMessage(null)} />
    </div>
  );
};
