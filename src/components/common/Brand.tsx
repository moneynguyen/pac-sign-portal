export function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={`portal-brand${compact ? ' portal-brand-compact' : ''}`}>
    <img src="/phu-hung-logo.png" alt="Phú Hưng Assurance" width="215" height="158" />
    <div><strong>Cổng ký số</strong><span>Tài liệu nội bộ</span></div>
  </div>;
}
