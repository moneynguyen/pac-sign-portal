import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import bcrypt from 'bcryptjs';
import { generateSync } from 'otplib';

const testDbPath = path.join(process.cwd(), 'data', `test-auth-flows-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 76).toString('base64');
process.env.JWT_SECRET = 'test-jwt-secret-with-enough-entropy-for-auth-flows';
const [{ db }, { createAuthRouter }, mfa, { generateToken }] = await Promise.all([
  import('./src/db.js'), import('./src/routes/auth.js'), import('./src/services/mfa.js'), import('./src/middleware/auth.js'),
]);

const now = Date.now();
const passwordHash = bcrypt.hashSync('StrongPassword123!', 4);
const addUser = (id: string, username: string, authSource: 'local' | 'ldap', extra: Record<string, unknown> = {}) => {
  db.prepare(`INSERT INTO users (id, username, displayName, passwordHash, roles, authSource, directoryUserDn, directoryEnabled, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`)
    .run(id, username, username, passwordHash, JSON.stringify(['Signer']), authSource, authSource === 'ldap' ? `CN=${username},OU=Users,DC=example,DC=test` : null, new Date().toISOString());
  if (Object.keys(extra).length) db.prepare('UPDATE users SET isLocked=? WHERE id=?').run(extra.isLocked ? 1 : 0, id);
};
addUser('local-user', 'localuser', 'local');
addUser('ldap-user', 'ldapuser', 'ldap');
addUser('mfa-user', 'mfauser', 'local');

const app = express();
app.use(express.json());
app.use('/api/auth', createAuthRouter(async (dn, password) => dn === 'CN=ldapuser,OU=Users,DC=example,DC=test' && password === 'DirectoryPassword!'));
const server = app.listen(0);
await new Promise<void>((resolve) => server.once('listening', resolve));
const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth`;

test('local password login still issues a normal session', async () => {
  const response = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'localuser', password: 'StrongPassword123!' }) });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('set-cookie')?.includes('pac_auth_token='), true);
  assert.equal((await response.json() as { user: { username: string } }).user.username, 'localuser');
});

test('login rejects malformed or oversized credentials without a server error', async () => {
  const malformed = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: { value: 'localuser' }, password: 'x' }) });
  assert.equal(malformed.status, 400);
  const oversized = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'x'.repeat(100), password: 'x'.repeat(5000) }) });
  assert.equal(oversized.status, 400);
});

test('LDAP login delegates credentials to directory bind and does not accept local password fallback', async () => {
  const ok = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'ldapuser', password: 'DirectoryPassword!' }) });
  assert.equal(ok.status, 200);
  const invalid = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'ldapuser', password: 'StrongPassword123!' }) });
  assert.equal(invalid.status, 401);
  assert.equal(invalid.headers.get('set-cookie'), null);
});

test('MFA login withholds the session cookie until challenge verification succeeds', async () => {
  const enrolled = await mfa.startMfaEnrollment('mfa-user', 'mfauser', now - 60_000);
  await mfa.confirmMfaEnrollment('mfa-user', generateSync({ secret: enrolled.secret, epoch: Math.floor((now - 60_000) / 1000) }), now - 60_000);
  const dbUser = db.prepare('SELECT * FROM users WHERE id=?').get('mfa-user') as any;
  const staleSession = await fetch(`${baseUrl}/me`, { headers: { Authorization: `Bearer ${generateToken(dbUser)}` } });
  assert.equal(staleSession.status, 403);
  const login = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'mfauser', password: 'StrongPassword123!' }) });
  assert.equal(login.status, 200);
  assert.equal(login.headers.get('set-cookie'), null);
  const challenge = await login.json() as { mfaRequired: boolean; challengeId: string };
  assert.equal(challenge.mfaRequired, true);
  const secret = (await import('./src/services/secretStore.js')).decryptSecret((db.prepare('SELECT encryptedMfaSecret FROM users WHERE id=?').get('mfa-user') as { encryptedMfaSecret: string }).encryptedMfaSecret);
  const token = generateSync({ secret, epoch: Math.floor(now / 1000) });
  const invalidCode = token === '000000' ? '000001' : '000000';
  const invalid = await fetch(`${baseUrl}/mfa/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId: challenge.challengeId, code: invalidCode }) });
  assert.equal(invalid.headers.get('set-cookie'), null);
  const verified = await fetch(`${baseUrl}/mfa/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId: challenge.challengeId, code: token }) });
  assert.equal(verified.status, 200);
  assert.equal(verified.headers.get('set-cookie')?.includes('pac_auth_token='), true);
});

test('Admin-required user can enroll TOTP after password change and continue with an MFA-verified session', async () => {
  db.prepare('UPDATE users SET mfaRequired=1, mustChangePassword=0 WHERE id=?').run('local-user');
  const login = await fetch(`${baseUrl}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'localuser', password: 'StrongPassword123!' }) });
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const started = await fetch(`${baseUrl}/mfa/enroll/start`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(started.status, 200);
  const setup = await started.json() as { secret: string; otpauthUri: string };
  assert.match(setup.otpauthUri, /^otpauth:\/\/totp\//);
  const code = generateSync({ secret: setup.secret });
  const confirmed = await fetch(`${baseUrl}/mfa/enroll/confirm`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
  assert.equal(confirmed.status, 200);
  const confirmedCookie = confirmed.headers.get('set-cookie')?.split(';')[0];
  assert.ok(confirmedCookie);
  const status = await fetch(`${baseUrl}/mfa/status`, { headers: { Cookie: confirmedCookie } });
  assert.equal(status.status, 200);
  assert.equal((await status.json() as { enrolled: boolean }).enrolled, true);
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
