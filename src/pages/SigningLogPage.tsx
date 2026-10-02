import React, { useState, useEffect } from 'react';
import type { UserProfile, SigningLog } from '../types/portal';
import { apiPortalService } from '../services/apiPortalService';
import { History, Search, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import { Alert } from '../components/common/Alert';
import { FeedbackModal } from '../components/common/FeedbackModal';

interface SigningLogPageProps {
  currentUser: UserProfile;
}

export const SigningLogPage: React.FC<SigningLogPageProps> = ({ currentUser }) => {
  const [logs, setLogs] = useState<SigningLog[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dates, setDates] = useState({ fromDate: '', toDate: '' });
  const [loading, setLoading] = useState(true);

  const isAdmin = currentUser.roles.includes('Admin');

  useEffect(() => {
    let active = true;
    apiPortalService.getSigningLogs(dates)
      .then(result => { if (active) setLogs(result); })
      .catch(err => { if (active) { setLogs([]); setLoadError(err.message || 'Không thể nạp nhật ký ký.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [currentUser, isAdmin, dates]);

  const filteredLogs = logs.filter(
    (log) =>
      log.fileName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.signerDisplayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.signerUsername.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '24px' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '24px', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <History size={28} /> Nhật ký ký số ({isAdmin ? 'Toàn hệ thống' : 'Cá nhân'})
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '14px' }}>
          Lưu vết thông tin lượt ký tài liệu (tên file, người ký và thời điểm).
        </p>
      </div>

      <Alert
        type="info"
        message="Theo quy định bảo mật, hệ thống không lưu trữ bản tệp PDF gốc hoặc PDF đã ký lâu dài. Nhật ký này chỉ lưu vết thông tin định danh và thời gian ký."
      />
      <FeedbackModal type="error" message={loadError} onClose={() => setLoadError(null)} />

      {/* Search Bar */}
      <form className="card log-filters" onSubmit={event => { event.preventDefault(); if (fromDate && toDate && fromDate > toDate) { setLoadError('Từ ngày phải trước hoặc bằng Đến ngày.'); return; } setLoading(true); setLoadError(null); setDates({ fromDate, toDate }); }}>
        <label className="filter-field">Tìm kiếm
        <span className="search-input-wrap">
          <input
            type="text"
            aria-label="Tìm nhật ký ký"
            className="form-control"
            style={{ paddingLeft: '36px' }}
            placeholder="Tìm kiếm theo tên file hoặc người ký..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <Search size={18} aria-hidden="true" />
        </span></label>
        <label className="filter-field">Từ ngày<input type="date" className="form-control" value={fromDate} onChange={event => setFromDate(event.target.value)} /></label>
        <label className="filter-field">Đến ngày<input type="date" className="form-control" value={toDate} onChange={event => setToDate(event.target.value)} /></label>
        <button className="btn btn-primary" disabled={loading} type="submit">{loading ? 'Đang tải…' : 'Lọc ngày'}</button>
        <button className="btn btn-secondary" type="button" onClick={() => { setLoading(true); setLoadError(null); setFromDate(''); setToDate(''); setSearchTerm(''); setDates({ fromDate:'', toDate:'' }); }}>Xóa lọc</button>
      </form>
      <p className="filter-hint">Tính cả ngày đầu và cuối theo giờ Việt Nam (UTC+7). {isAdmin && 'Hiển thị tối đa 200 lượt ký mới nhất trong phạm vi đã lọc.'}</p>

      {/* Logs Table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>Tên tài liệu</th>
              <th>Người ký</th>
              <th>Tài khoản</th>
              <th>Thời gian ký (ICT)</th>
              <th>Trạng thái</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length > 0 ? (
              filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
                      <FileText size={16} style={{ color: 'var(--color-primary)' }} />
                      {log.fileName}
                    </div>
                  </td>
                  <td>{log.signerDisplayName}</td>
                  <td>
                    <code style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: '4px' }}>
                      {log.signerUsername}
                    </code>
                  </td>
                  <td>{log.signedAt}</td>
                  <td>
                    {log.status === 'SUCCESS' ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={12} /> Thành công
                      </span>
                    ) : (
                      <span className="badge badge-danger">
                        <AlertCircle size={12} /> Thất bại
                      </span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--color-text-muted)', padding: '32px' }}>
                  {loading ? 'Đang nạp nhật ký…' : 'Không có nhật ký phù hợp.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
