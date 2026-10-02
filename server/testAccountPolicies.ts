import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { generateSync } from 'otplib';

const testDbPath = path.join(process.cwd(), 'data', `test-account-policies-${process.pid}.sqlite`);
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 81).toString('base64');
process.env.JWT_SECRET = 'test-account-policies-secret-for-isolated-sessions';
const [{ db }, { adminRouter }, { authRouter }, { generateToken, requireAuth }] = await Promise.all([
  import('./src/db.js'), import('./src/routes/admin.js'), import('./src/routes/auth.js'), import('./src/middleware/auth.js'),
]);
const admin = db.prepare('SELECT * FROM users WHERE id=?').get('u-admin-01') as any;
const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);
app.use('/api/auth', authRouter);
app.get('/api/protected', requireAuth, (_req, res) => { res.json({ ok: true }); });
const server = app.listen(0);
await new Promise<void>((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
const adminHeaders = { Authorization: `Bearer ${generateToken(admin)}`, 'Content-Type': 'application/json' };
async function request(route: string, body?: unknown, headers: Record<string, string> = adminHeaders, method = 'POST') {
  return fetch(`${base}${route}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
async function create(username: string, initialPassword = 'abc12345') {
  const response = await request('/admin/users', { username, displayName: username, roles: ['Signer'], initialPassword });
  assert.equal(response.status, 201, await response.clone().text());
  return await response.json() as { id: string };
}

test('eight-character letter/number passwords work for create, reset, login and first password change', async () => {
  const user = await create('password-user');
  const login = await request('/auth/login', { username: ' PASSWORD-USER ', password: 'abc12345' });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const changed = await request('/auth/change-password', { oldPassword: 'abc12345', newPassword: 'hello123' }, { ...adminHeaders, Authorization: '', Cookie: cookie });
  assert.equal(changed.status, 200);
  const reset = await request(`/admin/users/${user.id}/reset-password`, { newTempPass: 'reset123' });
  assert.equal(reset.status, 200);
  assert.equal((await request('/auth/login', { username: 'password-user', password: 'reset123' })).status, 200);
  for (const password of ['12345678', 'abcdefghijklm', 'abc1234']) {
    assert.equal((await request(`/admin/users/${user.id}/reset-password`, { newTempPass: password })).status, 400);
    assert.equal((await request('/admin/users', { username: `invalid-${password}`, displayName: 'Invalid', initialPassword: password })).status, 400);
  }
});

test('Admin enables MFA for one user; setup session cannot access regular routes until TOTP confirmed', async () => {
  const user = await create('mfa-required-user', 'StrongPassword123!');
  const other = await create('mfa-unaffected-user', 'StrongPassword123!');
  assert.equal((await request(`/admin/users/${user.id}/mfa`, { enabled: true }, adminHeaders, 'PUT')).status, 200);
  const login = await request('/auth/login', { username: 'mfa-required-user', password: 'StrongPassword123!' });
  assert.equal(login.status, 200);
  const body = await login.json() as { user: { mustEnrollMfa: boolean } };
  assert.equal(body.user.mustEnrollMfa, true);
  const setupCookie = login.headers.get('set-cookie')!.split(';')[0];
  const setupHeaders = { 'Content-Type': 'application/json', Cookie: setupCookie };
  assert.equal((await request('/auth/me', undefined, setupHeaders as any, 'GET')).status, 200);
  assert.equal((await request('/auth/mfa/status', undefined, setupHeaders as any, 'GET')).status, 200);
  assert.equal((await request('/protected', undefined, setupHeaders as any, 'GET')).status, 403);
  assert.equal((await request('/auth/mfa/disable', { code: '000000' }, setupHeaders as any)).status, 403);
  assert.equal((await request('/auth/mfa/enroll/start', undefined, setupHeaders as any)).status, 403, 'First-login password change must precede QR provisioning');
  assert.equal((await request('/auth/change-password', { oldPassword: 'StrongPassword123!', newPassword: 'Changed123' }, setupHeaders as any)).status, 200);
  const started = await request('/auth/mfa/enroll/start', undefined, setupHeaders as any);
  assert.equal(started.status, 200);
  const setup = await started.json() as { secret: string };
  const confirmed = await request('/auth/mfa/enroll/confirm', { code: generateSync({ secret: setup.secret }) }, setupHeaders as any);
  assert.equal(confirmed.status, 200);
  const recovery = await confirmed.json() as { recoveryCodes: string[] };
  const challengeResponse = await request('/auth/login', { username: 'mfa-required-user', password: 'Changed123' });
  assert.equal(challengeResponse.headers.get('set-cookie'), null);
  const challenge = await challengeResponse.json() as { mfaRequired: boolean; challengeId: string };
  assert.equal(challenge.mfaRequired, true);
  const verified = await request('/auth/mfa/verify', { challengeId: challenge.challengeId, code: recovery.recoveryCodes[0] });
  assert.equal(verified.status, 200);
  const verifiedCookie = verified.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await request('/auth/mfa/disable', { code: recovery.recoveryCodes[1] }, { 'Content-Type': 'application/json', Cookie: verifiedCookie } as any)).status, 403);
  const otherLogin = await request('/auth/login', { username: 'mfa-unaffected-user', password: 'StrongPassword123!' });
  assert.equal((await otherLogin.json() as { user: { mustEnrollMfa: boolean } }).user.mustEnrollMfa, false);
  assert.equal((db.prepare('SELECT mfaRequired FROM users WHERE id=?').get(other.id) as { mfaRequired: number }).mfaRequired, 0);
  assert.equal((await request(`/admin/users/${user.id}/reset-mfa`)).status, 200);
  assert.equal((await request('/protected', undefined, { 'Content-Type': 'application/json', Cookie: verifiedCookie } as any, 'GET')).status, 403);
  assert.equal((await request(`/admin/users/${user.id}/mfa`, { enabled: false }, adminHeaders, 'PUT')).status, 200);
  const disabledLogin = await request('/auth/login', { username: 'mfa-required-user', password: 'Changed123' });
  assert.ok(disabledLogin.headers.get('set-cookie'));
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM mfa_challenges WHERE userId=?').get(user.id) as { n: number }).n, 0);
});

test('users cannot self-enable or self-disable MFA; Admin reset requires enrollment again', async () => {
  const user = await create('admin-managed-mfa');
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  const login = await request('/auth/login', { username: 'admin-managed-mfa', password: 'abc12345' });
  const headers = { 'Content-Type': 'application/json', Cookie: login.headers.get('set-cookie')!.split(';')[0] };
  assert.equal((await request('/auth/mfa/enroll/start', undefined, headers as any)).status, 403);
  assert.equal((await request('/auth/mfa/disable', { code: '000000' }, headers as any)).status, 403);
  assert.equal((await request(`/admin/users/${user.id}/reset-mfa`)).status, 200);
  const fresh = await request('/auth/login', { username: 'admin-managed-mfa', password: 'abc12345' });
  assert.equal((await fresh.json() as any).user.mustEnrollMfa, true);
  const setupHeaders = { 'Content-Type': 'application/json', Cookie: fresh.headers.get('set-cookie')!.split(';')[0] };
  const started = await request('/auth/mfa/enroll/start', undefined, setupHeaders as any);
  const setup = await started.json() as { secret: string };
  const repeated = await request('/auth/mfa/enroll/start', undefined, setupHeaders as any);
  assert.equal((await repeated.json() as { secret: string }).secret, setup.secret, 'Repeated setup loads must retain the displayed QR secret');
  const correct = generateSync({ secret: setup.secret });
  const wrong = correct === '000000' ? '000001' : '000000';
  assert.equal((await request('/auth/mfa/enroll/confirm', { code: wrong }, setupHeaders as any)).status, 400);
  assert.equal((await request('/protected', undefined, setupHeaders as any, 'GET')).status, 403);
  assert.equal((await request('/auth/mfa/enroll/confirm', { code: correct }, setupHeaders as any)).status, 200);
  assert.equal((await request(`/admin/users/${user.id}/reset-mfa`)).status, 200);
  assert.equal((await request('/auth/mfa/enroll/confirm', { code: correct }, setupHeaders as any)).status, 400, 'Reset must invalidate pending secret');
  const restarted = await request('/auth/mfa/enroll/start', undefined, setupHeaders as any);
  assert.notEqual((await restarted.json() as { secret: string }).secret, setup.secret);
});

test('email test reports failure without SMTP configuration and validates empty recipients', async () => {
  const empty = await request('/admin/mail/test', { recipient: '' });
  assert.equal(empty.status, 400);
  const missing = await request('/admin/mail/test', { recipient: 'recipient@example.test' });
  assert.equal(missing.status, 502);
  assert.equal((await missing.json() as { ok: boolean }).ok, false);
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(`${testDbPath}${suffix}`)) fs.unlinkSync(`${testDbPath}${suffix}`);
});
