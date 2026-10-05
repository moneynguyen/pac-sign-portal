// Isolated visual/interaction fixture. No live auth, PFX, DB mutations or outbound email.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PDFDocument } from 'pdf-lib';
import { Header } from '../src/components/common/Header';
import { PdfViewer } from '../src/components/sign/PdfViewer';
import { SigningReview } from '../src/components/sign/SigningReview';
import { SigningResult } from '../src/components/sign/SigningResult';
import { SignPage } from '../src/pages/SignPage';
import { AdminUsersPage } from '../src/pages/AdminUsersPage';
import { SigningLogPage } from '../src/pages/SigningLogPage';
import { AdminNotificationSettingsPage } from '../src/pages/AdminNotificationSettingsPage';
import { AccountSecurityPage } from '../src/pages/AccountSecurityPage';
import { ForbiddenPage } from '../src/pages/ForbiddenPage';
import { apiPortalService } from '../src/services/apiPortalService';
import type { UserProfile, CertificateSummary, EmailTemplateRecord } from '../src/types/portal';
import '../src/styles/tokens.css';
import '../src/styles/portal.css';

const pdf = await PDFDocument.create();
const page = pdf.addPage([900, 600]);
page.drawText('INTERNAL REPORT - SYNTHETIC UI TEST', { x: 50, y: 520, size: 18 });
page.drawText('No production data, certificate or digital signature.', { x: 50, y: 480, size: 12 });
page.drawText('Approved by:', { x: 730, y: 170, size: 14 });
pdf.addPage([300, 400]).drawText('Small second page', { x: 30, y: 300, size: 14 });
const bytes = await pdf.save();
const avatarUrl = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="100"><path d="M20 75 Q65 5 95 55 T155 30 L120 70 L220 20" fill="none" stroke="#295cab" stroke-width="3"/></svg>');
const user: UserProfile = { id: 'fixture', username: 'minhan', displayName: 'Minh An', email: 'fixture@example.test', department: 'Kiểm thử', roles: ['Signer'], hasCroppedAvatar: true, avatarUrl, signingEnabled: true, isLocked: false, authSource: 'local' };
const admin: UserProfile = { ...user, id: 'fixture-admin', username: 'admin-fixture', displayName: 'Quản trị kiểm thử', roles: ['Admin'], signingEnabled: false };
const cert: CertificateSummary = { id: 'fixture-cert', userId: user.id, subject: 'CN=Minh An (synthetic)', issuer: 'UI fixture', serial: 'TEST-0000000000000000', validFrom: '2026-01-01', validTo: '2027-01-01', status: 'valid', hasPrivateKey: true, readyForSigning: true };
let fixtureUsers: UserProfile[] = [user, admin, { ...user, id: 'fixture-disabled', username: 'disabled', displayName: 'Chưa thiết lập', hasCroppedAvatar: false, avatarUrl: null, signingEnabled: false },
  { ...user, id: 'fixture-ad', username: 'domain-fixture', displayName: 'Người dùng AD', email: 'domain@example.test', department: 'Kinh doanh', authSource: 'ldap', roles: [], signingEnabled: false }];
