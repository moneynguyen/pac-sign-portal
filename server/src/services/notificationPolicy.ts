import crypto from 'node:crypto';
import { db } from '../db.js';

export type NotificationEvent = 'signSuccess' | 'loginFailure' | 'emailFailure' | 'ldapFailure' | 'mfaAdminReset';
export type NotificationEvents = Record<NotificationEvent, boolean>;

export interface NotificationPolicy {
  recipients: string[];
  events: NotificationEvents;
  loginFailureThreshold: number;
  loginWindowMinutes: number;
  cooldownMinutes: number;
  autoAttachSignedPdf: boolean;
  deliveryAllowedDomains: string[];
  updatedAt: string | null;
}

export interface NotificationPolicyInput extends Omit<NotificationPolicy, 'updatedAt'> {}

interface PolicyRow {
  recipients: string;
  eventToggles: string;
  loginFailureThreshold: number;
  loginWindowMinutes: number;
  cooldownMinutes: number;
  autoAttachSignedPdf: number;
  deliveryAllowedDomains: string;
  updatedAt: string;
}

const DEFAULT_EVENTS: NotificationEvents = {
  signSuccess: false,
  loginFailure: false,
  emailFailure: false,
  ldapFailure: false,
  mfaAdminReset: false,
};
const EMAIL_PATTERN = /^[^\s@<>\r\n]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/;

function readRow(): PolicyRow | undefined {
  return db.prepare('SELECT * FROM notification_settings WHERE id = 1').get() as PolicyRow | undefined;
}

export function getNotificationPolicy(): NotificationPolicy {
  const row = readRow();
  if (!row) return {
    recipients: [], events: { ...DEFAULT_EVENTS }, loginFailureThreshold: 5,
    loginWindowMinutes: 15, cooldownMinutes: 30, autoAttachSignedPdf: false, deliveryAllowedDomains: [], updatedAt: null,
  };
  let recipients: unknown;
  let events: unknown;
  let deliveryDomains: unknown;
  try { recipients = JSON.parse(row.recipients); } catch { recipients = []; }
  try { events = JSON.parse(row.eventToggles); } catch { events = {}; }
  try { deliveryDomains = JSON.parse(row.deliveryAllowedDomains); } catch { deliveryDomains = []; }
  const eventFlags = { ...DEFAULT_EVENTS };
  if (events && typeof events === 'object') {
    for (const key of Object.keys(DEFAULT_EVENTS) as NotificationEvent[]) {
      if (typeof (events as Record<string, unknown>)[key] === 'boolean') eventFlags[key] = (events as Record<NotificationEvent, boolean>)[key];
    }
  }
  return {
    recipients: Array.isArray(recipients) ? recipients.filter((item): item is string => typeof item === 'string') : [],
    events: eventFlags,
    loginFailureThreshold: row.loginFailureThreshold,
    loginWindowMinutes: row.loginWindowMinutes,
    cooldownMinutes: row.cooldownMinutes,
    autoAttachSignedPdf: Boolean(row.autoAttachSignedPdf),
    deliveryAllowedDomains: Array.isArray(deliveryDomains) ? deliveryDomains.filter((item): item is string => typeof item === 'string') : [],
    updatedAt: row.updatedAt,
  };
}

