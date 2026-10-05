import React, { useState, useEffect } from 'react';
import type { UserProfile, CertificateSummary, SignaturePlacement, SigningJob } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { PdfDropzone } from '../components/sign/PdfDropzone';
import { PdfViewer } from '../components/sign/PdfViewer';
import { SigningReview } from '../components/sign/SigningReview';
import { SigningResult } from '../components/sign/SigningResult';
import { Alert } from '../components/common/Alert';
import { FeedbackModal } from '../components/common/FeedbackModal';
import { SigningAccessRequest } from '../components/common/SigningAccessRequest';
import { ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-react';

interface SignPageProps {
  currentUser: UserProfile;
  onGoToLogs: () => void;
}

export const SignPage: React.FC<SignPageProps> = ({ currentUser, onGoToLogs }) => {
  const [signError, setSignError] = useState<string | null>(null);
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
  const [eligibility, setEligibility] = useState<{ eligible: boolean; reason?: string }>({ eligible: false, reason: 'Đang kiểm tra điều kiện ký…' });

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
      setSignError('Không thể thực hiện ký số: ' + (err.message || err));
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
    <div className={`sign-page sign-page-${step === 1 ? 'upload' : step === 2 ? 'placement' : step === 3 ? 'review' : 'result'}`}>
      <FeedbackModal message={signError} onClose={() => setSignError(null)} title="Không thể ký tài liệu" />
      <div className="page-heading">
        <div><span className="eyebrow">KHÔNG GIAN KÝ SỐ</span><h1>Ký tài liệu PDF</h1><p>Chọn tài liệu, đặt chữ ký và xác nhận bằng chứng thư của bạn.</p></div>
        <span className="badge badge-neutral"><ShieldCheck size={14} /> Tài liệu nội bộ</span>
      </div>
      <div className="sign-steps" aria-label="Các bước ký tài liệu">
        {[{ number: 1, label: 'Tải PDF' }, { number: 2, label: 'Đặt chữ ký' }, { number: 3, label: 'Xác nhận' }].map(item => (
          <div key={item.number} className={`sign-step${Math.min(step, 3) === item.number ? ' active' : ''}`} aria-current={Math.min(step, 3) === item.number ? 'step' : undefined}><span>{item.number}</span>{item.label}</div>
        ))}
      </div>
      {!eligibility.eligible && <Alert type="warning" title="Tài khoản chưa thể ký số" message={<div>{eligibility.reason}<br />Vui lòng liên hệ Quản trị viên để kiểm tra ảnh chữ ký, chứng thư PFX và quyền ký.{!currentUser.signingEnabled && <SigningAccessRequest userId={currentUser.id}/>}</div>} />}
      {step === 1 && <section className="sign-upload-panel" aria-label="Chọn tài liệu cần ký">
        {eligibility.eligible && <div className="upload-readiness"><ShieldCheck size={20} />Ảnh chữ ký và chứng thư đã sẵn sàng · {currentUser.displayName}</div>}
        <PdfDropzone onFileSelected={handleFileSelected} />
        <p className="upload-privacy-note">Tài liệu chỉ được xử lý tạm thời, không lưu lâu dài trên hệ thống.</p>
      </section>}
      {step === 2 && fileBytes && selectedFile && <>
        <div className="sign-workspace">
          <PdfViewer pdfFileBytes={fileBytes} fileName={selectedFile.name} placement={placement} user={currentUser} cert={cert}
            onPlacementChange={setPlacement} template={template} onTemplateChange={setTemplate} />
        </div>
        <div className="sign-action-bar">
          <button onClick={() => setStep(1)} className="btn btn-secondary"><ArrowLeft size={16} /> Chọn tệp khác</button>
          <p>Khung nét đứt chỉ để định vị, không xuất hiện trong PDF đã ký.</p>
          <button onClick={() => setStep(3)} disabled={!eligibility.eligible} className="btn btn-primary btn-lg">Tiếp tục xác nhận <ArrowRight size={18} /></button>
        </div>
      </>}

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