apiPortalService.getUsers = async () => fixtureUsers;
apiPortalService.getCertificate = async id => id === user.id ? cert : null;
apiPortalService.getMyCertificate = async () => cert;
const blocked = async (): Promise<never> => { throw new Error('Fixture: thao tác backend bị chặn, không thay đổi dữ liệu thật.'); };
apiPortalService.createUser = blocked;
apiPortalService.setSignerRole = async (id, enabled) => {
  if (new URLSearchParams(location.search).get('role') !== 'success') return blocked();
  fixtureUsers = fixtureUsers.map(profile => profile.id !== id ? profile : {
    ...profile, roles: enabled ? [...new Set([...profile.roles, 'Signer' as const])] : profile.roles.filter(role => role !== 'Signer'),
    signingEnabled: enabled ? profile.signingEnabled : false,
  });
};
apiPortalService.deleteUser = async (id, confirmation) => {
  if (new URLSearchParams(location.search).get('delete') !== 'success') return blocked();
  const target = fixtureUsers.find(profile => profile.id === id);
  if (!target || target.username !== confirmation || id === admin.id) throw new Error('Fixture: invalid deletion');
  fixtureUsers = fixtureUsers.filter(profile => profile.id !== id);
};
apiPortalService.resetPassword = blocked;
apiPortalService.updateUserAvatar = blocked;
apiPortalService.importCertificate = blocked;
apiPortalService.toggleLockUser = blocked;
apiPortalService.setUserMfa = blocked;
apiPortalService.resetUserMfa = blocked;
apiPortalService.toggleSigningEnabled = blocked;
apiPortalService.signPdfDocument = blocked;
apiPortalService.getMfaStatus = async () => ({ required: false, enrolled: false, recoveryCodesRemaining: 0 });
let accessSentAt:string|null=null;
apiPortalService.getSigningAccessRequestStatus=async()=>({active:false,canRequest:!accessSentAt,pending:false,lastSentAt:accessSentAt,nextAllowedAt:accessSentAt?new Date(new Date(accessSentAt).getTime()+86400000).toISOString():null});
apiPortalService.requestSigningAccess=async()=>{
  if(new URLSearchParams(location.search).get('access')!=='success')return {...await apiPortalService.getSigningAccessRequestStatus(),sent:false,message:'Fixture: chưa cấu hình SMTP. Không gửi email thật.'};
  accessSentAt=new Date().toISOString();
  return {...await apiPortalService.getSigningAccessRequestStatus(),sent:true,message:'Đã gửi yêu cầu đến Admin.'};
};
apiPortalService.updateMyAvatar = async image => {
  if (new URLSearchParams(location.search).get('avatar') !== 'success') return blocked();
  if (!image.startsWith('data:image/png;base64,')) throw new Error('Invalid fixture avatar');
};
apiPortalService.getSigningLogs = async dates => [{ id: 'fixture-log', fileName: dates?.fromDate ? `Lọc từ ${dates.fromDate} đến ${dates.toDate || 'hiện tại'}.pdf` : 'Báo cáo kiểm thử.pdf', signerId: user.id, signerDisplayName: user.displayName, signerUsername: user.username, signedAt: '15:00:00 02/10/2026', status: 'SUCCESS' }];
let fixtureTemplate: EmailTemplateRecord = { templateId: 'signSuccess', name: 'Ký thành công (kiểm thử)', subject: 'Đã ký {{fileName}}', textBody: 'Xin chào {{signerName}}', htmlBody: '<h2>Xin chào {{signerName}}</h2>', format: 'html', updatedAt: '2026-10-02' };
apiPortalService.getNotificationSettings = async () => ({ policy: { recipients: [], events: { signSuccess: false, loginFailure: false, emailFailure: false, ldapFailure: false, mfaAdminReset: false }, loginFailureThreshold: 5, loginWindowMinutes: 15, cooldownMinutes: 30, autoAttachSignedPdf: false, deliveryAllowedDomains: [], updatedAt: null }, templates: [fixtureTemplate] });
apiPortalService.saveNotificationSettings = blocked;
apiPortalService.saveEmailTemplate = async (_id, payload) => {
  // UI response fixture only. Real conversion and delivery are tested in backend tests.
  if (new URLSearchParams(location.search).get('email') !== 'success') return blocked();
  const text = payload.format === 'text' ? payload.text : new DOMParser().parseFromString(payload.html, 'text/html').body.textContent || '';
  const html = payload.format === 'html' ? payload.html : `<p>${text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!).replace(/\r\n?|\n/g, '<br>')}</p>`;
  fixtureTemplate = { ...fixtureTemplate, subject: payload.subject, textBody: text, htmlBody: html, format: payload.format };
  return fixtureTemplate;
};

