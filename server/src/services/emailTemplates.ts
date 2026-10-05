import { convert } from 'html-to-text';

export interface EmailTemplateSource {
  subject: string;
  text: string;
  html: string;
  format?: 'text' | 'html';
}

export interface EmailTemplateVariables {
  username?: string;
  userEmail?: string;
  department?: string;
  requestedAt?: string;
  signerName?: string;
  fileName?: string;
  signedAt?: string;
  recipientName?: string;
}

export interface RenderedEmailTemplate extends EmailTemplateSource {}

const ALLOWED_VARIABLES = new Set(['signerName', 'fileName', 'signedAt', 'recipientName', 'username', 'userEmail', 'department', 'requestedAt']);
const templateColumns = db.pragma('table_info(email_templates)') as Array<{ name: string }>;
if (!templateColumns.some(column => column.name === 'format')) {
  db.exec("ALTER TABLE email_templates ADD COLUMN format TEXT NOT NULL DEFAULT 'html' CHECK (format IN ('text','html'))");
}
const TOKEN_PATTERN = /{{\s*([^{}]+?)\s*}}/g;
const defaultTemplates = [
  {
    templateId: 'signingAccessRequest', name: 'Yêu cầu cấp quyền ký',
    subject: '[Phú Hưng E-Sign] Yêu cầu cấp quyền ký: {{username}}',
    textBody: 'Kính gửi Quản trị viên,\n\n{{signerName}} đề nghị được cấp quyền ký tài liệu.\nTài khoản: {{username}}\nEmail: {{userEmail}}\nPhòng ban: {{department}}\nThời gian yêu cầu: {{requestedAt}}\n\nVui lòng kiểm tra ảnh chữ ký, chứng thư PFX, vai trò Người ký và bật quyền ký trong trang quản lý Người dùng. Yêu cầu này không tự động cấp quyền.',
    htmlBody: '<p>Kính gửi Quản trị viên,</p><p><strong>{{signerName}}</strong> đề nghị được cấp quyền ký tài liệu.</p><p>Tài khoản: {{username}}<br>Email: {{userEmail}}<br>Phòng ban: {{department}}<br>Thời gian yêu cầu: {{requestedAt}}</p><p>Vui lòng kiểm tra ảnh chữ ký, chứng thư PFX, vai trò Người ký và bật quyền ký trong trang quản lý Người dùng. Yêu cầu này không tự động cấp quyền.</p>',
  },
  {
    templateId: 'signSuccess', name: 'Thông báo ký thành công',
    subject: '[PAC Sign] {{fileName}} đã được ký',
    textBody: '{{signerName}} đã ký tài liệu {{fileName}} lúc {{signedAt}}.',
    htmlBody: '<p><strong>{{signerName}}</strong> đã ký tài liệu <strong>{{fileName}}</strong> lúc {{signedAt}}.</p>',
  },
  {
    templateId: 'loginFailure', name: 'Cảnh báo nhiều lần đăng nhập thất bại',
    subject: '[PAC Sign] Cảnh báo đăng nhập thất bại',
    textBody: 'Hệ thống ghi nhận nhiều lần đăng nhập thất bại trong khoảng thời gian cấu hình.',
    htmlBody: '<p>Hệ thống ghi nhận nhiều lần đăng nhập thất bại trong khoảng thời gian cấu hình.</p>',
  },
  {
    templateId: 'emailFailure', name: 'Thông báo gửi email thất bại',
    subject: '[PAC Sign] Gửi email thất bại cho {{fileName}}',
    textBody: 'Không gửi được email liên quan tài liệu {{fileName}} lúc {{signedAt}}.',
    htmlBody: '<p>Không gửi được email liên quan tài liệu <strong>{{fileName}}</strong> lúc {{signedAt}}.</p>',
  },
  {
    templateId: 'ldapFailure', name: 'Thông báo đồng bộ LDAP thất bại',
    subject: '[PAC Sign] Đồng bộ LDAP thất bại',
    textBody: 'Lần đồng bộ LDAP gần nhất không thành công lúc {{signedAt}}.',
    htmlBody: '<p>Lần đồng bộ LDAP gần nhất không thành công lúc {{signedAt}}.</p>',
  },
  {
    templateId: 'mfaAdminReset', name: 'Thông báo thay đổi MFA quản trị',
    subject: '[PAC Sign] MFA được quản trị viên thay đổi',
    textBody: 'Quản trị viên đã thay đổi trạng thái MFA cho {{recipientName}} lúc {{signedAt}}.',
    htmlBody: '<p>Quản trị viên đã thay đổi trạng thái MFA cho <strong>{{recipientName}}</strong> lúc {{signedAt}}.</p>',
  },
  {
    templateId: 'signedDocumentDelivery', name: 'Gửi tài liệu đã ký cho người nhận',
    subject: 'Tài liệu đã ký: {{fileName}}',
    textBody: 'Chào {{recipientName}},\n\nTài liệu {{fileName}} đã được {{signerName}} ký lúc {{signedAt}}. Vui lòng xem tệp PDF đính kèm.',
    htmlBody: '<p>Chào {{recipientName}},</p><p>Tài liệu <strong>{{fileName}}</strong> đã được {{signerName}} ký lúc {{signedAt}}. Vui lòng xem tệp PDF đính kèm.</p>',
  },
];

