import { logAudit } from '../db.js';
import type { NotificationEvent } from './notificationPolicy.js';
import { getNotificationPolicy, recordFailedLogin } from './notificationPolicy.js';
import { getEmailTemplates, renderTemplate, type EmailTemplateVariables } from './emailTemplates.js';
import { sendEmail, type MailResult, type SmtpSender } from './smtpTransport.js';

const MAX_MAIL_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface NotificationDispatchResult {
  requested: boolean;
  sent: boolean;
  safeCode?: string;
}

export async function dispatchNotification(
  event: NotificationEvent,
  variables: EmailTemplateVariables,
  options: { signedPdf?: Buffer; fileName?: string; actor?: string; sender?: SmtpSender } = {},
): Promise<NotificationDispatchResult> {
  const policy = getNotificationPolicy();
  if (!policy.events[event] || policy.recipients.length === 0) return { requested: false, sent: false };

  let result: MailResult;
  try {
    const template = getEmailTemplates().find((item) => item.templateId === event);
    if (!template) return { requested: true, sent: false, safeCode: 'TEMPLATE_UNAVAILABLE' };
    const rendered = renderTemplate({ subject: template.subject, text: template.textBody, html: template.htmlBody, format: template.format }, variables);
    const attachments: Array<{ filename: string; content: Buffer; contentType: string }> = [];
    if (event === 'signSuccess' && policy.autoAttachSignedPdf && options.signedPdf) {
      if (options.signedPdf.length > MAX_MAIL_ATTACHMENT_BYTES) {
        logAudit(options.actor || 'system', 'NOTIFICATION_EMAIL_FAILED', options.fileName || event, 'Email thông báo không gửi: attachment vượt giới hạn kích thước.');
        return { requested: true, sent: false, safeCode: 'ATTACHMENT_TOO_LARGE' };
      }
      attachments.push({ filename: `Signed_${options.fileName || 'document.pdf'}`, content: options.signedPdf, contentType: 'application/pdf' });
    }
    result = await sendEmail({
      to: policy.recipients,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      ...(attachments.length ? { attachments } : {}),
    }, options.sender);
  } catch {
    result = { ok: false, safeCode: 'TEMPLATE_INVALID', message: 'Email template could not be rendered.' };
  }

  logAudit(
    options.actor || 'system',
    result.ok ? 'NOTIFICATION_EMAIL_SENT' : 'NOTIFICATION_EMAIL_FAILED',
    options.fileName || event,
    `Email thông báo ${event}: ${result.ok ? 'thành công' : result.safeCode || 'thất bại'}. Người nhận: ${policy.recipients.join(', ')}.`,
  );
  return { requested: true, sent: result.ok, ...(!result.ok ? { safeCode: result.safeCode || 'SMTP_SEND_FAILED' } : {}) };
}

export function notifyFailedLogin(clientKey: string): void {
  if (!recordFailedLogin(clientKey)) return;
  const signedAt = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  void dispatchNotification('loginFailure', {
    signerName: 'PAC Sign Portal',
    fileName: 'Đăng nhập',
    signedAt,
    recipientName: 'Quản trị viên',
  });
}

export function notifyLdapFailure(): void {
  const failedAt = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  void dispatchNotification('ldapFailure', {
    signerName: 'PAC Sign Portal',
    fileName: 'LDAP / Active Directory',
    signedAt: failedAt,
    recipientName: 'Quản trị viên',
  });
}

export function notifyAdminMfaReset(actor: string, targetName: string): void {
  const changedAt = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  void dispatchNotification('mfaAdminReset', {
    signerName: actor,
    fileName: 'MFA',
    signedAt: changedAt,
    recipientName: targetName,
  });
}
