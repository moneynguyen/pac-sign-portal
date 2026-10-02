import { Client } from 'ldapts';
import type { ConnectionOptions } from 'node:tls';
import { db } from '../db.js';
import { decryptSecret, encryptSecret } from './secretStore.js';

export type LdapTlsMode = 'ldaps' | 'starttls';

export interface LdapSettingsInput {
  serverUrl: string;
  tlsMode: LdapTlsMode;
  bindDn: string;
  bindPassword?: string;
  baseDn: string;
  userFilter: string;
  usernameAttribute: string;
  idAttribute: string;
  displayNameAttribute: string;
  emailAttribute: string;
  departmentAttribute: string;
  caCertificatePem?: string;
  enabled: boolean;
}

export interface PublicLdapSettings extends Omit<LdapSettingsInput, 'bindPassword' | 'caCertificatePem'> {
  configured: boolean;
  bindPasswordConfigured: boolean;
  caCertificateConfigured: boolean;
  updatedAt: string | null;
}

export interface LdapRuntimeSettings extends LdapSettingsInput {
  bindPassword: string;
}

export interface DirectoryUser {
  directoryId: string | null;
  username: string;
  directoryUserDn: string;
  displayName: string;
  email: string;
  department: string;
}

export interface LdapClientOptions {
  url: string;
  timeout: number;
  connectTimeout: number;
  tlsOptions: ConnectionOptions;
}

export interface LdapClientAdapter {
  startTLS(options: ConnectionOptions): Promise<void>;
  bind(dn: string, password: string): Promise<void>;
  search(base: string, options: Record<string, unknown>): Promise<{ searchEntries: Array<Record<string, unknown> & { dn?: string }> }>;
  unbind(): Promise<void>;
}

export type LdapClientFactory = (options: LdapClientOptions) => LdapClientAdapter;

interface LdapSettingsRow extends Omit<LdapSettingsInput, 'enabled'> {
  encryptedBindPassword: string | null;
  caCertificatePem: string | null;
  enabled: number | boolean;
  updatedAt: string;
}

const ATTRIBUTE_NAME = /^[A-Za-z][A-Za-z0-9-]{0,63}$/;

function defaultClientFactory(options: LdapClientOptions): LdapClientAdapter {
  const client = new Client(options);
  return {
    startTLS: async (tlsOptions) => { await client.startTLS(tlsOptions); },
    bind: async (dn, password) => { await client.bind(dn, password); },
    search: async (base, searchOptions) => await client.search(base, searchOptions as any),
    unbind: async () => { await client.unbind(); },
  };
}

function getRow(): LdapSettingsRow | undefined {
  return db.prepare('SELECT * FROM ldap_settings WHERE id = 1').get() as LdapSettingsRow | undefined;
}

function validateSettings(input: LdapSettingsInput): void {
  let parsed: URL;
  try { parsed = new URL(input.serverUrl); } catch { throw new Error('LDAP server URL is invalid.'); }
  const expectedProtocol = input.tlsMode === 'ldaps' ? 'ldaps:' : 'ldap:';
  if (parsed.protocol !== expectedProtocol || parsed.username || parsed.password || parsed.search || parsed.hash || (parsed.pathname !== '' && parsed.pathname !== '/')) {
    throw new Error('LDAP server URL and TLS mode do not match.');
  }
  if (!input.bindDn?.trim() || input.bindDn.length > 1024 || /[\u0000-\u001f]/.test(input.bindDn)) throw new Error('LDAP bind DN is invalid.');
  if (!input.baseDn?.trim() || input.baseDn.length > 1024 || /[\u0000-\u001f]/.test(input.baseDn)) throw new Error('LDAP base DN is invalid.');
  if (!input.userFilter?.startsWith('(') || !input.userFilter.endsWith(')') || input.userFilter.length > 2048 || /[\u0000-\u001f]/.test(input.userFilter)) {
    throw new Error('LDAP user filter is invalid.');
  }
  for (const attribute of [input.usernameAttribute, input.idAttribute, input.displayNameAttribute, input.emailAttribute, input.departmentAttribute]) {
    if (!ATTRIBUTE_NAME.test(attribute)) throw new Error('LDAP attribute mapping is invalid.');
  }
  if (input.bindPassword !== undefined && (!input.bindPassword || input.bindPassword.length > 4096)) throw new Error('LDAP bind password is invalid.');
  if (input.caCertificatePem !== undefined && input.caCertificatePem !== ''
    && (input.caCertificatePem.length > 64_000 || !/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/.test(input.caCertificatePem))) {
    throw new Error('LDAP CA certificate is invalid.');
  }
  if (typeof input.enabled !== 'boolean') throw new Error('LDAP enable setting is invalid.');
  if (input.enabled && input.bindPassword === undefined && !getRow()?.encryptedBindPassword) throw new Error('LDAP bind password is required before enabling directory authentication.');
}