export function saveNotificationPolicy(input: NotificationPolicyInput): void {
  if (!input || !Array.isArray(input.recipients) || input.recipients.length > 50) throw new Error('Notification recipients are invalid.');
  const recipients = [...new Set(input.recipients.map((address) => address.trim().toLowerCase()))];
  if (recipients.some((address) => address.length > 254 || !EMAIL_PATTERN.test(address))) throw new Error('Notification recipient email is invalid.');
  if (!input.events || Object.keys(DEFAULT_EVENTS).some((key) => typeof input.events[key as NotificationEvent] !== 'boolean')) {
    throw new Error('Notification event settings are invalid.');
  }
  if (!Number.isInteger(input.loginFailureThreshold) || input.loginFailureThreshold < 2 || input.loginFailureThreshold > 100) {
    throw new Error('Login failure threshold is invalid.');
  }
  if (!Number.isInteger(input.loginWindowMinutes) || input.loginWindowMinutes < 1 || input.loginWindowMinutes > 1440) {
    throw new Error('Login failure window is invalid.');
  }
  if (!Number.isInteger(input.cooldownMinutes) || input.cooldownMinutes < 1 || input.cooldownMinutes > 10080) {
    throw new Error('Notification cooldown is invalid.');
  }
  if (typeof input.autoAttachSignedPdf !== 'boolean') throw new Error('Automatic signed PDF attachment setting is invalid.');
  if (!Array.isArray(input.deliveryAllowedDomains) || input.deliveryAllowedDomains.length > 50) throw new Error('Delivery domain allowlist is invalid.');
  const deliveryAllowedDomains = [...new Set(input.deliveryAllowedDomains.map((domain) => domain.trim().toLowerCase()))];
  if (deliveryAllowedDomains.some((domain) => domain.length > 253 || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/.test(domain))) {
    throw new Error('Delivery domain allowlist contains an invalid domain.');
  }
  const timestamp = new Date().toISOString();
  db.prepare(`
    INSERT INTO notification_settings (id, recipients, eventToggles, loginFailureThreshold, loginWindowMinutes, cooldownMinutes, autoAttachSignedPdf, deliveryAllowedDomains, updatedAt)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET recipients=excluded.recipients, eventToggles=excluded.eventToggles,
      loginFailureThreshold=excluded.loginFailureThreshold, loginWindowMinutes=excluded.loginWindowMinutes,
      cooldownMinutes=excluded.cooldownMinutes, autoAttachSignedPdf=excluded.autoAttachSignedPdf,
      deliveryAllowedDomains=excluded.deliveryAllowedDomains, updatedAt=excluded.updatedAt
  `).run(JSON.stringify(recipients), JSON.stringify(input.events), input.loginFailureThreshold,
    input.loginWindowMinutes, input.cooldownMinutes, Number(input.autoAttachSignedPdf), JSON.stringify(deliveryAllowedDomains), timestamp);
}

/** Returns true once per threshold/window/cooldown, keyed only by a one-way client-key digest. */
export function recordFailedLogin(clientKey: string, now = Date.now()): boolean {
  const policy = getNotificationPolicy();
  if (!policy.events.loginFailure || policy.recipients.length === 0) return false;
  const digest = crypto.createHash('sha256').update(clientKey || 'unknown').digest('hex');
  const windowMs = policy.loginWindowMinutes * 60_000;
  const cooldownMs = policy.cooldownMinutes * 60_000;
  const transaction = db.transaction(() => {
    const row = db.prepare('SELECT * FROM notification_login_failures WHERE clientKeyHash = ?').get(digest) as {
      windowStartedAt: number; failedCount: number; lastNotifiedAt: number | null;
    } | undefined;
    const windowExpired = !row || now - row.windowStartedAt >= windowMs || now < row.windowStartedAt;
    const windowStartedAt = windowExpired ? now : row!.windowStartedAt;
    const failedCount = windowExpired ? 1 : row!.failedCount + 1;
    const lastNotifiedAt = row?.lastNotifiedAt ?? null;
    const shouldNotify = failedCount >= policy.loginFailureThreshold
      && (lastNotifiedAt === null || now - lastNotifiedAt >= cooldownMs);
    const nextNotifiedAt = shouldNotify ? now : lastNotifiedAt;
    db.prepare(`
      INSERT INTO notification_login_failures (clientKeyHash, windowStartedAt, failedCount, lastNotifiedAt, updatedAt)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(clientKeyHash) DO UPDATE SET windowStartedAt=excluded.windowStartedAt,
        failedCount=excluded.failedCount, lastNotifiedAt=excluded.lastNotifiedAt, updatedAt=excluded.updatedAt
    `).run(digest, windowStartedAt, failedCount, nextNotifiedAt, now);
    db.prepare('DELETE FROM notification_login_failures WHERE updatedAt < ?').run(now - 30 * 24 * 60 * 60_000);
    return shouldNotify;
  });
  return transaction();
}
