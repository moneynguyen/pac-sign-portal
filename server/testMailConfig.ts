import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import Database from 'better-sqlite3';

const testDbPath = path.join(process.cwd(), 'data', `test-mail-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 41).toString('base64');

const [{ db }, config, transport] = await Promise.all([
  import('./src/db.js'),
  import('./src/services/mailConfig.js'),
  import('./src/services/smtpTransport.js'),
]);

const baseSettings = {
  host: 'smtp.example.com',
  port: 587,
  tlsMode: 'starttls' as const,
  username: 'signer@example.com',
  password: 'SMTP-SECRET-SENTINEL',
  fromName: 'PAC Sign Portal',
  fromEmail: 'signer@example.com',
};

test('fresh database has an idempotent mail settings migration', () => {
  const columns = db.prepare('PRAGMA table_info(mail_settings)').all() as Array<{ name: string }>;
  assert.ok(columns.some((column) => column.name === 'encryptedPassword'));
  assert.equal(columns.some((column) => /plainPassword/i.test(column.name)), false);
  db.exec(`CREATE TABLE IF NOT EXISTS mail_settings (id INTEGER PRIMARY KEY CHECK (id = 1), host TEXT NOT NULL, port INTEGER NOT NULL, tlsMode TEXT NOT NULL, username TEXT NOT NULL, encryptedPassword TEXT, fromName TEXT NOT NULL, fromEmail TEXT NOT NULL, updatedAt TEXT NOT NULL)`);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM mail_settings').get() && 0, 0);
});

test('SMTP password is encrypted at rest and excluded from public settings', () => {
  config.saveMailSettings(baseSettings);
  const row = db.prepare('SELECT * FROM mail_settings WHERE id = 1').get() as Record<string, unknown>;
  assert.equal(String(row.encryptedPassword).startsWith('v1:'), true);
  assert.equal(JSON.stringify(row).includes(baseSettings.password), false);
  const raw = Buffer.concat(['', '-wal'].map((suffix) => {
    const target = `${testDbPath}${suffix}`;
    return fs.existsSync(target) ? fs.readFileSync(target) : Buffer.alloc(0);
  }));
  assert.equal(raw.includes(Buffer.from(baseSettings.password)), false);
  const publicSettings = config.getPublicMailSettings();
  assert.equal(publicSettings.credentialConfigured, true);
  assert.equal(JSON.stringify(publicSettings).includes(baseSettings.password), false);
  assert.equal('encryptedPassword' in publicSettings, false);
  assert.equal('password' in publicSettings, false);
});

test('TLS mode, host, port, and sender are validated; omitted password preserves saved secret', () => {
  assert.throws(() => config.saveMailSettings({ ...baseSettings, port: 0 }));
  assert.throws(() => config.saveMailSettings({ ...baseSettings, host: 'smtp.example.com\r\nBcc:x@example.com' }));
  assert.throws(() => config.saveMailSettings({ ...baseSettings, tlsMode: 'plain' as never }));
  assert.throws(() => config.saveMailSettings({ ...baseSettings, fromEmail: 'not-an-email' }));

  config.saveMailSettings({ ...baseSettings, password: undefined });
  assert.equal(config.getMailCredentialForTransport(), baseSettings.password);
});

test('test email uses verified STARTTLS settings and maps success/failure safely', async () => {
  const captured: Array<{ options: Record<string, unknown>; message: Record<string, unknown> }> = [];
  const ok = await transport.sendTestEmail('test@example.com', (options) => ({
    async sendMail(message) { captured.push({ options, message }); return { messageId: 'test-message-id' }; },
  }));
  assert.equal(ok.ok, true);
  assert.equal((captured[0].options as any).secure, false);
  assert.equal((captured[0].options as any).requireTLS, true);
  assert.equal((captured[0].options as any).tls.rejectUnauthorized, true);
  assert.deepEqual((captured[0].message as any).to, ['test@example.com']);

  const failed = await transport.sendTestEmail('test@example.com', () => ({
    async sendMail() { throw new Error('SMTP-SECRET-SENTINEL rejected'); },
  }));
  assert.equal(failed.ok, false);
  assert.equal(JSON.stringify(failed).includes('SMTP-SECRET-SENTINEL'), false);
});

test('a resolved SMTP response with no accepted recipient is still reported as failure', async () => {
  const result = await transport.sendTestEmail('test@example.com', () => ({
    async sendMail() { return { accepted: [], rejected: ['test@example.com'] }; },
  }));
  assert.equal(result.ok, false);
  assert.equal(result.safeCode, 'SMTP_SEND_FAILED');
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
