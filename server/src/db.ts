import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { decryptSecret, encryptSecret, isEncryptedSecret } from './services/secretStore.js';
import { certificateMatchesUser, parsePfxCertificate } from './services/pdfCryptoSigner.js';
import type { CertificateEntity } from './types.js';
import { BOOTSTRAP_ADMIN_PASSWORD, BOOTSTRAP_ADMIN_USERNAME, IS_PRODUCTION } from './config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configuredDbPath = process.env.DB_PATH ? path.resolve(process.env.DB_PATH) : null;
const dataDir = configuredDbPath ? path.dirname(configuredDbPath) : path.join(__dirname, '../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = configuredDbPath || path.join(dataDir, 'portal_database.sqlite');
export const db = new Database(dbPath);

db.exec(`CREATE TABLE IF NOT EXISTS revoked_sessions (
  sessionId TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL
)`);

// Enable WAL mode for performance
db.pragma('journal_mode = WAL');

// Initialize Database Schemas
db.exec(`
  CREATE TABLE IF NOT EXISTS idle_sessions (
    sessionKey TEXT PRIMARY KEY,
    lastActivityAt INTEGER NOT NULL,
    expiresAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idle_sessions_expiry ON idle_sessions(expiresAt);
  CREATE TABLE IF NOT EXISTS signing_access_requests (
    userId TEXT PRIMARY KEY,
    lastSentAt INTEGER,
    leaseUntil INTEGER NOT NULL DEFAULT 0,
    leaseToken TEXT,
    retryAfter INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    displayName TEXT NOT NULL,
    email TEXT,
    department TEXT,
    passwordHash TEXT NOT NULL,
    roles TEXT NOT NULL,
    signingEnabled INTEGER DEFAULT 0,
    isLocked INTEGER DEFAULT 0,
    mustChangePassword INTEGER DEFAULT 0,
    hasCroppedAvatar INTEGER DEFAULT 0,
    avatarUrl TEXT,
    authSource TEXT NOT NULL DEFAULT 'local' CHECK (authSource IN ('local', 'ldap')),
    directoryConfigId TEXT,
    directoryId TEXT,
    directoryUserDn TEXT,
    directoryEnabled INTEGER NOT NULL DEFAULT 1,
    mfaEnabled INTEGER NOT NULL DEFAULT 0,
    encryptedMfaSecret TEXT,
    lastTotpStep INTEGER NOT NULL DEFAULT -1,
    createdAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS certificates (
    id TEXT PRIMARY KEY,
    userId TEXT UNIQUE NOT NULL,
    subject TEXT NOT NULL,
    issuer TEXT NOT NULL,
    serial TEXT NOT NULL,
    validFrom TEXT NOT NULL,
    validTo TEXT NOT NULL,
    status TEXT NOT NULL,
    hasPrivateKey INTEGER DEFAULT 1,
    pfxFilePath TEXT,
    encryptedPfxPassword TEXT,
    FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS signing_logs (
    id TEXT PRIMARY KEY,
    fileName TEXT NOT NULL,
    signerId TEXT NOT NULL,
    signerUsername TEXT NOT NULL,
    signerDisplayName TEXT NOT NULL,
    serialNumber TEXT NOT NULL,
    signedAtUtc TEXT NOT NULL,
    status TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actorUsername TEXT NOT NULL,
    action TEXT NOT NULL,
    targetUser TEXT NOT NULL,
    timestampUtc TEXT NOT NULL,
    details TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mail_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    host TEXT NOT NULL,
    port INTEGER NOT NULL,
    tlsMode TEXT NOT NULL CHECK (tlsMode IN ('implicit', 'starttls')),
    username TEXT NOT NULL,
    encryptedPassword TEXT,
    fromName TEXT NOT NULL,
    fromEmail TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    recipients TEXT NOT NULL DEFAULT '[]',
    eventToggles TEXT NOT NULL DEFAULT '{"signSuccess":false,"loginFailure":false,"emailFailure":false,"ldapFailure":false,"mfaAdminReset":false}',
    loginFailureThreshold INTEGER NOT NULL DEFAULT 5,
    loginWindowMinutes INTEGER NOT NULL DEFAULT 15,
    cooldownMinutes INTEGER NOT NULL DEFAULT 30,
    autoAttachSignedPdf INTEGER NOT NULL DEFAULT 0,
    deliveryAllowedDomains TEXT NOT NULL DEFAULT '[]',
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_login_failures (
    clientKeyHash TEXT PRIMARY KEY,
    windowStartedAt INTEGER NOT NULL,
    failedCount INTEGER NOT NULL,
    lastNotifiedAt INTEGER,
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_templates (
    templateId TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    subject TEXT NOT NULL,
    textBody TEXT NOT NULL,
    htmlBody TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ldap_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    serverUrl TEXT NOT NULL,
    tlsMode TEXT NOT NULL CHECK (tlsMode IN ('ldaps', 'starttls')),
    bindDn TEXT NOT NULL,
    encryptedBindPassword TEXT,
    baseDn TEXT NOT NULL,
    userFilter TEXT NOT NULL,
    usernameAttribute TEXT NOT NULL,
    idAttribute TEXT NOT NULL,
    displayNameAttribute TEXT NOT NULL,
    emailAttribute TEXT NOT NULL,
    departmentAttribute TEXT NOT NULL,
    caCertificatePem TEXT,
    enabled INTEGER NOT NULL DEFAULT 0,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS ldap_sync_runs (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    lastRunAt TEXT,
    lastStatus TEXT,
    lastSummary TEXT
  );

  CREATE TABLE IF NOT EXISTS mfa_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 0,
    requiredForAdmins INTEGER NOT NULL DEFAULT 0,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mfa_challenges (
    challengeHash TEXT PRIMARY KEY,
    userId TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL,
    FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mfa_enrollments (
    userId TEXT PRIMARY KEY,
    encryptedSecret TEXT NOT NULL,
    expiresAt INTEGER NOT NULL,
    createdAt INTEGER NOT NULL,
    FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    userId TEXT NOT NULL,
    codeHash TEXT NOT NULL,
    createdAt TEXT NOT NULL,
    usedAt TEXT,
    PRIMARY KEY (userId, codeHash),
    FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
  );
`);

const userColumns = db.pragma('table_info(users)') as Array<{ name: string }>;
const userMigrations: Array<[string, string]> = [
  ['signatureImageReminderPending', 'ALTER TABLE users ADD COLUMN signatureImageReminderPending INTEGER NOT NULL DEFAULT 0'],
  ['sessionVersion', 'ALTER TABLE users ADD COLUMN sessionVersion INTEGER NOT NULL DEFAULT 0'],
  ['authSource', "ALTER TABLE users ADD COLUMN authSource TEXT NOT NULL DEFAULT 'local'"],
  ['directoryConfigId', 'ALTER TABLE users ADD COLUMN directoryConfigId TEXT'],
  ['directoryId', 'ALTER TABLE users ADD COLUMN directoryId TEXT'],
  ['directoryUserDn', 'ALTER TABLE users ADD COLUMN directoryUserDn TEXT'],
  ['directoryEnabled', 'ALTER TABLE users ADD COLUMN directoryEnabled INTEGER NOT NULL DEFAULT 1'],
  ['mfaEnabled', 'ALTER TABLE users ADD COLUMN mfaEnabled INTEGER NOT NULL DEFAULT 0'],
  ['mfaRequired', 'ALTER TABLE users ADD COLUMN mfaRequired INTEGER NOT NULL DEFAULT 0'],
  ['encryptedMfaSecret', 'ALTER TABLE users ADD COLUMN encryptedMfaSecret TEXT'],
  ['lastTotpStep', 'ALTER TABLE users ADD COLUMN lastTotpStep INTEGER NOT NULL DEFAULT -1'],
];
for (const [column, migration] of userMigrations) {
  if (!userColumns.some((item) => item.name === column)) {
    db.exec(migration);
    if (column === 'mfaRequired') {
      const legacyPolicy = db.prepare('SELECT enabled, requiredForAdmins FROM mfa_settings WHERE id=1').get() as { enabled: number; requiredForAdmins: number } | undefined;
      if (legacyPolicy?.enabled && legacyPolicy.requiredForAdmins) {
        const users = db.prepare('SELECT id, roles FROM users').all() as Array<{ id: string; roles: string }>;
        for (const user of users) if (JSON.parse(user.roles || '[]').includes('Admin')) db.prepare('UPDATE users SET mfaRequired=1 WHERE id=?').run(user.id);
      }
    }
  }
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_directory_identity
  ON users(directoryConfigId, directoryId) WHERE directoryConfigId IS NOT NULL AND directoryId IS NOT NULL`);

const notificationColumns = db.pragma('table_info(notification_settings)') as Array<{ name: string }>;
if (!notificationColumns.some((column) => column.name === 'deliveryAllowedDomains')) {
  db.exec("ALTER TABLE notification_settings ADD COLUMN deliveryAllowedDomains TEXT NOT NULL DEFAULT '[]'");
}

// One-time migration for prototype databases that stored PFX material in plaintext.
const unprotectedCertificates = db.prepare(`
  SELECT id, pfxFilePath, encryptedPfxPassword FROM certificates
  WHERE pfxFilePath IS NOT NULL AND encryptedPfxPassword IS NOT NULL
`).all() as Array<{ id: string; pfxFilePath: string; encryptedPfxPassword: string }>;
const protectCertificate = db.prepare('UPDATE certificates SET pfxFilePath = ?, encryptedPfxPassword = ? WHERE id = ?');
for (const cert of unprotectedCertificates) {
  if (!isEncryptedSecret(cert.pfxFilePath) || !isEncryptedSecret(cert.encryptedPfxPassword)) {
    protectCertificate.run(
      isEncryptedSecret(cert.pfxFilePath) ? cert.pfxFilePath : encryptSecret(cert.pfxFilePath),
      isEncryptedSecret(cert.encryptedPfxPassword) ? cert.encryptedPfxPassword : encryptSecret(cert.encryptedPfxPassword),
      cert.id,
    );
  }
}

// Bootstrap Admin & Default Seed Users if Database is Empty
const userCount = (db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number }).count;

if (userCount === 0) {
  console.log(`[DB] Seeding ${IS_PRODUCTION ? 'production bootstrap Admin' : 'development demo accounts'} into SQLite database...`);

  const adminPassHash = bcrypt.hashSync(BOOTSTRAP_ADMIN_PASSWORD, 10);
  const userPassHash = bcrypt.hashSync('Password123!', 10);
  const now = new Date().toISOString();

  // Admin User
  db.prepare(`
    INSERT INTO users (id, username, displayName, email, department, passwordHash, roles, signingEnabled, isLocked, mustChangePassword, hasCroppedAvatar, avatarUrl, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'u-admin-01',
    BOOTSTRAP_ADMIN_USERNAME,
    'Quản Trị Viên Hợp Đồng',
    'admin@pacvn.com.vn',
    'Ban Quản Trị Hệ Thống',
    adminPassHash,
    JSON.stringify(['Admin']),
    0, 0, IS_PRODUCTION ? 1 : 0, 0, null, now
  );

  if (!IS_PRODUCTION) {
    // Signer User (nmanh)
    db.prepare(`
    INSERT INTO users (id, username, displayName, email, department, passwordHash, roles, signingEnabled, isLocked, mustChangePassword, hasCroppedAvatar, avatarUrl, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'u-signer-01', 'nmanh', 'Nguyễn Minh Anh', 'nmanh@example.com', 'Phòng Kế Toán',
      userPassHash, JSON.stringify(['Signer']), 0, 0, 0, 0, null, now
    );

    // Signer User (ttlinh)
    db.prepare(`
    INSERT INTO users (id, username, displayName, email, department, passwordHash, roles, signingEnabled, isLocked, mustChangePassword, hasCroppedAvatar, avatarUrl, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'u-signer-02', 'ttlinh', 'Trần Thu Linh', 'ttlinh@example.com', 'Phòng Nhân Sự',
      userPassHash, JSON.stringify(['Signer']), 0, 0, 1, 0, null, now
    );

    // Placeholder metadata only; no private PFX is stored in the demo seed.
    db.prepare(`
    INSERT INTO certificates (id, userId, subject, issuer, serial, validFrom, validTo, status, hasPrivateKey, pfxFilePath, encryptedPfxPassword)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'cert-01', 'u-signer-01', 'CN=Nguyễn Minh Anh, OU=Phòng Kế Toán, O=PAC VN',
      'CN=PAC CA Internal Enterprise SubCA 01', 'PAC-2026-008912', '2025-01-01', '2028-12-31',
      'valid', 1, null, null
    );
  }

  // Initial Audit Log
  db.prepare(`
    INSERT INTO audit_logs (id, actorUsername, action, targetUser, timestampUtc, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    'audit-seed-01',
    'SYSTEM',
    'BOOTSTRAP_DATABASE',
    'SYSTEM',
    now,
    'Khởi tạo cơ sở dữ liệu SQLite local thành công.'
  );
}

// Never leave signing enabled when the database has no usable PFX material.
db.prepare(`
  UPDATE users
  SET signingEnabled = 0
  WHERE signingEnabled = 1
    AND NOT EXISTS (
      SELECT 1 FROM certificates c
      WHERE c.userId = users.id
        AND c.hasPrivateKey = 1
        AND c.pfxFilePath IS NOT NULL
        AND c.encryptedPfxPassword IS NOT NULL
        AND c.status NOT IN ('expired', 'revoked')
    )
`).run();

// Admin is an administration role, not an implicit signing role. Repair legacy rows.
db.prepare(`
  UPDATE users
  SET signingEnabled = 0
  WHERE signingEnabled = 1
    AND roles NOT LIKE '%"Signer"%'
`).run();

export function refreshStoredCertificateMetadata(): { updated: number; failed: number } {
  const storedCertificates = db.prepare(`
    SELECT id, pfxFilePath, encryptedPfxPassword
    FROM certificates
    WHERE pfxFilePath IS NOT NULL AND encryptedPfxPassword IS NOT NULL
  `).all() as Array<{ id: string; pfxFilePath: string; encryptedPfxPassword: string }>;
  const updateCertificate = db.prepare(`
    UPDATE certificates
    SET subject = ?, issuer = ?, serial = ?, validFrom = ?, validTo = ?, status = ?, hasPrivateKey = ?
    WHERE id = ?
  `);

  let updated = 0;
  let failed = 0;
  for (const certificate of storedCertificates) {
    try {
      const parsed = parsePfxCertificate(
        Buffer.from(decryptSecret(certificate.pfxFilePath), 'base64'),
        decryptSecret(certificate.encryptedPfxPassword),
      );
      updateCertificate.run(
        parsed.subject,
        parsed.issuer,
        parsed.serial,
        parsed.validFrom,
        parsed.validTo,
        parsed.status,
        parsed.hasPrivateKey ? 1 : 0,
        certificate.id,
      );
      updated += 1;
    } catch (error) {
      failed += 1;
      console.warn(`[DB] Could not refresh certificate metadata for ${certificate.id}:`, error instanceof Error ? error.message : error);
    }
  }
  return { updated, failed };
}

refreshStoredCertificateMetadata();

export function getCurrentCertificateForUser(userId: string): CertificateEntity | undefined {
  const certificate = db.prepare('SELECT * FROM certificates WHERE userId = ?').get(userId) as CertificateEntity | undefined;
  if (!certificate || !certificate.pfxFilePath || !certificate.encryptedPfxPassword) return certificate;

  try {
    const parsed = parsePfxCertificate(
      Buffer.from(decryptSecret(certificate.pfxFilePath), 'base64'),
      decryptSecret(certificate.encryptedPfxPassword),
    );
    const owner = db.prepare('SELECT displayName FROM users WHERE id = ?').get(userId) as { displayName: string } | undefined;
    if (!owner || !certificateMatchesUser(parsed.certObj, owner.displayName)) {
      db.prepare('UPDATE users SET signingEnabled = 0 WHERE id = ?').run(userId);
      return { ...certificate, status: 'identity_mismatch' };
    }
    if (
      certificate.status !== parsed.status ||
      certificate.serial !== parsed.serial ||
      certificate.validFrom !== parsed.validFrom ||
      certificate.validTo !== parsed.validTo
    ) {
      db.prepare('UPDATE certificates SET status = ?, serial = ?, validFrom = ?, validTo = ? WHERE id = ?')
        .run(parsed.status, parsed.serial, parsed.validFrom, parsed.validTo, certificate.id);
    }
    if (!['valid', 'expiring'].includes(parsed.status)) {
      db.prepare('UPDATE users SET signingEnabled = 0 WHERE id = ?').run(userId);
    }
    return {
      ...certificate,
      status: parsed.status,
      serial: parsed.serial,
      validFrom: parsed.validFrom,
      validTo: parsed.validTo,
    };
  } catch {
    // Preserve encrypted material for recovery, but do not present it as signable.
    db.prepare('UPDATE users SET signingEnabled = 0 WHERE id = ?').run(userId);
    return { ...certificate, status: 'invalid' };
  }
}

export function logAudit(actorUsername: string, action: string, targetUser: string, details: string) {
  const id = `audit-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const timestampUtc = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_logs (id, actorUsername, action, targetUser, timestampUtc, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, actorUsername, action, targetUser, timestampUtc, details);
}
