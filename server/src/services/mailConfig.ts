import { db } from '../db.js';
import { decryptSecret, encryptSecret } from './secretStore.js';

export type SmtpTlsMode = 'implicit' | 'starttls';

export interface MailSettingsInput {
  host: string;
  port: number;
  tlsMode: SmtpTlsMode;
  username: string;
  password?: string;
  fromName: string;
  fromEmail: string;
}

export interface PublicMailSettings {
  configured: boolean;
  host: string;
  port: number;
  tlsMode: SmtpTlsMode;
  username: string;
  fromName: string;
  fromEmail: string;
  credentialConfigured: boolean;
  updatedAt: string | null;
}

interface MailSettingsRow extends Omit<PublicMailSettings, 'configured' | 'credentialConfigured'> {
  encryptedPassword: string | null;
}

function validateEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@<>\r\n]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(value);
}

function validateSettings(input: MailSettingsInput): void {
  if (!input || typeof input !== 'object') throw new Error('Mail settings are invalid.');
  const host = input.host?.trim();
  if (!host || host.length > 253 || /[\s\r\n/@]/.test(host)
    || !/^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$/.test(host)) {
    throw new Error('SMTP host is invalid.');
  }
  if (!Number.isInteger(input.port) || input.port < 1 || input.port > 65535) throw new Error('SMTP port is invalid.');
  if (input.tlsMode !== 'implicit' && input.tlsMode !== 'starttls') throw new Error('SMTP TLS mode is invalid.');
  if (typeof input.username !== 'string' || !input.username.trim() || input.username.length > 320 || /[\r\n]/.test(input.username)) {
    throw new Error('SMTP username is invalid.');
  }
  if (typeof input.fromName !== 'string' || !input.fromName.trim() || input.fromName.length > 120 || /[\r\n]/.test(input.fromName)) {
    throw new Error('Sender display name is invalid.');
  }
  if (typeof input.fromEmail !== 'string' || !validateEmail(input.fromEmail.trim())) throw new Error('Sender email is invalid.');
  if (input.password !== undefined && (typeof input.password !== 'string' || !input.password || input.password.length > 4096)) {
    throw new Error('SMTP password is invalid.');
  }
}

function getRow(): MailSettingsRow | undefined {
  return db.prepare(`
    SELECT host, port, tlsMode, username, encryptedPassword, fromName, fromEmail, updatedAt
    FROM mail_settings WHERE id = 1
  `).get() as MailSettingsRow | undefined;
}

export function saveMailSettings(input: MailSettingsInput): void {
  validateSettings(input);
  const existing = getRow();
  const encryptedPassword = input.password === undefined
    ? existing?.encryptedPassword ?? null
    : encryptSecret(input.password);
  db.prepare(`
    INSERT INTO mail_settings (id, host, port, tlsMode, username, encryptedPassword, fromName, fromEmail, updatedAt)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      host = excluded.host, port = excluded.port, tlsMode = excluded.tlsMode,
      username = excluded.username, encryptedPassword = excluded.encryptedPassword,
      fromName = excluded.fromName, fromEmail = excluded.fromEmail, updatedAt = excluded.updatedAt
  `).run(
    input.host.trim(), input.port, input.tlsMode, input.username.trim(), encryptedPassword,
    input.fromName.trim(), input.fromEmail.trim(), new Date().toISOString(),
  );
}

export function getPublicMailSettings(): PublicMailSettings {
  const row = getRow();
  return {
    configured: Boolean(row),
    host: row?.host ?? '',
    port: row?.port ?? 587,
    tlsMode: row?.tlsMode ?? 'starttls',
    username: row?.username ?? '',
    fromName: row?.fromName ?? 'PAC Sign Portal',
    fromEmail: row?.fromEmail ?? '',
    credentialConfigured: Boolean(row?.encryptedPassword),
    updatedAt: row?.updatedAt ?? null,
  };
}

export function getMailSettingsForTransport(): Omit<MailSettingsRow, 'encryptedPassword'> & { password: string } {
  const row = getRow();
  if (!row) throw new Error('SMTP is not configured.');
  if (!row.encryptedPassword) throw new Error('SMTP credential is not configured.');
  return {
    host: row.host,
    port: row.port,
    tlsMode: row.tlsMode,
    username: row.username,
    fromName: row.fromName,
    fromEmail: row.fromEmail,
    updatedAt: row.updatedAt,
    password: decryptSecret(row.encryptedPassword),
  };
}

// Kept as a narrow test seam; application APIs only use the public projection above.
export function getMailCredentialForTransport(): string | null {
  const row = getRow();
  return row?.encryptedPassword ? decryptSecret(row.encryptedPassword) : null;
}