function UiSmoke() {
  const fixtureParams = new URLSearchParams(location.search);
  const clean = fixtureParams.get('clean') === '1';
  const [mode, setMode] = useState(fixtureParams.get('mode') || 'placement');
  const [placement, setPlacement] = useState({ pageIndex: 0, x: 730, y: 430, width: 144, height: 108, pageRotation: 0 as const });
  const [template, setTemplate] = useState<'O1' | 'O2' | 'O3'>('O1');
  const [accountUser, setAccountUser] = useState(user);
  const profile = ['admin', 'logs', 'notifications'].includes(mode) ? admin : user;
  return <div className="portal-app portal-authenticated">
    <Header currentUser={profile} activeRoute={mode === 'admin' ? '/admin/users' : '/sign'} onNavigate={route => setMode(route === '/admin/users' ? 'admin' : 'upload')} onLogout={() => {}} />
    <main className="portal-main">
      <div style={{ padding: 12, display: clean ? 'none' : 'flex', flexWrap: 'wrap', gap: 8, background: '#fff' }} aria-label="Fixture controls">
        {['upload', 'placement', 'review', 'result', 'admin'].map(value => <button className="btn btn-secondary" key={value} onClick={() => setMode(value)}>{value}</button>)}
      </div>
      {mode === 'upload' && <SignPage currentUser={user} onGoToLogs={() => {}} />}
      {mode === 'placement' && <div className="sign-page"><div className="page-heading"><div><h1>Đặt chữ ký</h1><p>Tài liệu PDF kiểm thử · Trang 1 / 2</p></div></div><div className="sign-workspace"><PdfViewer pdfFileBytes={bytes} fileName="Bao_cao_kiem_thu.pdf" placement={placement} user={user} cert={cert} template={template} onPlacementChange={setPlacement} onTemplateChange={setTemplate} /></div><div className="sign-action-bar"><button className="btn btn-secondary" onClick={() => setMode('upload')}>Chọn tệp khác</button><button className="btn btn-primary" onClick={() => setMode('review')}>Tiếp tục xác nhận</button></div><output style={{ display: clean ? 'none' : 'block', overflowWrap: 'anywhere', fontSize: 12 }} aria-label="Placement result">{JSON.stringify(placement)}</output></div>}
      {mode === 'review' && <div className="sign-page"><SigningReview fileName="Bao_cao_kiem_thu.pdf" pdfFileBytes={bytes} placement={placement} user={user} cert={cert} template={template} onBack={() => setMode('placement')} onConfirmSign={() => setMode('result')} isSigning={false} /></div>}
      {mode === 'result' && <div className="sign-page"><SigningResult job={{ id: 'fixture', documentName: 'Bao_cao_kiem_thu.pdf', signerId: user.id, signerName: user.displayName, status: 'completed', createdAt: new Date().toISOString() }} signedPdfBlobUrl={null} downloadToken="fixture" onSendSignedPdf={async () => { throw new Error('Fixture: lỗi email giả lập — không gửi mail thật.'); }} onSignNewDoc={() => setMode('upload')} onGoToLogs={() => {}} /></div>}
      {mode === 'admin' && <AdminUsersPage currentUser={admin} />}
      {mode === 'forbidden' && <ForbiddenPage currentUser={{...user,roles:[],signingEnabled:false}} onGoHome={()=>setMode('upload')}/>}
      {mode === 'logs' && <SigningLogPage currentUser={admin} />}
      {mode === 'notifications' && <AdminNotificationSettingsPage />}
      {mode === 'security' && <AccountSecurityPage currentUser={accountUser} onUserUpdated={setAccountUser} />}
    </main>
    <footer className="portal-footer" style={{ borderTop: '1px solid var(--color-border)', backgroundColor: '#FFFFFF', padding: '16px 24px', textAlign: 'center', fontSize: '12px', color: 'var(--color-text-muted)', marginTop: 'auto' }}>
      <div>© 2026 <strong>Phú Hưng Assurance</strong> — Cổng ký số tài liệu nội bộ.</div>
      <div style={{ fontSize: '11px', marginTop: '4px', color: 'var(--color-text-light)' }}>Hệ thống ký PDF thử nghiệm • Giới hạn 20MB/100 trang • Vùng ký cố định 4:3 • Xử lý file tạm không lưu đĩa server</div>
    </footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><UiSmoke /></StrictMode>);
