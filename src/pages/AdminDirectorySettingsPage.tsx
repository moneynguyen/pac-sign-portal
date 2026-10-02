import React, { useEffect, useState } from 'react';
import { Network, RefreshCw, Save, ShieldCheck, TestTube2 } from 'lucide-react';
import { apiPortalService } from '../services/apiPortalService';
import type { DirectorySyncStatus, PublicLdapSettings } from '../types/portal';
import { FeedbackModal } from '../components/common/FeedbackModal';

type Notice = { type: 'success' | 'error' | 'warning' | 'info'; message: string } | null;
const emptyLdap: PublicLdapSettings = {
  configured: false, serverUrl: '', tlsMode: 'ldaps', bindDn: '', baseDn: '', userFilter: '(&(objectCategory=person)(objectClass=user))',
  usernameAttribute: 'sAMAccountName', idAttribute: 'objectGUID', displayNameAttribute: 'displayName', emailAttribute: 'mail',
  departmentAttribute: 'department', enabled: false, bindPasswordConfigured: false, caCertificateConfigured: false, updatedAt: null,
};

export const AdminDirectorySettingsPage: React.FC = () => {
  const [ldap, setLdap] = useState(emptyLdap);
  const [sync, setSync] = useState<DirectorySyncStatus>({ lastRunAt: null, lastStatus: null, lastSummary: null });
  const [bindPassword, setBindPassword] = useState('');
  const [caCertificatePem, setCaCertificatePem] = useState('');
  const [clearCaCertificate, setClearCaCertificate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const load = async () => {
    try {
      const directory = await apiPortalService.getDirectorySettings();
      setLdap(directory.ldap);
      setSync(directory.sync);
    } catch (error) {
      setNotice({ type: 'error', message: error instanceof Error ? error.message : 'Không tải được cấu hình.' });
    }
  };
  useEffect(() => { void load(); }, []);

  const saveLdap = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setNotice(null);
    try {
      const result = await apiPortalService.saveDirectorySettings({
        ...ldap, bindPassword: bindPassword || undefined,
        caCertificatePem: caCertificatePem || undefined, clearCaCertificate,
      });
      setLdap(result.ldap); setSync(result.sync); setBindPassword(''); setCaCertificatePem(''); setClearCaCertificate(false);
      setNotice({ type: 'success', message: 'Đã lưu cấu hình LDAP. Bí mật bind và CA không hiển thị lại trên giao diện.' });
    } catch (error) { setNotice({ type: 'error', message: error instanceof Error ? error.message : 'Không thể lưu cấu hình LDAP.' }); }
    finally { setBusy(false); }
  };

  const testConnection = async () => {
    setBusy(true); setNotice(null);
    try {
      const result = await apiPortalService.testDirectoryConnection();
      setNotice({ type: 'success', message: `${result.message}${result.result ? ` Tìm thấy ${result.result.sampleCount} tài khoản mẫu.` : ''}` });
    } catch (error) { setNotice({ type: 'error', message: error instanceof Error ? error.message : 'Kết nối LDAP thất bại.' }); }
    finally { setBusy(false); }
  };

  const syncNow = async () => {
    setBusy(true); setNotice(null);
    try {
      const result = await apiPortalService.syncDirectoryUsers();
      setSync(result.status);
      setNotice({ type: 'success', message: `Đồng bộ xong: tạo ${result.result.created}, cập nhật ${result.result.updated}, tắt ${result.result.disabled}, không đổi ${result.result.unchanged}, xung đột ${result.result.conflicts}.` });
    } catch (error) { setNotice({ type: 'error', message: error instanceof Error ? error.message : 'Đồng bộ LDAP thất bại.' }); }
    finally { setBusy(false); }
  };

  const field = (label: string, value: string, setValue: (next: string) => void, placeholder = '') => (
    <label className="form-group" style={{ display: 'block' }}>
      <span className="form-label">{label}</span>
      <input className="form-control" value={value} onChange={(event) => setValue(event.target.value)} placeholder={placeholder} />
    </label>
  );

  return <div style={{ maxWidth: 1120, margin: '0 auto', padding: 24 }}>
    <div style={{ marginBottom: 22 }}>
      <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--color-primary)' }}><Network size={26} /> Danh tính & bảo mật</h1>
      <p style={{ color: 'var(--color-text-muted)' }}>Kết nối và đồng bộ Active Directory nội bộ qua TLS.</p>
    </div>
    <FeedbackModal type={notice?.type} message={notice?.message || null} onClose={() => setNotice(null)} />

    <section className="card" style={{ padding: 24, marginBottom: 20 }}>
      <h2 style={{ fontSize: 18, display: 'flex', gap: 8, alignItems: 'center' }}><Network size={19} /> LDAP / Active Directory</h2>
      <p style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>Tài khoản được tạo hoặc cập nhật bằng nút Đồng bộ. Mật khẩu dịch vụ chỉ lưu dạng mã hóa; xác thực người dùng luôn bind trực tiếp với AD.</p>
      <form onSubmit={saveLdap}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0 18px' }}>
          {field('Địa chỉ LDAP', ldap.serverUrl, (serverUrl) => setLdap({ ...ldap, serverUrl }), 'ldaps://ad.example.local:636')}
          <label className="form-group"><span className="form-label">Chế độ TLS</span><select className="form-control" value={ldap.tlsMode} onChange={(e) => setLdap({ ...ldap, tlsMode: e.target.value as 'ldaps' | 'starttls' })}><option value="ldaps">LDAPS</option><option value="starttls">LDAP + StartTLS</option></select></label>
          {field('Bind DN tài khoản dịch vụ', ldap.bindDn, (bindDn) => setLdap({ ...ldap, bindDn }), 'CN=svc-sign,OU=Service Accounts,DC=example,DC=local')}
          <label className="form-group"><span className="form-label">Mật khẩu bind {ldap.bindPasswordConfigured && '(đã cấu hình — để trống để giữ nguyên)'}</span><input type="password" className="form-control" value={bindPassword} onChange={(e) => setBindPassword(e.target.value)} autoComplete="new-password" /></label>
          {field('Base DN', ldap.baseDn, (baseDn) => setLdap({ ...ldap, baseDn }), 'DC=example,DC=local')}
          {field('LDAP user filter', ldap.userFilter, (userFilter) => setLdap({ ...ldap, userFilter }))}
          {field('Thuộc tính username', ldap.usernameAttribute, (usernameAttribute) => setLdap({ ...ldap, usernameAttribute }))}
          {field('Thuộc tính ID ổn định', ldap.idAttribute, (idAttribute) => setLdap({ ...ldap, idAttribute }))}
          {field('Thuộc tính họ tên', ldap.displayNameAttribute, (displayNameAttribute) => setLdap({ ...ldap, displayNameAttribute }))}
          {field('Thuộc tính email', ldap.emailAttribute, (emailAttribute) => setLdap({ ...ldap, emailAttribute }))}
          {field('Thuộc tính phòng ban', ldap.departmentAttribute, (departmentAttribute) => setLdap({ ...ldap, departmentAttribute }))}
        </div>
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '4px 0 16px' }}><input type="checkbox" checked={ldap.enabled} onChange={(e) => setLdap({ ...ldap, enabled: e.target.checked })} /> Cho phép đăng nhập LDAP</label>
        <label className="form-group" style={{ display: 'block' }}><span className="form-label">CA certificate PEM (không bắt buộc)</span><textarea className="form-control" rows={4} value={caCertificatePem} onChange={(e) => setCaCertificatePem(e.target.value)} placeholder={ldap.caCertificateConfigured ? 'Đã có CA certificate. Để trống để giữ nguyên.' : '-----BEGIN CERTIFICATE-----'} /></label>
        {ldap.caCertificateConfigured && <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}><input type="checkbox" checked={clearCaCertificate} onChange={(e) => setClearCaCertificate(e.target.checked)} /> Xóa CA certificate đã cấu hình</label>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" type="submit" disabled={busy}><Save size={16} /> Lưu LDAP</button>
          <button className="btn btn-secondary" type="button" onClick={testConnection} disabled={busy || !ldap.configured}><TestTube2 size={16} /> Kiểm tra kết nối</button>
          <button className="btn btn-secondary" type="button" onClick={syncNow} disabled={busy || !ldap.enabled}><RefreshCw size={16} /> Đồng bộ người dùng</button>
        </div>
      </form>
      <div style={{ marginTop: 18, padding: 14, background: 'var(--color-bg)', borderRadius: 8, fontSize: 13 }}>
        <strong>Lần đồng bộ gần nhất:</strong> {sync.lastRunAt ? new Date(sync.lastRunAt).toLocaleString('vi-VN') : 'Chưa chạy'} · {sync.lastStatus || '—'}
        {sync.lastSummary && <span> · Tạo {sync.lastSummary.created}, cập nhật {sync.lastSummary.updated}, tắt {sync.lastSummary.disabled}, xung đột {sync.lastSummary.conflicts}</span>}
      </div>
    </section>

    <section className="card" style={{ padding: 24 }}>
      <h2 style={{ fontSize: 18, display: 'flex', gap: 8, alignItems: 'center' }}><ShieldCheck size={19} /> MFA / TOTP</h2>
      <p style={{ color: 'var(--color-text-muted)', fontSize: 14 }}>MFA được bật/tắt riêng cho từng tài khoản trong trang Quản lý User. Người dùng thiết lập TOTP trong mục Bảo mật tài khoản.</p>
    </section>
  </div>;
};
