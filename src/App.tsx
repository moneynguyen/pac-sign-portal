import { useState, useEffect, useRef } from 'react';
import './styles/tokens.css';
import './styles/portal.css';
import type { UserProfile } from './types/portal';
import { apiPortalService } from './services/apiPortalService';
import { Header } from './components/common/Header';
import { LoginPage } from './pages/LoginPage';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { SignPage } from './pages/SignPage';
import { SigningLogPage } from './pages/SigningLogPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminAuditPage } from './pages/AdminAuditPage';
import { AdminMailSettingsPage } from './pages/AdminMailSettingsPage';
import { AdminNotificationSettingsPage } from './pages/AdminNotificationSettingsPage';
import { ForbiddenPage } from './pages/ForbiddenPage';
import { AdminDirectorySettingsPage } from './pages/AdminDirectorySettingsPage';
import { AccountSecurityPage } from './pages/AccountSecurityPage';
import { MfaEnrollmentPage } from './pages/MfaEnrollmentPage';
import { Modal } from './components/common/Modal';
import { startIdleSessionMonitor, SESSION_EXPIRED_EVENT } from './services/idleSession';

export function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [imageReminderOpen, setImageReminderOpen] = useState(false);
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);
  const [activeRoute, setActiveRoute] = useState<string>('/sign');
  const sessionAccountId = currentUser?.id;
  useEffect(() => {
    if (!sessionAccountId) return;
    let expired=false;
    const expire=()=>{
      if(expired)return;expired=true;
      setImageReminderOpen(false);setCurrentUser(null);setActiveRoute('/login');
      setSessionExpiredOpen(true);
      void apiPortalService.logout();
    };
    const stop=startIdleSessionMonitor(()=>apiPortalService.recordSessionActivity(),expire);
    window.addEventListener(SESSION_EXPIRED_EVENT,expire);
    return ()=>{stop();window.removeEventListener(SESSION_EXPIRED_EVENT,expire);};
  },[sessionAccountId]);
  const reminderUserId = useRef<string | undefined>(undefined);
  const reminderAccountId = currentUser?.id;
  const reminderNeedsPassword = currentUser?.mustChangePassword;
  const reminderNeedsMfa = currentUser?.mustEnrollMfa;
  useEffect(() => {
    reminderUserId.current = reminderAccountId;
    if (!reminderAccountId || reminderNeedsPassword || reminderNeedsMfa) return;
    const userId = reminderAccountId;
    apiPortalService.consumeSignatureImageReminder().then(show => {
      if (show && reminderUserId.current === userId) setImageReminderOpen(true);
    }).catch(() => { /* A failed optional reminder never blocks login. */ });
    return () => { reminderUserId.current = undefined; };
  }, [reminderAccountId, reminderNeedsPassword, reminderNeedsMfa]);

  useEffect(() => {
    apiPortalService.getCurrentUser().then((user) => {
      setCurrentUser(user);
      if (user) setActiveRoute(user.roles.includes('Signer') ? '/sign' : '/admin/users');
    }).finally(() => setIsRestoringSession(false));
  }, []);

  const handleLoginSuccess = (user: UserProfile) => {
    setSessionExpiredOpen(false);
    setCurrentUser(user);
    if (user.roles.includes('Signer')) {
      setActiveRoute('/sign');
    } else if (user.roles.includes('Admin')) {
      setActiveRoute('/admin/users');
    }
  };

  const handleLogout = () => {
    setImageReminderOpen(false);
    apiPortalService.logout();
    setCurrentUser(null);
    setActiveRoute('/login');
  };

  const handleNavigate = (route: string) => {
    setActiveRoute(route);
  };

  const renderContent = () => {
    if (isRestoringSession) return <div style={{ padding: '48px', textAlign: 'center' }}>Đang khôi phục phiên đăng nhập...</div>;
    if (!currentUser) {
      if (activeRoute === '/admin/login') {
        return <AdminLoginPage onLoginSuccess={handleLoginSuccess} onNavigateUserLogin={() => setActiveRoute('/login')} />;
      }
      return <LoginPage onLoginSuccess={handleLoginSuccess} onNavigateAdminLogin={() => setActiveRoute('/admin/login')} />;
    }

    if (currentUser.mustChangePassword) return <LoginPage initialPendingUser={currentUser} onLoginSuccess={handleLoginSuccess} onNavigateAdminLogin={() => setActiveRoute('/admin/login')} />;
    const isSigner = currentUser.roles.includes('Signer');
    const isAdmin = currentUser.roles.includes('Admin');
    if (currentUser.mustEnrollMfa) return <MfaEnrollmentPage onCancel={handleLogout} onComplete={async () => {
      const user = await apiPortalService.getCurrentUser();
      if (!user || user.mustEnrollMfa || user.mustChangePassword) throw new Error('Incomplete login');
      handleLoginSuccess(user);
    }} />;

    switch (activeRoute) {
      case '/account/security':
        return <AccountSecurityPage authSource={currentUser.authSource} currentUser={currentUser} onUserUpdated={setCurrentUser} />;

      case '/sign':
        if (!isSigner) return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/admin/users')} />;
        return <SignPage currentUser={currentUser} onGoToLogs={() => setActiveRoute('/signing-log')} />;

      case '/signing-log':
        return <SigningLogPage currentUser={currentUser} />;

      case '/admin/users':
        if (!isAdmin) return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminUsersPage currentUser={currentUser} />;

      case '/admin/audit':
        if (!isAdmin) return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminAuditPage />;

      case '/admin/mail':
        if (!isAdmin) return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminMailSettingsPage />;

      case '/admin/directory':
        if (!isAdmin) return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminDirectorySettingsPage />;

      case '/admin/notifications':
        if (!isAdmin) return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminNotificationSettingsPage />;

      case '/403':
        return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute(isSigner ? '/sign' : '/admin/users')} />;

      default:
        if (isSigner) return <SignPage currentUser={currentUser} onGoToLogs={() => setActiveRoute('/signing-log')} />;
        if (isAdmin) return <AdminUsersPage currentUser={currentUser} />;
        return <ForbiddenPage currentUser={currentUser} onGoHome={() => setActiveRoute('/login')} />;
    }
  };

  return (
    <div className={`portal-app${currentUser && !currentUser.mustChangePassword && !currentUser.mustEnrollMfa ? ' portal-authenticated' : ''}`}>
      <a className="skip-link" href="#main-content">Bỏ qua menu, tới nội dung</a>
      <Header
        currentUser={currentUser?.mustChangePassword || currentUser?.mustEnrollMfa ? null : currentUser}
        activeRoute={activeRoute}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
      />
      <main className="portal-main" id="main-content">{renderContent()}</main>
      <Modal isOpen={sessionExpiredOpen} onClose={()=>setSessionExpiredOpen(false)} title="Phiên đăng nhập đã hết hạn">
        <p>Phiên đăng nhập đã hết hạn do không hoạt động trong 30 phút hoặc đã đạt thời gian tối đa. Vui lòng đăng nhập lại.</p>
      </Modal>
      <Modal isOpen={imageReminderOpen && Boolean(currentUser) && !currentUser?.mustChangePassword && !currentUser?.mustEnrollMfa} onClose={() => setImageReminderOpen(false)} title="Cập nhật ảnh chữ ký">
        <p>Vui lòng vào phần Bảo mật tài khoản để cập nhật lại ảnh chữ ký.</p>
        <button type="button" className="btn btn-primary" style={{marginTop:16}} onClick={() => {setImageReminderOpen(false); setActiveRoute('/account/security');}}>Đến Bảo mật tài khoản</button>
      </Modal>

      <footer
        className="portal-footer"
        style={{
          borderTop: '1px solid var(--color-border)',
          backgroundColor: '#FFFFFF',
          padding: '16px 24px',
          textAlign: 'center',
          fontSize: '12px',
          color: 'var(--color-text-muted)',
          marginTop: 'auto',
        }}
      >
        <div>
          © 2026 <strong>Phú Hưng Assurance</strong> — Cổng ký số tài liệu nội bộ.
        </div>
        <div style={{ fontSize: '11px', marginTop: '4px', color: 'var(--color-text-light)' }}>
          Hệ thống ký PDF thử nghiệm • Giới hạn 20MB/100 trang • Vùng ký cố định 4:3 • Xử lý file tạm không lưu đĩa server
        </div>
      </footer>
    </div>
  );
}
export default App;
