import nodemailer from 'nodemailer';
import { getMailSettingsForTransport } from './mailConfig.js';

export interface MailResult {
  ok: boolean;
  safeCode?: 'SMTP_NOT_CONFIGURED' | 'SMTP_CREDENTIALS_MISSING' | 'INVALID_RECIPIENT' | 'SMTP_SEND_FAILED' | 'TEMPLATE_INVALID';
  message: string;
}

export interface SmtpTransportOptions {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  auth: { user: string; pass: string };
  tls: { rejectUnauthorized: true; minVersion: 'TLSv1.2' };
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
}

export interface MailMessage {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
}

export type SmtpSender = (options: SmtpTransportOptions) => {
  sendMail(message: Record<string, unknown>): Promise<unknown>;
};

const recipientPattern = /^[^\s@<>\r\n]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/;

function createDefaultSender(options: SmtpTransportOptions) {
  return nodemailer.createTransport(options);
}

export async function sendEmail(message: MailMessage, sender: SmtpSender = createDefaultSender): Promise<MailResult> {
  let settings;
  try {
    settings = getMailSettingsForTransport();
  } catch {
    return { ok: false, safeCode: 'SMTP_NOT_CONFIGURED', message: 'Chưa cấu hình SMTP.' };
  }

  const recipients = Array.isArray(message.to) ? message.to : [message.to];
  if (!recipients.length || recipients.some((address) => typeof address !== 'string' || address.length > 254 || !recipientPattern.test(address))) {
    return { ok: false, safeCode: 'INVALID_RECIPIENT', message: 'Địa chỉ email người nhận không hợp lệ.' };
  }

  try {
    const smtpOptions: SmtpTransportOptions = {
      host: settings.host,
      port: settings.port,
      secure: settings.tlsMode === 'implicit',
      requireTLS: settings.tlsMode === 'starttls',
      auth: { user: settings.username, pass: settings.password },
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    };
    const transport = sender(smtpOptions);
    const result = await transport.sendMail({
      from: { name: settings.fromName, address: settings.fromEmail },
      to: recipients,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.attachments ? { attachments: message.attachments } : {}),
    });
    if (result && typeof result === 'object' && 'accepted' in result && Array.isArray(result.accepted)) {
      const accepted = result.accepted.map((address: unknown) => typeof address === 'string' ? address.toLowerCase() : '');
      if (recipients.some((address) => !accepted.includes(address.toLowerCase()))) {
        return { ok: false, safeCode: 'SMTP_SEND_FAILED', message: 'Máy chủ SMTP không chấp nhận đầy đủ người nhận. Email chưa gửi thành công.' };
      }
    }
    return { ok: true, message: 'Email đã được gửi.' };
  } catch {
    return { ok: false, safeCode: 'SMTP_SEND_FAILED', message: 'Không thể gửi email qua SMTP.' };
  }
}

export function sendTestEmail(to: string, sender?: SmtpSender): Promise<MailResult> {
  return sendEmail({
    to,
    subject: 'Kiểm tra cấu hình PAC Sign Portal',
    text: 'SMTP đã được cấu hình và gửi thư kiểm tra thành công.',
  }, sender);
}
