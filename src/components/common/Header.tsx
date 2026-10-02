import React from 'react';
import type { UserProfile } from '../../types/portal';
import { FileSignature, ShieldCheck, History, LogOut, User, Users, Lock, Mail, Bell, Network, KeyRound } from 'lucide-react';

interface HeaderProps {
  currentUser: UserProfile | null;
  activeRoute: string;
  onNavigate: (route: string) => void;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentUser,
  activeRoute,
  onNavigate,
  onLogout,
}) => {
  const isAdmin = currentUser?.roles.includes('Admin');
  const isSigner = currentUser?.roles.includes('Signer');

  return (
    <header style={{ background: '#FFFFFF', borderBottom: '1px solid var(--color-border)', position: 'sticky', top: 0, zIndex: 100 }}>
      {/* Environment Toolbar */}
      <div
        style={{
          background: 'linear-gradient(90deg, #17674F 0%, #20332F 100%)',
          color: '#FFFFFF',
          padding: '6px 24px',
          fontSize: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="badge" style={{ background: 'var(--color-accent)', color: '#20332F', fontWeight: 600 }}>
            LOCAL + LDAP
          </span>
          <span>PAC Sign Portal — Hệ thống ký số nội bộ</span>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div
        style={{
          maxWidth: '1280px',
          margin: '0 auto',
          padding: '0 24px',
          height: '64px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        {/* Brand Logo */}
        <div
          onClick={() => onNavigate(isAdmin ? '/admin/users' : '/sign')}
          style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              background: 'var(--color-primary)',
              color: '#FFFFFF',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '18px',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            PAC
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '18px', color: 'var(--color-primary)', lineHeight: 1.1 }}>
              PAC Sign Portal
            </div>
            <div style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Cổng Ký Số Doanh Nghiệp</div>
          </div>
        </div>

        {/* Navigation Links */}
        {currentUser && (
          <nav style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isSigner && (
              <button
                onClick={() => onNavigate('/sign')}
                className={`btn ${activeRoute === '/sign' ? 'btn-primary' : 'btn-secondary'}`}
              >
                <FileSignature size={16} />
                Ký tài liệu
              </button>
            )}

            <button
              onClick={() => onNavigate('/signing-log')}
              className={`btn ${activeRoute === '/signing-log' ? 'btn-primary' : 'btn-secondary'}`}
            >
              <History size={16} />
              Nhật ký ký
            </button>

            <button
              onClick={() => onNavigate('/account/security')}
              className={`btn ${activeRoute === '/account/security' ? 'btn-primary' : 'btn-secondary'}`}
              aria-label="Bảo mật tài khoản"
            >
              <KeyRound size={16} />
              Bảo mật
            </button>

            {isAdmin && (
              <>
                <button
                  onClick={() => onNavigate('/admin/users')}
                  className={`btn ${activeRoute === '/admin/users' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <Users size={16} />
                  Quản lý User
                </button>

                <button
                  onClick={() => onNavigate('/admin/directory')}
                  className={`btn ${activeRoute === '/admin/directory' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <Network size={16} />
                  LDAP / AD
                </button>

                <button
                  onClick={() => onNavigate('/admin/audit')}
                  className={`btn ${activeRoute === '/admin/audit' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <ShieldCheck size={16} />
                  Nhật ký Admin
                </button>
                <button
                  onClick={() => onNavigate('/admin/mail')}
                  className={`btn ${activeRoute === '/admin/mail' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <Mail size={16} />
                  Cấu hình Email
                </button>
                <button
                  onClick={() => onNavigate('/admin/notifications')}
                  className={`btn ${activeRoute === '/admin/notifications' ? 'btn-primary' : 'btn-secondary'}`}
                >
                  <Bell size={16} />
                  Thông báo
                </button>
              </>
            )}
          </nav>
        )}

        {/* User Status & Action Menu */}
        {currentUser ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--color-text-main)' }}>
                {currentUser.displayName}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                <span className="badge badge-neutral" style={{ fontSize: '11px', padding: '1px 6px' }}>
                  {currentUser.roles.join(' & ')}
                </span>
                {currentUser.signingEnabled ? (
                  <span className="badge badge-success" style={{ fontSize: '11px', padding: '1px 6px' }}>
                    Sẵn sàng ký
                  </span>
                ) : (
                  <span className="badge badge-warning" style={{ fontSize: '11px', padding: '1px 6px' }}>
                    Chưa cấp quyền ký
                  </span>
                )}
              </div>
            </div>

            <button onClick={onLogout} className="btn btn-secondary btn-sm" title="Đăng xuất">
              <LogOut size={16} />
              Đăng xuất
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => onNavigate('/login')} className="btn btn-secondary btn-sm">
              <User size={14} />
              User Đăng nhập
            </button>
            <button onClick={() => onNavigate('/admin/login')} className="btn btn-primary btn-sm">
              <Lock size={14} />
              Admin Đăng nhập
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
