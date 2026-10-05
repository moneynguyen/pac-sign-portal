import { useEffect, useState } from 'react';
import { Bell, FileText, Save } from 'lucide-react';
import { apiPortalService } from '../services/apiPortalService';
import type { EmailTemplateRecord, NotificationPolicy } from '../types/portal';
import { EmailBodyEditor } from '../components/admin/EmailBodyEditor';
import { Modal } from '../components/common/Modal';
import { FeedbackModal } from '../components/common/FeedbackModal';

type TemplatePayload = { subject: string; text: string; html: string; format: 'text' | 'html' };
function plainHtml(text: string): string {
  const escaped = text.replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]!);
  return `<p>${escaped.replace(/\r\n?|\n/g, '<br>')}</p>`;
}

const defaultPolicy: NotificationPolicy = {
  recipients: [],
  events: { signSuccess: false, loginFailure: false, emailFailure: false, ldapFailure: false, mfaAdminReset: false },
  loginFailureThreshold: 5,
  loginWindowMinutes: 15,
  cooldownMinutes: 30,
  autoAttachSignedPdf: false,
  deliveryAllowedDomains: [],
  updatedAt: null,
};

const eventLabels: Array<[keyof NotificationPolicy['events'], string]> = [
  ['signSuccess', 'Có người ký tài liệu thành công'],
  ['loginFailure', 'Có nhiều lần đăng nhập thất bại (gom theo ngưỡng)'],
  ['emailFailure', 'Gửi email thông báo thất bại'],
  ['ldapFailure', 'Đồng bộ LDAP thất bại'],
  ['mfaAdminReset', 'Quản trị viên thay đổi MFA'],
];

const inputStyle: React.CSSProperties = { width: '100%', minHeight: 40, padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 8, background: '#fff' };

