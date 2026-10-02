import { useEffect, useState } from 'react';
import { Mail, Save, Send, ShieldCheck } from 'lucide-react';
import { apiPortalService } from '../services/apiPortalService';
import type { MailSettings } from '../types/portal';
import { FeedbackModal } from '../components/common/FeedbackModal';

const emptySettings: MailSettings = {
  configured: false,
  host: '',
  port: 587,
  tlsMode: 'starttls',
  username: '',
  fromName: 'PAC Sign Portal',
  fromEmail: '',
  credentialConfigured: false,
  updatedAt: null,
};

const fieldStyle: React.CSSProperties = {
  width: '100%', minHeight: 42, padding: '9px 12px', border: '1px solid var(--color-border)',
  borderRadius: 8, background: '#fff', color: 'var(--color-text-main)',
};

export function AdminMailSettingsPage() {
  const [settings, setSettings] = useState<MailSettings>(emptySettings);
  const [password, setPassword] = useState('');
  const [recipient, setRecipient] = useState('');
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    apiPortalService.getMailSettings()
      .then(setSettings)
      .catch((error: unknown) => setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Không tải được cấu hình SMTP.' }))
      .finally(() => setLoading(false));
  }, []);

  const update = <K extends keyof MailSettings>(key: K, value: MailSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const saved = await apiPortalService.saveMailSettings({
        host: settings.host,
        port: Number(settings.port),
        tlsMode: settings.tlsMode,
        username: settings.username,
        ...(password ? { password } : {}),
        fromName: settings.fromName,
        fromEmail: settings.fromEmail,
      });
      setSettings(saved);
      setPassword('');
      setNotice({ kind: 'success', text: 'Đã lưu cấu hình SMTP an toàn.' });
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Không thể lưu cấu hình SMTP.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) {
      setNotice({ kind: 'error', text: 'Vui lòng nhập email người nhận hợp lệ.' });
      return;
    }
    if (!settings.configured) { setNotice({ kind: 'error', text: 'Hãy lưu cấu hình SMTP trước khi gửi email thử.' }); return; }
    setTesting(true);
    setNotice(null);
    try {
      const result = await apiPortalService.sendMailTest(recipient.trim());
      setNotice({ kind: 'success', text: `${result.message} Máy chủ SMTP đã chấp nhận thư; hãy kiểm tra hộp thư người nhận.` });
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Không gửi được email kiểm tra.' });
    } finally {
      setTesting(false);
    }
  };

  const labelStyle: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 };

  return (
    <section style={{ maxWidth: 960, margin: '0 auto', padding: '28px 24px' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <Mail color="var(--color-primary)" size={26} aria-hidden="true" />
        <div>
          <h1 style={{ margin: 0, fontSize: 24, color: 'var(--color-primary)' }}>Cấu hình email thông báo</h1>
          <p style={{ margin: '5px 0 0', color: 'var(--color-text-muted)', fontSize: 14 }}>Thiết lập SMTP để gửi email trong hệ thống ký số.</p>
        </div>
      </header>

      <FeedbackModal message={notice?.text || null} type={notice?.kind} onClose={() => setNotice(null)} title={notice?.kind === 'error' ? 'Email / SMTP — thất bại' : 'Email / SMTP — thành công'} />

      <form onSubmit={handleSave} style={{ background: '#fff', border: '1px solid var(--color-border)', borderRadius: 12, padding: 22, display: 'grid', gap: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-text-main)', fontSize: 14 }}>
          <ShieldCheck size={18} color="var(--color-primary)" aria-hidden="true" />
          {settings.credentialConfigured ? 'Thông tin xác thực đã được mã hóa và lưu.' : 'Chưa có mật khẩu SMTP được cấu hình.'}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
          <label style={labelStyle}>SMTP host
            <input required autoComplete="off" value={settings.host} onChange={(event) => update('host', event.target.value)} placeholder="smtp.gmail.com" style={fieldStyle} />
          </label>
          <label style={labelStyle}>Cổng SMTP
            <input required type="number" min={1} max={65535} value={settings.port} onChange={(event) => update('port', Number(event.target.value))} style={fieldStyle} />
          </label>
          <label style={labelStyle}>Bảo mật kết nối
            <select value={settings.tlsMode} onChange={(event) => update('tlsMode', event.target.value as MailSettings['tlsMode'])} style={fieldStyle}>
              <option value="starttls">STARTTLS (thường dùng cổng 587)</option>
              <option value="implicit">TLS ngầm (thường dùng cổng 465)</option>
            </select>
          </label>
          <label style={labelStyle}>Tài khoản SMTP
            <input required autoComplete="username" value={settings.username} onChange={(event) => update('username', event.target.value)} style={fieldStyle} />
          </label>
          <label style={labelStyle}>Mật khẩu / App password
            <input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={settings.credentialConfigured ? 'Để trống để giữ mật khẩu hiện tại' : 'Nhập mật khẩu SMTP'} style={fieldStyle} />
          </label>
          <label style={labelStyle}>Tên người gửi
            <input required value={settings.fromName} onChange={(event) => update('fromName', event.target.value)} style={fieldStyle} />
          </label>
          <label style={labelStyle}>Email người gửi
            <input required type="email" value={settings.fromEmail} onChange={(event) => update('fromEmail', event.target.value)} style={fieldStyle} />
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary" type="submit" disabled={loading || saving}>
            <Save size={16} aria-hidden="true" /> {saving ? 'Đang lưu…' : 'Lưu cấu hình'}
          </button>
        </div>
      </form>

      <div style={{ marginTop: 18, background: '#fff', border: '1px solid var(--color-border)', borderRadius: 12, padding: 22, display: 'grid', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>Gửi thử email</h2>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>Lưu cấu hình trước, sau đó nhập hộp thư bạn có quyền kiểm tra. Hệ thống không hiển thị lại mật khẩu đã lưu.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <label htmlFor="smtp-test-recipient" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>Email nhận thư kiểm tra</label>
          <input id="smtp-test-recipient" type="email" required value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder="you@example.com" style={{ ...fieldStyle, flex: '1 1 260px' }} />
          <button type="button" className="btn btn-secondary" disabled={loading || saving || testing} onClick={handleTest}>
            <Send size={16} aria-hidden="true" /> {testing ? 'Đang gửi…' : 'Gửi email thử'}
          </button>
        </div>
      </div>
    </section>
  );
}