const seedTemplate = db.prepare(`
  INSERT OR IGNORE INTO email_templates (templateId, name, subject, textBody, htmlBody, updatedAt)
  VALUES (?, ?, ?, ?, ?, ?)
`);
for (const template of defaultTemplates) {
  seedTemplate.run(template.templateId, template.name, template.subject, template.textBody, template.htmlBody, new Date(0).toISOString());
}

export interface EmailTemplateRecord {
  templateId: string;
  name: string;
  subject: string;
  textBody: string;
  htmlBody: string;
  updatedAt: string;
  format: 'text' | 'html';
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function validateHtmlTemplate(html: string): void {
  if (/<\s*script\b|\bon[a-z]+\s*=|javascript\s*:/i.test(html)) {
    throw new Error('Email HTML template contains unsupported active content.');
  }
}

function substitute(source: string, variables: EmailTemplateVariables, html: boolean): string {
  if (typeof source !== 'string' || source.length > 100_000) throw new Error('Email template content is invalid.');
  const rendered = source.replace(TOKEN_PATTERN, (_token, name: string) => {
    const key = name.trim();
    if (!ALLOWED_VARIABLES.has(key)) throw new Error(`Email template variable is not allowed: ${key}`);
    const value = variables[key as keyof EmailTemplateVariables];
    if (typeof value !== 'string') throw new Error(`Email template variable is missing: ${key}`);
    return html ? escapeHtml(value) : value;
  });
  if (rendered.includes('{{') || rendered.includes('}}')) throw new Error('Email template has an unbalanced variable token.');
  return rendered;
}

export function renderTemplate(source: EmailTemplateSource, variables: EmailTemplateVariables): RenderedEmailTemplate {
  if (!source || !variables) throw new Error('Email template input is invalid.');
  validateHtmlTemplate(source.html);
  const subject = substitute(source.subject, variables, false);
  if (/[\r\n]/.test(subject) || subject.length > 255) throw new Error('Email subject is invalid.');
  return {
    subject,
    text: substitute(source.text, variables, false),
    html: source.format === 'text' ? '' : substitute(source.html, variables, true),
  };
}
export function getEmailTemplates(): EmailTemplateRecord[] {
  return db.prepare('SELECT templateId, name, subject, textBody, htmlBody, updatedAt, format FROM email_templates ORDER BY templateId')
    .all() as EmailTemplateRecord[];
}

export function saveEmailTemplate(templateId: string, source: EmailTemplateSource): void {
  const template = getEmailTemplates().find((item) => item.templateId === templateId);
  if (!template) throw new Error('Email template was not found.');
  if (source.format !== undefined && source.format !== 'text' && source.format !== 'html') throw new Error('Email format is invalid.');
  const format = source.format ?? 'html';
  if (source.format === 'text') {
    if (typeof source.text !== 'string' || source.text.length > 100_000) throw new Error('Email template content is invalid.');
    source = { ...source, html: `<p>${escapeHtml(source.text).replace(/\r\n?|\n/g, '<br>')}</p>` };
  } else if (source.format === 'html') {
    if (typeof source.html !== 'string' || source.html.length > 100_000) throw new Error('Email template content is invalid.');
    validateHtmlTemplate(source.html);
    source = { ...source, text: convert(source.html, { wordwrap: false, selectors: [
      { selector: 'img', format: 'skip' },
      ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(selector => ({ selector, options: { uppercase: false } })),
    ] }) };
  }
  renderTemplate(source, {
    signerName: 'Nguyen Van A', fileName: 'document.pdf',
    signedAt: '01/10/2026 12:00', recipientName: 'Nguoi nhan',
    username: 'nguyenvana', userEmail: 'user@example.test', department: 'IT', requestedAt: '01/10/2026 12:00',
  });
  db.prepare(`UPDATE email_templates SET subject = ?, textBody = ?, htmlBody = ?, updatedAt = ?, format = ? WHERE templateId = ?`)
    .run(source.subject, source.text, source.html, new Date().toISOString(), format, templateId);
}
import { db } from '../db.js';