export function AdminNotificationSettingsPage() {
  const [policy, setPolicy] = useState(defaultPolicy);
  const [templates, setTemplates] = useState<EmailTemplateRecord[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState('signSuccess');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [editorFormats, setEditorFormats] = useState<Record<string, 'text' | 'html'>>({});
  const [savedTextBodies, setSavedTextBodies] = useState<Record<string, string>>({});
  const [overwrite, setOverwrite] = useState<{ templateId: string; payload: TemplatePayload; done: boolean } | null>(null);
  const activeTemplate = templates.find((template) => template.templateId === selectedTemplate);
  const editorFormat = editorFormats[selectedTemplate] ?? activeTemplate?.format ?? 'html';

  useEffect(() => {
    apiPortalService.getNotificationSettings()
      .then(({ policy: loadedPolicy, templates: loadedTemplates }) => {
        setPolicy(loadedPolicy);
        setTemplates(loadedTemplates);
        setSavedTextBodies(Object.fromEntries(loadedTemplates.map(template => [template.templateId, template.textBody])));
      })
      .catch((error: unknown) => setNotice({ ok: false, text: error instanceof Error ? error.message : 'Không thể tải thiết lập.' }))
      .finally(() => setLoading(false));
  }, []);

  const savePolicy = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const result = await apiPortalService.saveNotificationSettings({
        ...policy,
        recipients: [...new Set(policy.recipients.map((email) => email.trim()).filter(Boolean))],
      });
      setPolicy(result.policy);
      setNotice({ ok: true, text: 'Đã lưu các tùy chọn thông báo.' });
    } catch (error) {
      setNotice({ ok: false, text: error instanceof Error ? error.message : 'Không thể lưu thiết lập.' });
    } finally {
      setSaving(false);
    }
  };

  const persistTemplate = async (templateId: string, payload: TemplatePayload, confirmed = false) => {
    if (savingTemplate) return;
    setSavingTemplate(true);
    setNotice(null);
    try {
      const updated = await apiPortalService.saveEmailTemplate(templateId, payload);
      setTemplates((current) => current.map((item) => item.templateId === updated.templateId ? updated : item));
      setSavedTextBodies(current => ({ ...current, [updated.templateId]: updated.textBody }));
      if (confirmed) setOverwrite(current => current ? { ...current, done: true } : null);
      else setNotice({ ok: true, text: `Đã lưu mẫu email dạng ${payload.format === 'text' ? 'văn bản thuần' : 'HTML'} và đồng bộ nội dung hai tab.` });
    } catch (error) {
      setNotice({ ok: false, text: error instanceof Error ? error.message : 'Mẫu email không hợp lệ.' });
    } finally {
      setSavingTemplate(false);
    }
  };

  const saveTemplate = (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeTemplate || savingTemplate) return;
    const payload: TemplatePayload = { subject: activeTemplate.subject, text: activeTemplate.textBody, html: activeTemplate.htmlBody, format: editorFormat };
    if (editorFormat === 'text' && activeTemplate.htmlBody && activeTemplate.htmlBody !== plainHtml(activeTemplate.textBody)
      && activeTemplate.htmlBody !== plainHtml(savedTextBodies[activeTemplate.templateId] ?? activeTemplate.textBody)) {
      setOverwrite({ templateId: activeTemplate.templateId, payload, done: false });
    } else void persistTemplate(activeTemplate.templateId, payload);
  };

  const cardStyle: React.CSSProperties = { background: '#fff', border: '1px solid var(--color-border)', borderRadius: 12, padding: 22, marginTop: 16 };
  const labelStyle: React.CSSProperties = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 };

  return (
    <section style={{ maxWidth: 960, margin: '0 auto', padding: '28px 24px' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Bell size={26} color="var(--color-primary)" aria-hidden="true" />
        <div>
          <h1 style={{ margin: 0, color: 'var(--color-primary)', fontSize: 24 }}>Thông báo & mẫu email</h1>
          <p style={{ margin: '5px 0 0', color: 'var(--color-text-muted)', fontSize: 14 }}>Chọn sự kiện cần gửi thư và quản lý nội dung mẫu.</p>
        </div>
      </header>

      <FeedbackModal type={notice?.ok ? 'success' : 'error'} message={notice?.text || null} onClose={() => setNotice(null)} />
      <Modal isOpen={Boolean(overwrite)} title="Thay thế nội dung HTML" onClose={() => { if (!savingTemplate) setOverwrite(null); }}>
        {overwrite && (overwrite.done ? <p role="status">Đã lưu dạng văn bản thuần và cập nhật bản HTML. Nhấn X để đóng.</p> : <>
          <p>Lưu văn bản thuần sẽ thay bản HTML hiện tại bằng HTML đơn giản. Các định dạng riêng như màu, bảng, logo sẽ mất. Nội dung ở tab văn bản sẽ được dùng để gửi email.</p>
          <p style={{ marginTop:12 }}>Nhấn X để giữ nguyên và quay lại chỉnh sửa, hoặc xác nhận để lưu.</p>
          <button type="button" className="btn btn-primary" disabled={savingTemplate} style={{ marginTop:16 }} onClick={() => void persistTemplate(overwrite.templateId, overwrite.payload, true)}>{savingTemplate ? 'Đang lưu…' : 'Xác nhận thay thế và lưu'}</button>
        </>)}
      </Modal>

      <form onSubmit={savePolicy} style={cardStyle}>
        <h2 style={{ margin: '0 0 14px', fontSize: 18 }}>Sự kiện và người nhận</h2>
        <div style={{ display: 'grid', gap: 12 }}>
          {eventLabels.map(([key, label]) => (
            <label key={key} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, lineHeight: 1.45 }}>
              <input type="checkbox" checked={policy.events[key]} onChange={(event) => setPolicy((current) => ({ ...current, events: { ...current.events, [key]: event.target.checked } }))} />
              <span>{label}</span>
            </label>
          ))}
        </div>
        <label style={{ ...labelStyle, marginTop: 18 }}>Email nhận thông báo (mỗi dòng một địa chỉ)
          <textarea rows={3} value={policy.recipients.join('\n')} onChange={(event) => setPolicy((current) => ({ ...current, recipients: event.target.value.split(/[\n;,]+/) }))} placeholder="it@example.com" style={{ ...inputStyle, resize: 'vertical' }} />
        </label>

        <fieldset style={{ border: '1px solid var(--color-border)', borderRadius: 8, padding: 14, margin: '16px 0' }}>
          <legend style={{ padding: '0 6px', fontSize: 13, fontWeight: 600 }}>Gom cảnh báo đăng nhập lỗi</legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <label style={labelStyle}>Số lần thất bại
              <input type="number" min={2} max={100} value={policy.loginFailureThreshold} onChange={(event) => setPolicy((current) => ({ ...current, loginFailureThreshold: Number(event.target.value) }))} style={inputStyle} />
            </label>
            <label style={labelStyle}>Khoảng thời gian (phút)
              <input type="number" min={1} max={1440} value={policy.loginWindowMinutes} onChange={(event) => setPolicy((current) => ({ ...current, loginWindowMinutes: Number(event.target.value) }))} style={inputStyle} />
            </label>
            <label style={labelStyle}>Thời gian chờ lặp (phút)
              <input type="number" min={1} max={10080} value={policy.cooldownMinutes} onChange={(event) => setPolicy((current) => ({ ...current, cooldownMinutes: Number(event.target.value) }))} style={inputStyle} />
            </label>
          </div>
        </fieldset>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 16 }}>
          <input type="checkbox" checked={policy.autoAttachSignedPdf} onChange={(event) => setPolicy((current) => ({ ...current, autoAttachSignedPdf: event.target.checked }))} />
          <span><strong>Tự đính kèm PDF vào email báo ký thành công</strong><br /><small style={{ color: 'var(--color-text-muted)' }}>Mặc định tắt; khi bật chỉ gửi bản ký hiện tại, trong giới hạn kích thước email.</small></span>
        </label>
        <label style={{ ...labelStyle, marginBottom: 16 }}>Domain được phép gửi tài liệu đã ký (mỗi dòng một domain)
          <textarea rows={2} value={policy.deliveryAllowedDomains.join('\n')} onChange={(event) => setPolicy((current) => ({ ...current, deliveryAllowedDomains: event.target.value.split(/[\n;,]+/) }))} placeholder="pacvn.com.vn" style={{ ...inputStyle, resize: 'vertical' }} />
          <small style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>Để trống sẽ khóa chức năng gửi PDF cho người nhận; chỉ domain nằm trong danh sách mới nhận được tài liệu nội bộ.</small>
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary" type="submit" disabled={loading || saving}><Save size={16} aria-hidden="true" /> {saving ? 'Đang lưu…' : 'Lưu tùy chọn'}</button>
        </div>
      </form>

      <form onSubmit={saveTemplate} style={cardStyle}>
        <h2 style={{ margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 18 }}><FileText size={18} aria-hidden="true" /> Mẫu email</h2>
        <label style={labelStyle}>Chọn mẫu
          <select value={selectedTemplate} disabled={loading || savingTemplate} onChange={(event) => setSelectedTemplate(event.target.value)} style={inputStyle}>
            {templates.map((template) => <option key={template.templateId} value={template.templateId}>{template.name}</option>)}
          </select>
        </label>
        {activeTemplate && <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <label style={labelStyle}>Tiêu đề
            <input value={activeTemplate.subject} disabled={savingTemplate} onChange={(event) => setTemplates((current) => current.map((template) => template.templateId === selectedTemplate ? { ...template, subject: event.target.value } : template))} style={inputStyle} />
          </label>
          <p className="filter-hint" style={{ margin:0 }}>Dạng đã lưu: {activeTemplate.format === 'text' ? 'Văn bản thuần' : 'HTML'}.</p>
          <EmailBodyEditor format={editorFormat} text={activeTemplate.textBody} html={activeTemplate.htmlBody} disabled={savingTemplate}
            onFormatChange={format => setEditorFormats(current => ({ ...current, [selectedTemplate]: format }))}
            onTextChange={textBody => setTemplates(current => current.map(template => template.templateId === selectedTemplate ? { ...template, textBody } : template))}
            onHtmlChange={htmlBody => setTemplates(current => current.map(template => template.templateId === selectedTemplate ? { ...template, htmlBody } : template))} />
          <p style={{ margin: 0, color: 'var(--color-text-muted)', fontSize: 12 }}>Biến cho phép: {'{{signerName}}'}, {'{{fileName}}'}, {'{{signedAt}}'}, {'{{recipientName}}'}, {'{{username}}'}, {'{{userEmail}}'}, {'{{department}}'}, {'{{requestedAt}}'}. HTML hoạt động chủ động như script và event handler sẽ bị từ chối.</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn btn-secondary" type="submit" disabled={loading || savingTemplate}><Save size={16} aria-hidden="true" /> {savingTemplate ? 'Đang lưu…' : 'Lưu mẫu email'}</button>
          </div>
        </div>}
      </form>
    </section>
  );
}
