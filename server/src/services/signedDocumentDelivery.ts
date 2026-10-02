import { logAudit } from '../db.js';
import { getEmailTemplates, renderTemplate } from './emailTemplates.js';
import { getNotificationPolicy } from './notificationPolicy.js';
import { sendEmail, type SmtpSender } from './smtpTransport.js';

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const EMAIL_PATTERN = /^[^\s@<>\r\n]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/;

export interface SignedDocumentDeliveryRequest {
  pdfBytes: Buffer;
  fileName: string;
  signerName: string;
  signedAt: string;
  actor: string;
  recipients: string[];
}

export interface SignedDocumentDeliveryResult {
  requested: true;
  sentCount: number;
  failedCount: number;
  safeCode?: string;
}

function safeFileName(value: string): string {
  const leafName = value.split(/[\\/]/).pop() || 'document.pdf';
  const cleaned = leafName.replace(/[<>:"|?*\u0000-\u001F]/g, '_').replace(/\.+$/g, '').slice(0, 180);
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned || 'document'}.pdf`;
}

function isAllowedDomain(address: string, allowlist: string[]): boolean {
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase();
  return allowlist.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
}

export async function deliverSignedPdf(
  request: SignedDocumentDeliveryRequest,
  sender?: SmtpSender,
): Promise<SignedDocumentDeliveryResult> {
  const policy = getNotificationPolicy();
  if (!policy.deliveryAllowedDomains.length) return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'DELIVERY_DISABLED' };
  if (!Buffer.isBuffer(request.pdfBytes) || !request.pdfBytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'INVALID_PDF' };
  }
  if (request.pdfBytes.length > MAX_ATTACHMENT_BYTES) return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'ATTACHMENT_TOO_LARGE' };
  if (!Array.isArray(request.recipients) || request.recipients.length < 1 || request.recipients.length > 10) {
    return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'INVALID_RECIPIENT' };
  }
  const recipients = [...new Set(request.recipients.map((recipient) => recipient.trim().toLowerCase()))];
  if (recipients.some((recipient) => recipient.length > 254 || !EMAIL_PATTERN.test(recipient))) {
    return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'INVALID_RECIPIENT' };
  }
  if (recipients.some((recipient) => !isAllowedDomain(recipient, policy.deliveryAllowedDomains))) {
    return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'RECIPIENT_DOMAIN_NOT_ALLOWED' };
  }

  const template = getEmailTemplates().find((item) => item.templateId === 'signedDocumentDelivery');
  if (!template) return { requested: true, sentCount: 0, failedCount: 0, safeCode: 'TEMPLATE_UNAVAILABLE' };
  const safeName = safeFileName(request.fileName);
  let rendered;
  try {
    rendered = renderTemplate({ subject: template.subject, text: template.textBody, html: template.htmlBody, format: template.format }, {
      signerName: request.signerName,
      fileName: safeName,
      signedAt: request.signedAt,
      recipientName: 'Quý đồng nghiệp',
    });
  } catch {
    return { requested: true, sentCount: 0, failedCount: recipients.length, safeCode: 'TEMPLATE_INVALID' };
  }

  let sentCount = 0;
  let failedCount = 0;
  for (const recipient of recipients) {
    const result = await sendEmail({
      to: recipient,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      attachments: [{ filename: `Signed_${safeName}`, content: request.pdfBytes, contentType: 'application/pdf' }],
    }, sender);
    if (result.ok) sentCount += 1;
    else failedCount += 1;
  }

  logAudit(
    request.actor,
    failedCount === 0 ? 'SIGNED_PDF_EMAIL_SENT' : 'SIGNED_PDF_EMAIL_PARTIAL_OR_FAILED',
    recipients.join(', '),
    `Gửi bản PDF đã ký ${safeName}: ${sentCount} thành công, ${failedCount} thất bại.`,
  );
  return {
    requested: true,
    sentCount,
    failedCount,
    ...(failedCount > 0 ? { safeCode: sentCount > 0 ? 'PARTIAL_DELIVERY' : 'SMTP_SEND_FAILED' } : {}),
  };
}
