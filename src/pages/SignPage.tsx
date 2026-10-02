import React, { useState, useEffect } from 'react';
import type { UserProfile, CertificateSummary, SignaturePlacement, SigningJob } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { PdfDropzone } from '../components/sign/PdfDropzone';
import { PdfViewer } from '../components/sign/PdfViewer';
import { SigningReview } from '../components/sign/SigningReview';
import { SigningResult } from '../components/sign/SigningResult';
import { Alert } from '../components/common/Alert';
import { FileSignature, ArrowRight, ArrowLeft } from 'lucide-react';

interface SignPageProps {
  currentUser: UserProfile;
  onGoToLogs: () => void;
}

export const SignPage: React.FC<SignPageProps> = ({ currentUser, onGoToLogs }) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [template, setTemplate] = useState<'O1' | 'O2' | 'O3'>('O1');

  // PDF File state as Uint8Array
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileBytes, setFileBytes] = useState<Uint8Array | null>(null);

  // Placement state
  const [placement, setPlacement] = useState<SignaturePlacement>({
    pageIndex: 0,
    x: 100,
    y: 100,
    width: 144,
    height: 108, // 4:3 ratio
    pageRotation: 0,
  });

  // Certificate state
  const [cert, setCert] = useState<CertificateSummary | null>(null);
  const [eligibility, setEligibility] = useState<{ eligible: boolean; reason?: string }>({ eligible: true });

  // Signing job & Signed PDF result state
  const [isSigning, setIsSigning] = useState(false);
  const [currentJob, setCurrentJob] = useState<SigningJob | null>(null);
  const [signedPdfBlobUrl, setSignedPdfBlobUrl] = useState<string | null>(null);
  const [downloadToken, setDownloadToken] = useState<string | null>(null);

  useEffect(() => {
    apiPortalService.getMyCertificate().then((userCert) => {
      setCert(userCert);
      if (!currentUser.signingEnabled) setEligibility({ eligible: false, reason: 'Tài khoản chưa được bật quyền ký.' });
      else if (!currentUser.hasCroppedAvatar || !currentUser.avatarUrl) setEligibility({ eligible: false, reason: 'Tài khoản chưa có ảnh chữ ký 4:3.' });
      else if (!userCert?.readyForSigning) setEligibility({ eligible: false, reason: 'Tài khoản chưa có chứng thư PFX hợp lệ.' });
      else setEligibility({ eligible: true });
    }).catch((err) => setEligibility({ eligible: false, reason: err.message }));
  }, [currentUser]);

  const handleFileSelected = (file: File, bytes: Uint8Array) => {
    setSelectedFile(file);
    setFileBytes(bytes.slice());
    setStep(2);
  };

  const handleConfirmSign = async () => {
    if (!selectedFile || !fileBytes || !cert) return;
    setIsSigning(true);

    try {
      const result = await apiPortalService.signPdfDocument(selectedFile, selectedFile.name, placement, template);
      setSignedPdfBlobUrl(result.blobUrl);
      setDownloadToken(result.downloadToken);

      const job: SigningJob = {
        id: `job-${Date.now()}`,
        documentName: selectedFile.name,
        signerId: currentUser.id,
        signerName: currentUser.displayName,
        status: 'completed',
        createdAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      };
      setCurrentJob(job);

      setIsSigning(false);
      setStep(4);
    } catch (err: any) {
      setIsSigning(false);
      alert('Không thể thực hiện ký số: ' + (err.message || err));
    }
  };

  useEffect(() => {
    return () => {
      if (signedPdfBlobUrl) {
        URL.revokeObjectURL(signedPdfBlobUrl);
      }
    };
  }, [signedPdfBlobUrl]);

  const handleSignNewDoc = () => {
    if (signedPdfBlobUrl) {
      URL.revokeObjectURL(signedPdfBlobUrl);
    }
    setSelectedFile(null);
    setFileBytes(null);
    setSignedPdfBlobUrl(null);
    setDownloadToken(null);
    setCurrentJob(null);
    setTemplate('O1');
    setStep(1);
  };

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', padding: '24px' }}>
      {/* Stepper Header */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
          <div>
            <h1 style={{ fontSize: '24px', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '10px' }}>
              <FileSignature size={28} /> Ký tài liệu PDF nội bộ
            </h1>
            <p style={{ color: 'var(--color-text-muted)', fontSize: '14px' }}>
              Tải tài liệu, định vị khung ký 4:3 và ký số bằng chứng thư cá nhân.
            </p>
          </div>
        </div>

        {/* 3 Step Wizard Navigation */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr',
            gap: '12px',
            background: '#FFFFFF',
            padding: '12px 16px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: step === 1 ? 'var(--color-primary)' : 'var(--color-text-muted)',
              fontWeight: step === 1 ? 600 : 400,
            }}
          >
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                background: step === 1 ? 'var(--color-primary)' : '#E2E8F0',
                color: step === 1 ? '#FFFFFF' : '#475569',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              1
            </div>
            <span>1. Chọn tài liệu PDF</span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: step === 2 ? 'var(--color-primary)' : 'var(--color-text-muted)',
              fontWeight: step === 2 ? 600 : 400,
            }}
          >
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                background: step === 2 ? 'var(--color-primary)' : '#E2E8F0',
                color: step === 2 ? '#FFFFFF' : '#475569',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              2
            </div>
            <span>2. Đặt vùng ký 4:3</span>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: step >= 3 ? 'var(--color-primary)' : 'var(--color-text-muted)',
              fontWeight: step >= 3 ? 600 : 400,
            }}
          >
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                background: step >= 3 ? 'var(--color-primary)' : '#E2E8F0',
                color: step >= 3 ? '#FFFFFF' : '#475569',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              3
            </div>
            <span>3. Xác nhận & Tải kết quả</span>
          </div>
        </div>
      </div>

      {/* Signing Eligibility Check Banner */}
      {!eligibility.eligible && (
        <Alert
          type="warning"
          title="Tài khoản chưa thể ký số"
          message={
            <div>
              {eligibility.reason} <br />
              Vui lòng liên hệ Quản trị viên hệ thống (Admin) để cập nhật mẫu chữ ký 4:3 và gắn chứng thư PFX trước khi thực hiện ký.
            </div>
          }
        />
      )}

      {/* Step 1: Pdf Dropzone */}
      {step === 1 && <PdfDropzone onFileSelected={handleFileSelected} />}

      {/* Step 2: Pdf Viewer & 4:3 Signature Overlay positioning */}
      {step === 2 && fileBytes && selectedFile && (
        <div style={{ height: 'calc(100vh - 280px)', display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <PdfViewer
              pdfFileBytes={fileBytes}
              fileName={selectedFile.name}
              placement={placement}
              user={currentUser}
              cert={cert}
              onPlacementChange={setPlacement}
              template={template}
            />
          </div>

          {/* Action Bar */}
          <div
            style={{
              background: '#FFFFFF',
              borderTop: '1px solid var(--color-border)',
              padding: '14px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              flexWrap: 'wrap',
            }}
          >
            <button onClick={() => setStep(1)} className="btn btn-secondary">
              <ArrowLeft size={16} /> Chọn tệp khác
            </button>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
              Mẫu hiển thị
              <select
                aria-label="Mẫu chữ ký hiển thị"
                value={template}
                onChange={(event) => setTemplate(event.target.value as 'O1' | 'O2' | 'O3')}
                style={{ minHeight: '40px', padding: '6px 10px', borderRadius: '8px', border: '1px solid var(--color-border)', background: '#FFFFFF' }}
              >
                <option value="O1">O1 · Ảnh + ngày giờ (mặc định)</option>
                <option value="O2">O2 · Ảnh + họ tên + ngày giờ</option>
                <option value="O3">O3 · Chỉ ảnh chữ ký</option>
              </select>
            </label>

            <div style={{ fontSize: '13px', color: 'var(--color-text-muted)' }}>
              Kéo góc để đổi kích thước; nội dung sẽ thu phóng cùng khung 4:3.
            </div>

            <button
              onClick={() => setStep(3)}
              disabled={!eligibility.eligible}
              className="btn btn-primary btn-lg"
            >
              Tiếp tục xác nhận <ArrowRight size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Review & Confirmation with Live PDF Preview */}
      {step === 3 && selectedFile && fileBytes && cert && (
        <SigningReview
          fileName={selectedFile.name}
          pdfFileBytes={fileBytes}
          placement={placement}
          user={currentUser}
          cert={cert}
          onBack={() => setStep(2)}
          onConfirmSign={handleConfirmSign}
          isSigning={isSigning}
          template={template}
        />
      )}

      {/* Step 4: Signing Result & Download */}
      {step === 4 && currentJob && (
        <SigningResult
          job={currentJob}
          signedPdfBlobUrl={signedPdfBlobUrl}
          downloadToken={downloadToken}
          onSendSignedPdf={async (recipients) => {
            if (!downloadToken) throw new Error('Liên kết bản ký đã hết hạn.');
            return apiPortalService.deliverSignedDocument(downloadToken, recipients);
          }}
          onSignNewDoc={handleSignNewDoc}
          onGoToLogs={onGoToLogs}
        />
      )}
    </div>
  );
};
