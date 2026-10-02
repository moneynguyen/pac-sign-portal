import React, { useState, useEffect } from 'react';
import type { AuditLog } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { Alert } from '../components/common/Alert';
import { ShieldCheck, Search } from 'lucide-react';

export const AdminAuditPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    apiPortalService.getAuditLogs()
      .then(setLogs)
      .catch((err) => setLoadError(err.message || 'Không thể nạp nhật ký quản trị.'));
  }, []);

  const filteredLogs = logs.filter(
    (log) =>
      log.actorUsername.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.targetUser.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '24px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <ShieldCheck size={28} /> Nhật ký Quản trị Admin (Audit Log)
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '14px' }}>
          Ghi nhận toàn bộ thao tác quản lý tài khoản, mật khẩu, chứng thư PFX và phân quyền ký.
        </p>
      </div>

      {loadError && <Alert type="error" message={loadError} />}

      {/* Search Bar */}
      <div className="card" style={{ marginBottom: '20px', padding: '16px' }}>
        <div style={{ position: 'relative', maxWidth: '400px' }}>
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '36px' }}
            placeholder="Tìm theo Admin, Hành động hoặc Target user..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <Search size={18} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--color-text-light)' }} />
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>Người thực hiện</th>
              <th>Hành động</th>
              <th>Đối tượng bị tác động</th>
              <th>Thời gian (ICT)</th>
              <th>Chi tiết thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.map((log) => (
              <tr key={log.id}>
                <td>
                  <strong style={{ color: 'var(--color-primary)' }}>{log.actorUsername}</strong>
                </td>
                <td>
                  <span className="badge badge-info">{log.action}</span>
                </td>
                <td>
                  <code style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: '4px' }}>
                    {log.targetUser}
                  </code>
                </td>
                <td>{log.timestamp}</td>
                <td>{log.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
