import { useState, useEffect } from 'react';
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

export function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  const [activeRoute, setActiveRoute] = useState<string>('/sign');
  useEffect(() => {
    apiPortalService.getCurrentUser().then((user) => {
      setCurrentUser(user);
      if (user) setActiveRoute(user.roles.includes('Signer') ? '/sign' : '/admin/users');
    }).finally(() => setIsRestoringSession(false));
  }, []);

  const handleLoginSuccess = (user: UserProfile) => {
    setCurrentUser(user);
    if (user.roles.includes('Signer')) {
      setActiveRoute('/sign');
    } else if (user.roles.includes('Admin')) {
      setActiveRoute('/admin/users');
    }
  };

  const handleLogout = () => {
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
        return <AccountSecurityPage authSource={currentUser.authSource} />;

      case '/sign':
        if (!isSigner) return <ForbiddenPage onGoHome={() => setActiveRoute('/admin/users')} />;
        return <SignPage currentUser={currentUser} onGoToLogs={() => setActiveRoute('/signing-log')} />;

      case '/signing-log':
        return <SigningLogPage currentUser={currentUser} />;

      case '/admin/users':
        if (!isAdmin) return <ForbiddenPage onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminUsersPage currentUser={currentUser} />;

      case '/admin/audit':
        if (!isAdmin) return <ForbiddenPage onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminAuditPage />;

      case '/admin/mail':
        if (!isAdmin) return <ForbiddenPage onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminMailSettingsPage />;

      case '/admin/directory':
        if (!isAdmin) return <ForbiddenPage onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminDirectorySettingsPage />;

      case '/admin/notifications':
        if (!isAdmin) return <ForbiddenPage onGoHome={() => setActiveRoute('/sign')} />;
        return <AdminNotificationSettingsPage />;

      case '/403':
        return <ForbiddenPage onGoHome={() => setActiveRoute(isSigner ? '/sign' : '/admin/users')} />;

      default:
        if (isSigner) return <SignPage currentUser={currentUser} onGoToLogs={() => setActiveRoute('/signing-log')} />;
        if (isAdmin) return <AdminUsersPage currentUser={currentUser} />;
        return <ForbiddenPage onGoHome={() => setActiveRoute('/login')} />;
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
