import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

interface AlertProps {
  type: 'success' | 'warning' | 'error' | 'info';
  title?: string;
  message: React.ReactNode;
}

export const Alert: React.FC<AlertProps> = ({ type, title, message }) => {
  const stylesMap = {
    success: {
      bg: 'var(--color-success-bg)',
      border: '#A7F3D0',
      color: 'var(--color-success-text)',
      Icon: CheckCircle2,
    },
    warning: {
      bg: 'var(--color-warning-bg)',
      border: '#FDE68A',
      color: 'var(--color-warning-text)',
      Icon: AlertTriangle,
    },
    error: {
      bg: 'var(--color-danger-bg)',
      border: '#FECACA',
      color: 'var(--color-danger-text)',
      Icon: AlertCircle,
    },
    info: {
      bg: 'var(--color-info-bg)',
      border: '#BFDBFE',
      color: 'var(--color-info-text)',
      Icon: Info,
    },
  };

  const current = stylesMap[type];
  const Icon = current.Icon;

  return (
    <div
      style={{
        background: current.bg,
        border: `1px solid ${current.border}`,
        color: current.color,
        padding: '12px 16px',
        borderRadius: 'var(--radius-md)',
        display: 'flex',
        gap: '12px',
        alignItems: 'flex-start',
        marginBottom: '16px',
      }}
    >
      <Icon size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
      <div style={{ fontSize: '13px', lineHeight: 1.5 }}>
        {title && <div style={{ fontWeight: 600, marginBottom: '2px' }}>{title}</div>}
        <div>{message}</div>
      </div>
    </div>
  );
};
