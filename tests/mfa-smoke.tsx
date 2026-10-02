// Synthetic UI fixture only: does not create credentials or change real accounts.
import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MfaEnrollmentPage } from '../src/pages/MfaEnrollmentPage';
import { apiPortalService } from '../src/services/apiPortalService';
import '../src/index.css';
import '../src/styles/tokens.css';
apiPortalService.startMfaEnrollment = async () => ({
  secret: 'JBSWY3DPEHPK3PXP',
  otpauthUri: 'otpauth://totp/PAC%20Sign%20Portal:fixture?secret=JBSWY3DPEHPK3PXP&issuer=PAC%20Sign%20Portal&digits=6&period=30',
  expiresAt: Date.now() + 600_000,
});
apiPortalService.confirmMfaEnrollment = async () => { throw new Error('OTP kiểm thử không đúng. Vui lòng thử lại.'); };
createRoot(document.getElementById('root')!).render(<StrictMode><MfaEnrollmentPage onComplete={async () => {}} onCancel={() => {}} /></StrictMode>);
