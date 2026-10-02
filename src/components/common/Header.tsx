import { useState } from 'react';
import type { UserProfile } from '../../types/portal';
import { FileSignature, ShieldCheck, History, LogOut, Users, Mail, Bell, Network, KeyRound, Menu } from 'lucide-react';
import { Brand } from './Brand';
import { Modal } from './Modal';

interface HeaderProps {
  currentUser: UserProfile | null;
  activeRoute: string;
  onNavigate: (route: string) => void;
  onLogout: () => void;
}

export function Header({ currentUser, activeRoute, onNavigate, onLogout }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = currentUser?.roles.includes('Admin');
  const isSigner = currentUser?.roles.includes('Signer');
  const destinations = [
    ...(isSigner ? [{ route: '/sign', label: 'Ký tài liệu', icon: FileSignature }] : []),
    ...(currentUser ? [{ route: '/signing-log', label: 'Nhật ký ký', icon: History }] : []),
    ...(isAdmin ? [
      { route: '/admin/users', label: 'Người dùng', icon: Users },
      { route: '/admin/directory', label: 'LDAP / AD', icon: Network },
      { route: '/admin/mail', label: 'Cấu hình email', icon: Mail },
      { route: '/admin/notifications', label: 'Thông báo', icon: Bell },
      { route: '/admin/audit', label: 'Nhật ký quản trị', icon: ShieldCheck },
    ] : []),
    ...(currentUser ? [{ route: '/account/security', label: 'Bảo mật tài khoản', icon: KeyRound }] : []),
  ];
  const navigate = (route: string) => { onNavigate(route); setMenuOpen(false); };
  return <>
    {currentUser && <aside className="portal-sidebar">
      <button className="brand-home" onClick={() => navigate(isSigner ? '/sign' : '/admin/users')} aria-label="Trang chủ"><Brand /></button>
      <div className="sidebar-caption">{isAdmin ? 'QUẢN TRỊ HỆ THỐNG' : 'KHÔNG GIAN LÀM VIỆC'}</div>
      <nav aria-label="Điều hướng chính">
        {destinations.map(({ route, label, icon: Icon }) => <button key={route} type="button"
          className={`portal-nav-item${activeRoute === route ? ' active' : ''}`}
          aria-current={activeRoute === route ? 'page' : undefined} onClick={() => navigate(route)}><Icon size={19} />{label}</button>)}
      </nav>
      <div className="sidebar-note"><ShieldCheck size={20} /><span>Ký số bằng chứng thư cá nhân.<br />Không lưu tài liệu lâu dài.</span></div>
    </aside>}
    <header className={`portal-topbar${currentUser ? '' : ' portal-topbar-public'}`}>
      <div className="topbar-heading">
        {currentUser && <button className="btn btn-secondary mobile-menu-toggle" aria-label="Mở menu điều hướng" aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen(true)}><Menu size={20} /></button>}
        <button className="brand-home topbar-brand" aria-label="Trang chủ" onClick={() => navigate(currentUser ? (isSigner ? '/sign' : '/admin/users') : '/login')}><Brand compact /></button>
        {currentUser && <div className="desktop-page-label"><span>PHÚ HƯNG ASSURANCE</span><strong>{destinations.find(item => item.route === activeRoute)?.label || 'Cổng ký số'}</strong></div>}
      </div>
      {currentUser ? <div className="topbar-user">
        <div className="user-avatar" aria-hidden="true">{currentUser.displayName.trim().split(/\s+/).slice(-2).map(word => word[0]).join('')}</div>
        <div className="user-status"><strong>{currentUser.displayName}</strong><span>{isAdmin ? 'Quản trị viên' : 'Người ký'}{isSigner ? ` · ${currentUser.signingEnabled ? 'Sẵn sàng ký' : 'Chưa cấp quyền ký'}` : ''}</span></div>
        <button className="btn btn-secondary logout-button" aria-label="Đăng xuất" onClick={onLogout}><LogOut size={18} /><span>Đăng xuất</span></button>
      </div> : <div className="public-login-links">
        <button className="btn btn-secondary" onClick={() => navigate('/login')}>Người dùng</button>
        <button className="btn btn-primary" onClick={() => navigate('/admin/login')}>Quản trị viên</button>
      </div>}
    </header>
    {currentUser && menuOpen && <Modal isOpen title="Menu điều hướng" onClose={() => setMenuOpen(false)} maxWidth="400px">
      <section id="mobile-navigation" aria-label="Menu điều hướng">
        <div className="mobile-menu-heading"><Brand compact /></div>
        <nav aria-label="Điều hướng mobile">{destinations.map(({ route, label, icon: Icon }) => <button key={route} className={`portal-nav-item${activeRoute === route ? ' active' : ''}`} aria-current={activeRoute === route ? 'page' : undefined} onClick={() => navigate(route)}><Icon size={20} />{label}</button>)}</nav>
      </section>
    </Modal>}
  </>;
}
