import React, { useEffect, useRef, useState } from 'react';
import { apiPortalService } from '../services/apiPortalService';
import { TotpQrCode } from '../components/common/TotpQrCode';
import { FeedbackModal } from '../components/common/FeedbackModal';

type Enrollment = Awaited<ReturnType<typeof apiPortalService.startMfaEnrollment>>;
export const MfaEnrollmentPage: React.FC<{ onComplete: () => Promise<void>; onCancel: () => void }> = ({ onComplete, onCancel }) => {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Promise<Enrollment> | null>(null);
  useEffect(() => {
    let active = true;
    pending.current ??= apiPortalService.startMfaEnrollment();
    void pending.current.then(value => { if (active) setEnrollment(value); })
      .catch(() => { if (active) setError('Không thể tải mã QR. Vui lòng thử lại hoặc đăng nhập lại.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);
  const reload = async () => {
    setBusy(true); setError(null); setEnrollment(null); setCode('');
    try { setEnrollment(await apiPortalService.startMfaEnrollment()); }
    catch (e) { setError(e instanceof Error ? e.message : 'Không thể tải lại mã QR.'); }
    finally { setBusy(false); }
  };
  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) { setError('Vui lòng nhập đủ 6 chữ số OTP.'); return; }
    if (!enrollment || Date.now() >= enrollment.expiresAt) { setError('QR đã hết hạn. Nhấn tải lại QR rồi quét lại.'); return; }
    setBusy(true); setError(null);
    try {
      const result = await apiPortalService.confirmMfaEnrollment(code);
      setCodes(result.recoveryCodes); setEnrollment(null); setCode('');
    } catch (e) { setError(e instanceof Error ? e.message : 'OTP không đúng. Vui lòng thử lại.'); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    setBusy(true);
    try { await onComplete(); }
    catch { setError('Không thể hoàn tất đăng nhập. Vui lòng thử lại.'); setBusy(false); }
  };
  return <section className="card" style={{ maxWidth: 500, margin: '32px auto', padding: 28 }}>
    <h1 style={{ color: 'var(--color-primary)', fontSize: 24 }}>{codes.length ? 'TOTP đã thiết lập thành công' : 'Thiết lập xác thực hai bước'}</h1>
    <FeedbackModal message={error} onClose={() => setError(null)} title="Không thể xác thực TOTP" />
    {codes.length ? <>
      <p style={{ margin: '16px 0' }}>Lưu các mã khôi phục ở nơi an toàn. Mỗi mã dùng được một lần và chỉ hiển thị tại đây một lần.</p>
      <pre style={{ whiteSpace: 'pre-wrap', lineHeight: 1.8 }}>{codes.join('\n')}</pre>
      <button className="btn btn-primary" disabled={busy} onClick={finish}>Đã lưu mã khôi phục — vào ứng dụng</button>
    </> : <>
      <p style={{ marginTop: 14 }}>Admin yêu cầu MFA cho tài khoản. Quét QR bằng Microsoft Authenticator hoặc Google Authenticator, sau đó nhập OTP 6 số để hoàn tất đăng nhập.</p>
      {enrollment ? <>
        <TotpQrCode uri={enrollment.otpauthUri} />
        <details style={{ marginBottom: 16 }}><summary>Không quét được? Nhập khóa thủ công</summary><code style={{ display: 'block', overflowWrap: 'anywhere', padding: 12 }}>{enrollment.secret}</code></details>
        <p style={{ fontSize: 13 }}>QR hết hạn lúc {new Date(enrollment.expiresAt).toLocaleTimeString('vi-VN')}. Không chia sẻ QR hoặc khóa này.</p>
        <form onSubmit={confirm}>
          <label className="form-label" htmlFor="setup-otp">Mã OTP 6 số</label>
          <input id="setup-otp" className="form-control" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus />
          <button type="submit" className="btn btn-primary" disabled={busy} style={{ width: '100%', marginTop: 16 }}>{busy ? 'Đang xác thực…' : 'Xác nhận OTP & đăng nhập'}</button>
        </form>
      </> : <p role="status">{busy ? 'Đang tạo mã QR…' : 'Chưa tải được QR.'}</p>}
      <button className="btn btn-secondary" disabled={busy} onClick={reload} style={{ marginTop: 12 }}>Tải lại QR</button>
    </>}
    <button className="btn btn-secondary" onClick={onCancel} disabled={busy} style={{ margin: '12px 0 0 8px' }}>Đăng xuất</button>
  </section>;
};
