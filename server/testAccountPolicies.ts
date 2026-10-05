import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { generateSync } from 'otplib';
import forge from 'node-forge';

const testDbPath = path.join(process.cwd(), 'data', `test-account-policies-${process.pid}.sqlite`);
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 81).toString('base64');
process.env.JWT_SECRET = 'test-account-policies-secret-for-isolated-sessions';
const [{ db }, { adminRouter }, { authRouter }, { generateToken, requireAuth }] = await Promise.all([
  import('./src/db.js'), import('./src/routes/admin.js'), import('./src/routes/auth.js'), import('./src/middleware/auth.js'),
]);
const { signerRouter } = await import('./src/routes/signer.js');
const admin = db.prepare('SELECT * FROM users WHERE id=?').get('u-admin-01') as any;
const app = express();
app.use(express.json());
app.use('/api/admin', adminRouter);
app.use('/api/auth', authRouter);
app.use('/api/signer', signerRouter);
app.get('/api/protected', requireAuth, (req, res) => { res.json({ ok: true, roles: (req as any).user.roles }); });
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
  const passwordChanged = await request('/auth/change-password', { oldPassword: 'StrongPassword123!', newPassword: 'Changed123' }, setupHeaders as any);
  assert.equal(passwordChanged.status, 200);
  setupHeaders.Cookie = passwordChanged.headers.get('set-cookie')!.split(';')[0];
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

test('permanent deletion requires Admin, exact confirmation, and cannot target self', async () => {
  const user = await create('delete-guards');
  const entity = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  const signerHeaders = { Authorization: `Bearer ${generateToken(entity)}`, 'Content-Type': 'application/json' };
  assert.equal((await request(`/admin/users/${user.id}`, { confirmUsername: 'delete-guards' }, signerHeaders, 'DELETE')).status, 403);
  assert.equal((await request(`/admin/users/${user.id}`, { confirmUsername: 'wrong' }, adminHeaders, 'DELETE')).status, 400);
  assert.equal((await request(`/admin/users/${admin.id}`, { confirmUsername: admin.username }, adminHeaders, 'DELETE')).status, 400);
  assert.equal((await request('/admin/users/nonexistent', { confirmUsername: 'nonexistent' }, adminHeaders, 'DELETE')).status, 404);
  assert.ok(db.prepare('SELECT id FROM users WHERE id=?').get(user.id));
});

