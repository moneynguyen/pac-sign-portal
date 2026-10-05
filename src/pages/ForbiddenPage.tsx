import React from 'react';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import type { UserProfile } from '../types/portal';
import { SigningAccessRequest } from '../components/common/SigningAccessRequest';

interface ForbiddenPageProps {
  onGoHome: () => void;
  currentUser?: UserProfile;
}

export const ForbiddenPage: React.FC<ForbiddenPageProps> = ({ onGoHome, currentUser }) => {
  const needsSigningAccess = currentUser && (!currentUser.roles.includes('Signer') || !currentUser.signingEnabled);
  return (
    <div style={{ minHeight: 'calc(100vh - 120px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px' }}>
      <div className="card" style={{ maxWidth: '500px', textAlign: 'center', padding: '40px 24px' }}>
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '16px',
            border: '1px solid #FECACA',
          }}
        >
          <ShieldAlert size={36} />
        </div>

        <h2 style={{ fontSize: '22px', color: 'var(--color-text-main)', marginBottom: '8px' }}>
          403 — Không có quyền truy cập
        </h2>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '14px', marginBottom: '24px' }}>
          Tài khoản hiện tại của bạn không có vai trò phù hợp để truy cập khu vực này. Vui lòng liên hệ Admin nếu bạn cần cấp quyền.
        </p>

        {needsSigningAccess ? <SigningAccessRequest userId={currentUser.id}/> : <button onClick={onGoHome} className="btn btn-primary btn-lg">
          <ArrowLeft size={18} /> Quay lại trang chính
        </button>}
      </div>
    </div>
  );
};