export function saveLdapSettings(input: LdapSettingsInput): void {
  validateSettings(input);
  const previous = getRow();
  const encryptedBindPassword = input.bindPassword === undefined
    ? previous?.encryptedBindPassword ?? null
    : encryptSecret(input.bindPassword);
  db.prepare(`
    INSERT INTO ldap_settings (id, serverUrl, tlsMode, bindDn, encryptedBindPassword, baseDn, userFilter,
      usernameAttribute, idAttribute, displayNameAttribute, emailAttribute, departmentAttribute,
      caCertificatePem, enabled, updatedAt)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET serverUrl=excluded.serverUrl, tlsMode=excluded.tlsMode,
      bindDn=excluded.bindDn, encryptedBindPassword=excluded.encryptedBindPassword, baseDn=excluded.baseDn,
      userFilter=excluded.userFilter, usernameAttribute=excluded.usernameAttribute, idAttribute=excluded.idAttribute,
      displayNameAttribute=excluded.displayNameAttribute, emailAttribute=excluded.emailAttribute,
      departmentAttribute=excluded.departmentAttribute, caCertificatePem=excluded.caCertificatePem,
      enabled=excluded.enabled, updatedAt=excluded.updatedAt
  `).run(input.serverUrl.trim(), input.tlsMode, input.bindDn.trim(), encryptedBindPassword,
    input.baseDn.trim(), input.userFilter.trim(), input.usernameAttribute, input.idAttribute,
    input.displayNameAttribute, input.emailAttribute, input.departmentAttribute,
    input.caCertificatePem === undefined ? previous?.caCertificatePem ?? null : input.caCertificatePem.trim() || null,
    Number(input.enabled), new Date().toISOString());
}

export function getPublicLdapSettings(): PublicLdapSettings {
  const row = getRow();
  return {
    configured: Boolean(row),
    serverUrl: row?.serverUrl ?? '',
    tlsMode: row?.tlsMode ?? 'ldaps',
    bindDn: row?.bindDn ?? '',
    baseDn: row?.baseDn ?? '',
    userFilter: row?.userFilter ?? '',
    usernameAttribute: row?.usernameAttribute ?? 'sAMAccountName',
    idAttribute: row?.idAttribute ?? 'objectGUID',
    displayNameAttribute: row?.displayNameAttribute ?? 'displayName',
    emailAttribute: row?.emailAttribute ?? 'mail',
    departmentAttribute: row?.departmentAttribute ?? 'department',
    enabled: Boolean(row?.enabled),
    bindPasswordConfigured: Boolean(row?.encryptedBindPassword),
    caCertificateConfigured: Boolean(row?.caCertificatePem),
    updatedAt: row?.updatedAt ?? null,
  };
}

export function getLdapRuntimeSettings(): LdapRuntimeSettings {
  const row = getRow();
  if (!row || !row.encryptedBindPassword) throw new Error('LDAP is not configured.');
  return {
    serverUrl: row.serverUrl,
    tlsMode: row.tlsMode,
    bindDn: row.bindDn,
    bindPassword: decryptSecret(row.encryptedBindPassword),
    baseDn: row.baseDn,
    userFilter: row.userFilter,
    usernameAttribute: row.usernameAttribute,
    idAttribute: row.idAttribute,
    displayNameAttribute: row.displayNameAttribute,
    emailAttribute: row.emailAttribute,
    departmentAttribute: row.departmentAttribute,
    caCertificatePem: row.caCertificatePem ?? undefined,
    enabled: Boolean(row.enabled),
  };
}

function tlsOptions(settings: LdapRuntimeSettings): ConnectionOptions {
  return {
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2',
    ...(settings.caCertificatePem ? { ca: [Buffer.from(settings.caCertificatePem, 'utf8')] } : {}),
  };
}