test('permanent deletion removes signing and MFA material, revokes old session, and retains history', async () => {
  const user = await create('delete-material');
  const entity = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  const oldHeaders = { Authorization: `Bearer ${generateToken(entity)}` };
  db.prepare('UPDATE users SET avatarUrl=?, hasCroppedAvatar=1 WHERE id=?').run('synthetic-image', user.id);
  db.prepare(`INSERT INTO certificates (id,userId,subject,issuer,serial,validFrom,validTo,status,pfxFilePath,encryptedPfxPassword) VALUES (?,?,'fixture','fixture','01','2026-01-01','2027-01-01','invalid','encrypted-fixture','encrypted-password')`).run('delete-cert', user.id);
  db.prepare('INSERT INTO mfa_challenges VALUES (?,?,?,0,?)').run('delete-challenge', user.id, Date.now()+1000, Date.now());
  db.prepare('INSERT INTO mfa_enrollments VALUES (?,?,?,?)').run(user.id, 'encrypted-fixture', Date.now()+1000, Date.now());
  db.prepare('INSERT INTO mfa_recovery_codes (userId,codeHash,createdAt) VALUES (?,?,?)').run(user.id, 'fixture-hash', new Date().toISOString());
  db.prepare('INSERT INTO signing_access_requests (userId,lastSentAt) VALUES (?,?)').run(user.id,Date.now());
  db.prepare(`INSERT INTO signing_logs VALUES ('delete-history','original.pdf',?,'delete-material','Deleted Signer','01',?,'SUCCESS')`).run(user.id, new Date().toISOString());
  const removed = await request(`/admin/users/${user.id}`, { confirmUsername: 'delete-material' }, adminHeaders, 'DELETE');
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.equal(db.prepare('SELECT id FROM users WHERE id=?').get(user.id), undefined);
  for (const table of ['certificates', 'mfa_challenges', 'mfa_enrollments', 'mfa_recovery_codes', 'signing_access_requests']) {
    assert.equal((db.prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE userId=?`).get(user.id) as any).count, 0);
  }
  assert.ok(db.prepare("SELECT id FROM signing_logs WHERE id='delete-history'").get());
  assert.ok(db.prepare("SELECT id FROM audit_logs WHERE action='DELETE_USER' AND targetUser='delete-material'").get());
  assert.equal((await request('/protected', undefined, oldHeaders, 'GET')).status, 401);
  assert.equal((await request('/auth/login', { username: 'delete-material', password: 'abc12345' })).status, 401);
});

test('deletion rolls back when writing its audit record fails', async () => {
  const user = await create('delete-rollback');
  db.prepare('INSERT INTO mfa_enrollments VALUES (?,?,?,?)').run(user.id, 'encrypted-fixture', Date.now()+1000, Date.now());
  db.exec(`CREATE TEMP TRIGGER reject_delete_audit BEFORE INSERT ON audit_logs WHEN NEW.action='DELETE_USER' BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END`);
  try {
    const response = await request(`/admin/users/${user.id}`, { confirmUsername: 'delete-rollback' }, adminHeaders, 'DELETE');
    assert.equal(response.status, 500);
    assert.ok(db.prepare('SELECT id FROM users WHERE id=?').get(user.id));
    assert.ok(db.prepare('SELECT userId FROM mfa_enrollments WHERE userId=?').get(user.id));
  } finally { db.exec('DROP TRIGGER reject_delete_audit'); }
});

test('Admin grants and revokes Signer for LDAP without enabling signing or changing Admin role/assets', async () => {
  const user = await create('domain-role-user');
  db.prepare("UPDATE users SET authSource='ldap', roles='[\"Admin\"]', mustChangePassword=0, avatarUrl='role-image', hasCroppedAvatar=1 WHERE id=?").run(user.id);
  const entity = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  const oldHeaders = { Authorization: `Bearer ${generateToken(entity)}` };
  const granted = await request(`/admin/users/${user.id}/signer-role`, { enabled: true }, adminHeaders, 'PUT');
  assert.equal(granted.status, 200, await granted.clone().text());
  assert.deepEqual((await granted.json() as any).roles, ['Admin', 'Signer']);
  let saved = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  assert.equal(saved.signingEnabled, 0, 'Role does not auto-enable signing');
  assert.equal(saved.avatarUrl, 'role-image');
  assert.deepEqual((await (await request('/protected', undefined, oldHeaders, 'GET')).json() as any).roles, ['Admin', 'Signer'], 'Existing sessions see current roles');
  assert.equal((await request(`/admin/users/${user.id}/enable-signing`, { desiredState: true })).status, 400, 'Role alone is insufficient without PFX');
  db.prepare('UPDATE users SET signingEnabled=1 WHERE id=?').run(user.id);
  assert.equal((await request(`/admin/users/${user.id}/signer-role`, { enabled: false }, adminHeaders, 'PUT')).status, 200);
  saved = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  assert.deepEqual(JSON.parse(saved.roles), ['Admin']);
  assert.equal(saved.signingEnabled, 0);
  assert.equal(saved.authSource, 'ldap');
  assert.equal(saved.avatarUrl, 'role-image');
  assert.deepEqual((await (await request('/protected', undefined, oldHeaders, 'GET')).json() as any).roles, ['Admin']);
  assert.ok(db.prepare("SELECT id FROM audit_logs WHERE action='GRANT_SIGNER_ROLE' AND targetUser='domain-role-user'").get());
  assert.ok(db.prepare("SELECT id FROM audit_logs WHERE action='REVOKE_SIGNER_ROLE' AND targetUser='domain-role-user'").get());
});

test('Signer role changes require Admin, boolean enabled, and an existing user', async () => {
  const user = await create('role-guards');
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  const entity = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  const headers = { Authorization: `Bearer ${generateToken(entity)}`, 'Content-Type': 'application/json' };
  assert.equal((await request(`/admin/users/${user.id}/signer-role`, { enabled: true }, headers, 'PUT')).status, 403);
  assert.equal((await request(`/admin/users/${user.id}/signer-role`, { enabled: 'false' }, adminHeaders, 'PUT')).status, 400);
  assert.equal((await request('/admin/users/missing/signer-role', { enabled: true }, adminHeaders, 'PUT')).status, 404);
  assert.deepEqual(JSON.parse((db.prepare('SELECT roles FROM users WHERE id=?').get(user.id) as any).roles), ['Signer']);
});

test('log date filters use inclusive Vietnam dates before limit, reject invalid ranges and preserve owner scope', async () => {
  const user = await create('date-filter-owner');
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  const entity = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  const ownerHeaders = { Authorization: `Bearer ${generateToken(entity)}` };
  const insert = db.prepare('INSERT INTO signing_logs VALUES (?,?,?,?,?,?,?,?)');
  for (const [id, time, owner] of [
    ['date-before','2026-09-30T16:59:59.999Z',user.id], ['date-start','2026-09-30T17:00:00.000Z',user.id],
    ['date-end','2026-10-01T16:59:59.999Z',user.id], ['date-after','2026-10-01T17:00:00.000Z',user.id],
    ['date-other','2026-10-01T10:00:00.000Z',admin.id],
  ]) insert.run(id,'date.pdf',owner,'fixture','Fixture','01',time,'SUCCESS');
  for (let i=0;i<205;i++) insert.run(`date-new-${i}`,'new.pdf',admin.id,'fixture','Fixture','01','2026-10-02T00:00:00.000Z','SUCCESS');
  const path = '/signer/signing-logs?fromDate=2026-10-01&toDate=2026-10-01';
  const all = await request(path, undefined, adminHeaders, 'GET');
  assert.equal(all.status,200);
  assert.deepEqual((await all.json() as any[]).map(l=>l.id).sort(), ['date-end','date-other','date-start']);
  const own = await request(path, undefined, ownerHeaders, 'GET');
  assert.deepEqual((await own.json() as any[]).map(l=>l.id).sort(), ['date-end','date-start']);
  for (const query of ['fromDate=2026-02-30','fromDate=2026-10-02&toDate=2026-10-01','toDate=invalid'])
    assert.equal((await request(`/signer/signing-logs?${query}`, undefined, adminHeaders, 'GET')).status,400);
});

test('self avatar replacement requires completed admin setup, changes only owner and keeps signing permission', async () => {
  const user = await create('self-avatar');
  const other = await create('other-avatar');
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  const entity = db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any;
  const headers = { Authorization: `Bearer ${generateToken(entity)}`, 'Content-Type': 'application/json' };
  const avatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAADElEQVR4nGNgIBkAAAAzAAGHXpxVAAAAAElFTkSuQmCC';
  assert.equal((await request('/signer/avatar', { avatarBase64: avatar }, headers)).status, 403);
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey=keys.publicKey; cert.serialNumber='02';
  cert.validity.notBefore=new Date(Date.now()-60000); cert.validity.notAfter=new Date(Date.now()+86400000);
  cert.setSubject([{name:'commonName',value:'self-avatar'}]); cert.setIssuer(cert.subject.attributes);
  cert.sign(keys.privateKey,forge.md.sha256.create());
  const pfx=Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey,cert,'test12345')).getBytes(),'binary');
  const form=new FormData(); form.append('pfxFile',new Blob([pfx]),'test.pfx'); form.append('password','test12345');
  assert.equal((await fetch(`${base}/admin/users/${user.id}/certificate`,{method:'POST',headers:{Authorization:adminHeaders.Authorization},body:form})).status,200);
  db.prepare('UPDATE users SET signingEnabled=1 WHERE id=?').run(user.id);
  assert.equal((await request('/signer/avatar', { avatarBase64: avatar }, headers)).status,403);
  assert.equal((await request(`/admin/users/${user.id}/avatar`,{avatarBase64:avatar})).status,200);
  const beforeCert=db.prepare('SELECT * FROM certificates WHERE userId=?').get(user.id);
  assert.equal((await request('/signer/avatar',{avatarBase64:'invalid'},headers)).status,400);
  const replacement = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAFUlEQVR4nGNkYPj/nwEJMCFzsAoAAF9tAgT9rRKIAAAAAElFTkSuQmCC';
  assert.equal((await request('/signer/avatar',{avatarBase64:replacement,userId:other.id},headers)).status,200);
  const saved=db.prepare('SELECT avatarUrl,signingEnabled FROM users WHERE id=?').get(user.id) as any;
  assert.equal(saved.avatarUrl,replacement); assert.equal(saved.signingEnabled,1);
  assert.equal((db.prepare('SELECT avatarUrl FROM users WHERE id=?').get(other.id) as any).avatarUrl,null);
  assert.deepEqual(db.prepare('SELECT * FROM certificates WHERE userId=?').get(user.id),beforeCert);
  assert.ok(db.prepare("SELECT 1 FROM audit_logs WHERE action='SELF_UPDATE_AVATAR' AND actorUsername='self-avatar'").get());
  db.prepare('UPDATE users SET signingEnabled=0 WHERE id=?').run(user.id);
  assert.equal((await request('/signer/avatar',{avatarBase64:avatar},headers)).status,403);
  assert.equal((db.prepare('SELECT signingEnabled FROM users WHERE id=?').get(user.id) as any).signingEnabled,0);
});

test('self image validator rejects oversized PNG dimensions before decoding pixels', async () => {
  const { validateSignatureAvatar } = await import('./src/services/signatureAvatar.js');
  const header=Buffer.alloc(33);
  Buffer.from('89504e470d0a1a0a','hex').copy(header);
  header.writeUInt32BE(13,8); header.write('IHDR',12); header.writeUInt32BE(40000,16); header.writeUInt32BE(30000,20);
  await assert.rejects(validateSignatureAvatar(`data:image/png;base64,${header.toString('base64')}`), /Kích thước ảnh/);
});

test('signature image reminder is only for new users after completed login and consumed once', async () => {
  const user=await create('new-image-reminder');
  const headers={Authorization:`Bearer ${generateToken(db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any)}`,'Content-Type':'application/json'};
  assert.equal((await request('/auth/signature-image-reminder',{},headers)).status,403);
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  const response=await request('/auth/signature-image-reminder',{},headers);
  assert.equal(response.status,200);
  assert.equal((await response.json() as any).show,true);
  assert.equal((await (await request('/auth/signature-image-reminder',{},headers)).json() as any).show,false);
  assert.equal((await (await request('/auth/signature-image-reminder',{},adminHeaders)).json() as any).show,false);
  db.prepare('UPDATE users SET mustChangePassword=1 WHERE id=?').run(user.id);
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  assert.equal((await (await request('/auth/signature-image-reminder',{},headers)).json() as any).show,false,'Password reset does not replay the reminder');
  const mfaUser=await create('reminder-mfa');
  db.prepare('UPDATE users SET mustChangePassword=0,mfaRequired=1 WHERE id=?').run(mfaUser.id);
  const mfaEntity=db.prepare('SELECT * FROM users WHERE id=?').get(mfaUser.id) as any;
  const setupHeaders={...headers,Authorization:`Bearer ${generateToken(mfaEntity)}`};
  assert.equal((await request('/auth/signature-image-reminder',{},setupHeaders)).status,403);
  assert.equal((db.prepare('SELECT signatureImageReminderPending FROM users WHERE id=?').get(mfaUser.id) as any).signatureImageReminderPending,1);
  db.prepare('UPDATE users SET mfaEnabled=1 WHERE id=?').run(mfaUser.id);
  const verifiedHeaders={...headers,Authorization:`Bearer ${generateToken(mfaEntity,true)}`};
  assert.equal((await (await request('/auth/signature-image-reminder',{},verifiedHeaders)).json() as any).show,true);
});

test('signing access request is authenticated and SMTP failure never starts the 24-hour cooldown', async () => {
  const user=await create('access-request-user');
  db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(user.id);
  const headers={Authorization:`Bearer ${generateToken(db.prepare('SELECT * FROM users WHERE id=?').get(user.id) as any)}`,'Content-Type':'application/json'};
  assert.equal((await request('/signer/access-request',undefined,headers,'GET')).status,200);
  assert.equal((await request('/signer/access-request',{} ,{'Content-Type':'application/json'})).status,401);
  const failed=await request('/signer/access-request',{},headers);
  assert.equal(failed.status,503);
  assert.equal((await failed.json() as any).sent,false);
  const status=await (await request('/signer/access-request',undefined,headers,'GET')).json() as any;
  assert.equal(status.lastSentAt,null);
  assert.equal((db.prepare('SELECT signingEnabled FROM users WHERE id=?').get(user.id) as any).signingEnabled,0);
});

test.after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) if (fs.existsSync(`${testDbPath}${suffix}`)) fs.unlinkSync(`${testDbPath}${suffix}`);
});
