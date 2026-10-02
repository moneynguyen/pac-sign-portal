import React, { useState } from 'react';
import type { SigningJob } from '../../types/portal';
import { CheckCircle2, Download, History, Loader2, RefreshCw, Mail } from 'lucide-react';
import { Alert } from '../common/Alert';

interface SigningResultProps {
  job: SigningJob;
  signedPdfBlobUrl: string | null;
  downloadToken: string | null;
  onSendSignedPdf: (recipients: string[]) => Promise<{ sentCount: number; failedCount: number }>;
  onSignNewDoc: () => void;
  onGoToLogs: () => void;
}

export const SigningResult: React.FC<SigningResultProps> = ({
  job,
  signedPdfBlobUrl,
  downloadToken,
  onSendSignedPdf,
  onSignNewDoc,
  onGoToLogs,
}) => {
  const currentStatus = job.status;
  const [recipientInput, setRecipientInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSendSignedPdf = async (event: React.FormEvent) => {
    event.preventDefault();
    const recipients = [...new Set(recipientInput.split(/[\n;,]+/).map((value) => value.trim()).filter(Boolean))];
    setIsSending(true);
    setEmailStatus(null);
    try {
      const result = await onSendSignedPdf(recipients);
      setEmailStatus({
        ok: result.failedCount === 0,
        message: result.failedCount === 0
          ? `Đã gửi tài liệu cho ${result.sentCount} người nhận.`
          : `Đã gửi ${result.sentCount}; ${result.failedCount} email chưa gửi được. Bản PDF vẫn có thể tải xuống.`,
      });
    } catch (error) {
      setEmailStatus({ ok: false, message: error instanceof Error ? error.message : 'Không thể gửi email. Bản PDF đã ký không bị ảnh hưởng.' });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div style={{ maxWidth: '680px', margin: '40px auto', padding: '0 16px' }}>
      <div className="card" style={{ textAlign: 'center', padding: '40px 24px' }}>
        {currentStatus !== 'completed' && currentStatus !== 'failed' ? (
          <div>
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20px',
              }}
            >
              <Loader2 size={36} className="spin" style={{ animation: 'spin 1s linear infinite' }} />
            </div>

            <h2 style={{ fontSize: '20px', color: 'var(--color-text-main)', marginBottom: '12px' }}>
              Đang xử lý ký số tài liệu...
            </h2>

            <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', margin: '24px 0' }}>
              <div style={{ opacity: currentStatus === 'queued' ? 1 : 0.6, fontSize: '13px' }}>
                1. Khởi tạo tác vụ
              </div>
              <div style={{ opacity: currentStatus === 'signing' ? 1 : 0.6, fontSize: '13px' }}>
                2. Áp dụng chữ ký (4:3)
              </div>
              <div style={{ opacity: currentStatus === 'verifying' ? 1 : 0.6, fontSize: '13px' }}>
                3. Kiểm tra toàn vẹn
              </div>
            </div>

            <p style={{ color: 'var(--color-text-muted)', fontSize: '13px' }}>
              Vui lòng không đóng trình duyệt trong khi hệ thống đang đóng dấu chữ ký số.
            </p>
          </div>
        ) : currentStatus === 'completed' ? (
          <div>
            <div
              style={{
                width: '72px',
                height: '72px',
                borderRadius: '50%',
                background: 'var(--color-success-bg)',
                color: 'var(--color-success)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20px',
                border: '2px solid #A7F3D0',
              }}
            >
              <CheckCircle2 size={44} />
            </div>

            <h2 style={{ fontSize: '22px', color: 'var(--color-primary)', marginBottom: '8px' }}>
              Ký tài liệu thành công!
            </h2>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '24px' }}>
              Tài liệu <strong>{job.documentName}</strong> đã được đóng dấu chữ ký thành công.
            </p>

            <Alert
              type="info"
              title="Chữ ký số đã được tạo"
              message="PDF đã được ký bằng chứng thư PFX và private key của người dùng. Tệp chỉ được giữ tạm để tải xuống, hệ thống không lưu bản PDF lâu dài."
            />

            <form onSubmit={handleSendSignedPdf} style={{ marginTop: 16, padding: 16, textAlign: 'left', background: '#F8FAF9', border: '1px solid var(--color-border)', borderRadius: 10 }}>
              <label htmlFor="signed-pdf-recipients" style={{ display: 'block', fontWeight: 600, fontSize: 14, marginBottom: 6 }}>Gửi bản PDF đã ký qua email</label>
              <textarea
                id="signed-pdf-recipients"
                required
                rows={2}
                value={recipientInput}
                onChange={(event) => setRecipientInput(event.target.value)}
                placeholder="nhanvien@pacvn.com.vn (có thể nhập nhiều email, cách nhau bằng dấu phẩy hoặc xuống dòng)"
                style={{ width: '100%', resize: 'vertical', minHeight: 68, padding: 10, border: '1px solid var(--color-border)', borderRadius: 8, font: 'inherit' }}
              />
              <p style={{ margin: '6px 0 10px', fontSize: 12, color: 'var(--color-text-muted)' }}>Chỉ gửi tới domain do Admin cho phép. Mẫu email do Admin quản lý; lỗi gửi mail không làm mất bản ký.</p>
              {emailStatus && <Alert type={emailStatus.ok ? 'success' : 'error'} message={emailStatus.message} />}
              <button type="submit" className="btn btn-secondary" disabled={isSending || !downloadToken}>
                <Mail size={16} /> {isSending ? 'Đang gửi…' : 'Gửi PDF đã ký'}
              </button>
            </form>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center', marginTop: '24px' }}>
              {signedPdfBlobUrl ? (
                <a
                  href={signedPdfBlobUrl}
                  download={`Signed_${job.documentName}`}
                  className="btn btn-primary btn-lg"
                  style={{ minWidth: '280px' }}
                >
                  <Download size={20} /> Tải tài liệu đã ký (.pdf)
                </a>
              ) : (
                <div style={{ color: 'var(--color-text-muted)' }}>Đang tạo liên kết tải xuống...</div>
              )}

              <div style={{ display: 'flex', gap: '12px', marginTop: '12px' }}>
                <button onClick={onSignNewDoc} className="btn btn-secondary">
                  <RefreshCw size={16} /> Ký tài liệu khác
                </button>
                <button onClick={onGoToLogs} className="btn btn-secondary">
                  <History size={16} /> Xem nhật ký ký
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <Alert type="error" title="Thất bại" message="Tác vụ ký bị lỗi. Vui lòng thử lại sau." />
            <button onClick={onSignNewDoc} className="btn btn-primary">
              Thử lại
            </button>
          </div>
        )}
      </div>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
