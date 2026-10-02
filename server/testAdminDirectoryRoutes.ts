import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import bcrypt from 'bcryptjs';

const testDbPath = path.join(process.cwd(), 'data', `test-admin-directory-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 77).toString('base64');
process.env.JWT_SECRET = 'test-jwt-secret-with-enough-entropy-for-admin-routes';
const [{ db }, { adminRouter }, { generateToken }] = await Promise.all([
  import('./src/db.js'), import('./src/routes/admin.js'), import('./src/middleware/auth.js'),
]);
const admin = db.prepare('SELECT * FROM users WHERE id=?').get('u-admin-01') as any;
const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);
const server = app.listen(0);
await new Promise<void>((resolve) => server.once('listening', resolve));
const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/admin`;
const auth = { Authorization: `Bearer ${generateToken(admin)}`, 'Content-Type': 'application/json' };

test('LDAP and MFA administration endpoints require Admin authorization', async () => {
  const response = await fetch(`${url}/directory/settings`);
  assert.equal(response.status, 401);
});

test('admin can save LDAP configuration without exposing bind password or CA material', async () => {
  const settings = {
    serverUrl: 'ldaps://ad.example.test:636', tlsMode: 'ldaps', bindDn: 'CN=svc,OU=Users,DC=example,DC=test',
    bindPassword: 'BindSecret!', baseDn: 'DC=example,DC=test', userFilter: '(&(objectCategory=person)(objectClass=user))',
    usernameAttribute: 'sAMAccountName', idAttribute: 'objectGUID', displayNameAttribute: 'displayName',
    emailAttribute: 'mail', departmentAttribute: 'department', caCertificatePem: '', enabled: true,
  };
  const saved = await fetch(`${url}/directory/settings`, { method: 'PUT', headers: auth, body: JSON.stringify(settings) });
  assert.equal(saved.status, 200);
  const body = await saved.json() as Record<string, unknown>;
  const ldap = body.ldap as Record<string, unknown>;
  assert.equal(ldap.bindPasswordConfigured, true);
  assert.equal('bindPassword' in ldap, false);
  assert.equal('caCertificatePem' in ldap, false);
  const row = db.prepare('SELECT encryptedBindPassword FROM ldap_settings WHERE id=1').get() as { encryptedBindPassword: string };
  assert.equal(row.encryptedBindPassword.startsWith('v1:'), true);
});

test('Admin can require MFA per user and rejects malformed toggle values', async () => {
  const rejected = await fetch(`${url}/users/u-signer-01/mfa`, { method: 'PUT', headers: auth, body: JSON.stringify({ enabled: 'yes' }) });
  assert.equal(rejected.status, 400);
  const saved = await fetch(`${url}/users/u-signer-01/mfa`, { method: 'PUT', headers: auth, body: JSON.stringify({ enabled: true }) });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { mfaRequired: true, mfaEnabled: false, mustEnrollMfa: true });
});

test('Admin MFA reset removes all enrolled factors and recovery codes and is audited', async () => {
  const user = db.prepare('SELECT id, username FROM users WHERE id=?').get('u-signer-01') as { id: string; username: string };
  const { encryptSecret } = await import('./src/services/secretStore.js');
  db.prepare('UPDATE users SET mfaEnabled=1, encryptedMfaSecret=? WHERE id=?').run(encryptSecret('JBSWY3DPEHPK3PXP'), user.id);
  db.prepare('INSERT INTO mfa_recovery_codes (userId, codeHash, createdAt) VALUES (?, ?, ?)').run(user.id, 'test-recovery-hash', new Date().toISOString());
  const response = await fetch(`${url}/users/${user.id}/reset-mfa`, { method: 'POST', headers: auth });
  assert.equal(response.status, 200);
  const after = db.prepare('SELECT mfaEnabled, encryptedMfaSecret FROM users WHERE id=?').get(user.id) as { mfaEnabled: number; encryptedMfaSecret: string | null };
  assert.equal(after.mfaEnabled, 0);
  assert.equal(after.encryptedMfaSecret, null);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM mfa_recovery_codes WHERE userId=?').get(user.id) as { count: number }).count, 0);
  assert.equal((db.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action='ADMIN_RESET_MFA' AND targetUser=?").get(user.username) as { count: number }).count, 1);
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
