import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createRateLimiter } from './src/middleware/rateLimit.js';
import { safeRequestPath } from './src/middleware/safeLogging.js';

const databasePath = path.join(process.cwd(), 'data', `test-session-security-${process.pid}.sqlite`);
process.env.DB_PATH = databasePath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 82).toString('base64');
process.env.JWT_SECRET = 'isolated-session-security-secret-2026';
const [{ db }, { authRouter }, { adminRouter }, { generateToken, requireAuth }] = await Promise.all([
  import('./src/db.js'), import('./src/routes/auth.js'), import('./src/routes/admin.js'), import('./src/middleware/auth.js'),
]);
db.prepare(`INSERT INTO users (id, username, displayName, passwordHash, roles, createdAt)
  VALUES ('session-user', 'sessionuser', 'Session User', ?, '["Signer"]', ?)`)
  .run(bcrypt.hashSync('Initial123!', 4), new Date().toISOString());
const user = db.prepare('SELECT * FROM users WHERE id=?').get('session-user') as any;
const admin = db.prepare('SELECT * FROM users WHERE id=?').get('u-admin-01') as any;
db.prepare('UPDATE users SET mustChangePassword=0 WHERE id=?').run(admin.id);
const app = express();
app.use(express.json());
app.use('/auth', authRouter);
app.use('/admin', adminRouter);
app.get('/protected', requireAuth, (_req, res) => res.json({ ok: true }));
const server = app.listen(0);
await new Promise<void>(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
const protectedStatus = async (token: string) => (await fetch(`${base}/protected`, { headers: headers(token) })).status;
try {
  const first = generateToken(user), second = generateToken(user);
  assert.equal(await protectedStatus(first), 200);
  assert.equal((await fetch(`${base}/auth/logout`, { method: 'POST', headers: headers(first) })).status, 200);
  assert.equal(await protectedStatus(first), 401, 'Logout must reject replay of the JWT');
  assert.equal(await protectedStatus(second), 200, 'Another session remains valid after one logout');
  const claims = jwt.decode(first) as jwt.JwtPayload;
  assert.ok(db.prepare('SELECT 1 FROM revoked_sessions WHERE sessionId=?').get(claims.jti), 'Revocation persists in SQLite');
  const oldToken = jwt.sign({ userId: user.id, roles: ['Signer'] }, process.env.JWT_SECRET!, { expiresIn: '8h' });
  assert.equal(await protectedStatus(oldToken), 401, 'Pre-migration tokens cannot bypass revocation');
  const third = generateToken(user);
  const changed = await fetch(`${base}/auth/change-password`, { method: 'POST', headers: headers(second),
    body: JSON.stringify({ oldPassword: 'Initial123!', newPassword: 'Changed123!' }) });
  assert.equal(changed.status, 200, await changed.clone().text());
  assert.equal(await protectedStatus(second), 401);
  assert.equal(await protectedStatus(third), 401, 'Password change revokes other sessions');
  const current = changed.headers.get('set-cookie')!.split(';')[0].split('=')[1];
  assert.equal(await protectedStatus(current), 200, 'Password change refreshes the current session');
  const reset = await fetch(`${base}/admin/users/${user.id}/reset-password`, { method: 'POST', headers: headers(generateToken(admin)),
    body: JSON.stringify({ newTempPass: 'Reset123!' }) });
  assert.equal(reset.status, 200, await reset.clone().text());
  assert.equal(await protectedStatus(current), 401, 'Admin reset invalidates previous sessions');

  let now = 0;
  const limiter = createRateLimiter({ maxRequests: 1, windowMs: 1000, maxClients: 2, now: () => now, message: 'limited' });
  const check = (ip: string) => {
    let status = 200;
    const response: any = { setHeader() {}, status(value: number) { status = value; return this; }, json() {} };
    limiter({ ip, socket: {} } as any, response, () => {});
    return status;
  };
  assert.equal(check('one'), 200); assert.equal(check('two'), 200);
  assert.equal(check('three'), 429, 'New clients cannot grow the Map beyond capacity');
  assert.equal(check('one'), 429, 'Capacity cannot evict an active limit');
  now = 1001;
  assert.equal(check('three'), 200, 'Expired entries are reclaimed');
  assert.equal(safeRequestPath('/api/signer/download/SECRET?key=HIDDEN'), '/api/signer/download/[redacted]');
  assert.equal(safeRequestPath('/api/signer/deliver/SECRET'), '/api/signer/deliver/[redacted]');
  assert.equal(safeRequestPath('/api/auth/me?token=SECRET'), '/api/auth/me');
  console.log('Session replay, password/reset revocation, limiter capacity and log redaction passed.');
} finally {
  await new Promise<void>(resolve => server.close(() => resolve()));
  db.close();
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(databasePath + suffix, { force: true });
}