async function openClient(settings: LdapRuntimeSettings, factory: LdapClientFactory): Promise<LdapClientAdapter> {
  const options: LdapClientOptions = {
    url: settings.serverUrl,
    timeout: 10_000,
    connectTimeout: 5_000,
    tlsOptions: tlsOptions(settings),
  };
  const client = factory(options);
  if (settings.tlsMode === 'starttls') {
    try { await client.startTLS(options.tlsOptions); }
    catch (error) { await client.unbind().catch(() => undefined); throw error; }
  }
  return client;
}

function stringAttribute(entry: Record<string, unknown>, attribute: string): string | null {
  const value = entry[attribute];
  const first = Array.isArray(value) ? value[0] : value;
  if (Buffer.isBuffer(first) || first instanceof Uint8Array) return Buffer.from(first).toString('hex');
  if (typeof first === 'string' && first.trim()) return first.trim();
  if (typeof first === 'number') return String(first);
  return null;
}

function mapDirectoryEntry(entry: Record<string, unknown> & { dn?: string }, settings: LdapRuntimeSettings): DirectoryUser {
  return {
    directoryId: stringAttribute(entry, settings.idAttribute),
    username: stringAttribute(entry, settings.usernameAttribute) ?? '',
    directoryUserDn: typeof entry.dn === 'string' ? entry.dn : '',
    displayName: stringAttribute(entry, settings.displayNameAttribute) ?? '',
    email: stringAttribute(entry, settings.emailAttribute) ?? '',
    department: stringAttribute(entry, settings.departmentAttribute) ?? '',
  };
}

export async function testLdapConnection(factory: LdapClientFactory = defaultClientFactory): Promise<{ ok: boolean; result?: { sampleCount: number }; safeCode?: string; message: string }> {
  let client: LdapClientAdapter | undefined;
  try {
    const settings = getLdapRuntimeSettings();
    if (!settings.enabled) return { ok: false, safeCode: 'LDAP_DISABLED', message: 'LDAP đang tắt.' };
    client = await openClient(settings, factory);
    await client.bind(settings.bindDn, settings.bindPassword);
    const result = await client.search(settings.baseDn, {
      scope: 'sub', filter: settings.userFilter, sizeLimit: 5, timeLimit: 5,
      attributes: [settings.idAttribute, settings.usernameAttribute, settings.displayNameAttribute],
    });
    return { ok: true, result: { sampleCount: result.searchEntries.length }, message: 'Kết nối và tìm kiếm LDAP thành công.' };
  } catch {
    return { ok: false, safeCode: 'LDAP_CONNECTION_FAILED', message: 'Không thể kết nối LDAP qua TLS hoặc xác thực tài khoản dịch vụ.' };
  } finally {
    if (client) await client.unbind().catch(() => undefined);
  }
}

export async function searchDirectoryUsers(factory: LdapClientFactory = defaultClientFactory): Promise<DirectoryUser[]> {
  let client: LdapClientAdapter | undefined;
  try {
    const settings = getLdapRuntimeSettings();
    if (!settings.enabled) throw new Error('LDAP is disabled.');
    client = await openClient(settings, factory);
    await client.bind(settings.bindDn, settings.bindPassword);
    const result = await client.search(settings.baseDn, {
      scope: 'sub', filter: settings.userFilter, sizeLimit: 1000, timeLimit: 10,
      attributes: [settings.idAttribute, settings.usernameAttribute, settings.displayNameAttribute, settings.emailAttribute, settings.departmentAttribute],
    });
    return result.searchEntries.map((entry) => mapDirectoryEntry(entry, settings));
  } catch {
    throw new Error('LDAP directory search failed.');
  } finally {
    if (client) await client.unbind().catch(() => undefined);
  }
}

export async function authenticateDirectoryUser(directoryUserDn: string, password: string, factory: LdapClientFactory = defaultClientFactory): Promise<boolean> {
  let client: LdapClientAdapter | undefined;
  try {
    const settings = getLdapRuntimeSettings();
    if (!settings.enabled || !directoryUserDn || !password || password.length > 4096) return false;
    client = await openClient(settings, factory);
    await client.bind(directoryUserDn, password);
    return true;
  } catch {
    return false;
  } finally {
    if (client) await client.unbind().catch(() => undefined);
  }
}
