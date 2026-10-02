import React, { useState } from 'react';
import { UploadCloud, FileText, Sparkles } from 'lucide-react';
import { pdfjsLib } from '../../services/pdfWorker';
import { Alert } from '../common/Alert';
import { SAMPLE_PDF_BASE64 } from '../../data/samplePdfData';

interface PdfDropzoneProps {
  onFileSelected: (file: File, bytes: Uint8Array, pageCount: number) => void;
}

export const PdfDropzone: React.FC<PdfDropzoneProps> = ({ onFileSelected }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const processFileBytes = async (file: File, fileBytes: Uint8Array) => {
    setIsLoading(true);

    try {
      const loadingTask = pdfjsLib.getDocument({ data: fileBytes.slice() });
      const pdfDoc = await loadingTask.promise;

      const pageCount = pdfDoc.numPages;

      const MAX_PAGES = 100;
      if (pageCount > MAX_PAGES) {
        setErrorMessage(`Số trang PDF (${pageCount} trang) vượt quá giới hạn demo (${MAX_PAGES} trang).`);
        setIsLoading(false);
        return;
      }

      setIsLoading(false);
      onFileSelected(file, fileBytes.slice(), pageCount);
    } catch (err: any) {
      setIsLoading(false);
      if (err.name === 'PasswordException') {
        setErrorMessage('Tệp PDF có bảo vệ bằng mật khẩu. Prototype chưa hỗ trợ tệp mã hóa.');
      } else {
        setErrorMessage(`Không thể đọc tệp PDF. Tệp có thể bị hỏng hoặc không đúng chuẩn: ${err.message || err}`);
      }
    }
  };

  const processFile = async (file: File) => {
    setErrorMessage(null);

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Định dạng tệp không hợp lệ. Vui lòng chọn tệp PDF (.pdf).');
      return;
    }

    const MAX_SIZE_MB = 20;
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setErrorMessage(`Dung lượng file vượt quá giới hạn demo (${MAX_SIZE_MB} MB). Vui lòng chọn file nhỏ hơn.`);
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const fileBytes = new Uint8Array(buffer);
      await processFileBytes(file, fileBytes);
    } catch (err: any) {
      setErrorMessage(`Không thể đọc tệp PDF: ${err.message || err}`);
    }
  };

  // Instant 1-Click Sample PDF loader using embedded SAMPLE_PDF_BASE64
  const handleLoadSamplePdf = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      // Decode Base64 to Uint8Array
      const binaryString = atob(SAMPLE_PDF_BASE64);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }

      const sampleFile = new File([bytes], 'Weekly report week 27, 2026 - All Sales [2].pdf', {
        type: 'application/pdf',
      });
      await processFileBytes(sampleFile, bytes);
    } catch (err: any) {
      setIsLoading(false);
      setErrorMessage('Lỗi nạp tệp PDF mẫu: ' + (err.message || err));
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  return (
    <div style={{ maxWidth: '720px', margin: '32px auto' }}>
      {errorMessage && <Alert type="error" title="Lỗi chọn tệp" message={errorMessage} />}

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        style={{
          border: `2px dashed ${isDragging ? 'var(--color-primary)' : 'var(--color-border-strong)'}`,
          borderRadius: 'var(--radius-lg)',
          padding: '48px 32px',
          textAlign: 'center',
          backgroundColor: isDragging ? 'var(--color-primary-light)' : '#FFFFFF',
          transition: 'all var(--transition-fast)',
          cursor: 'pointer',
          boxShadow: 'var(--shadow-sm)',
        }}
        onClick={() => document.getElementById('pdf-file-input')?.click()}
      >
        <input
          id="pdf-file-input"
          type="file"
          accept=".pdf,application/pdf"
          style={{ display: 'none' }}
          onChange={handleFileInputChange}
        />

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
            marginBottom: '16px',
          }}
        >
          <UploadCloud size={32} />
        </div>

        <h3 style={{ fontSize: '18px', color: 'var(--color-text-main)', marginBottom: '8px' }}>
          Tải tài liệu PDF cần ký
        </h3>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '20px' }}>
          Kéo thả tệp PDF vào đây hoặc bấm để chọn tệp từ máy tính cá nhân
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: 'var(--color-text-light)',
              background: '#F8FAFC',
              padding: '6px 12px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--color-border)',
            }}
          >
            <FileText size={14} />
            <span>Hỗ trợ tệp PDF tối đa 20 MB / 100 trang. Xử lý cục bộ tại trình duyệt client.</span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleLoadSamplePdf();
            }}
            className="btn btn-outline-primary btn-sm"
            style={{ marginTop: '8px' }}
          >
            <Sparkles size={14} /> Nạp thử file PDF mẫu: "Weekly report week 27, 2026 - All Sales [2].pdf"
          </button>
        </div>
      </div>

      {isLoading && (
        <div style={{ textAlign: 'center', marginTop: '16px', color: 'var(--color-primary)' }}>
          Đang phân tích tệp PDF...
        </div>
      )}
    </div>
  );
};
