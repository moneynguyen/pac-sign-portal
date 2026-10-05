import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import jwt from 'jsonwebtoken';
const databasePath = path.join(process.cwd(), 'data', `test-idle-${process.pid}.sqlite`);
process.env.DB_PATH = databasePath;
process.env.JWT_SECRET = 'isolated-idle-session-test-secret';
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 83).toString('base64');
const [{ db }, { authRouter }, { generateToken, requireAuth }] = await Promise.all([
  import('./src/db.js'), import('./src/routes/auth.js'), import('./src/middleware/auth.js'),
]);
db.prepare(`INSERT INTO users (id,username,displayName,passwordHash,roles,createdAt) VALUES ('idle-user','idleuser','Idle user','unused','["Signer"]',?)`).run(new Date().toISOString());
const user = db.prepare('SELECT * FROM users WHERE id=?').get('idle-user') as any;
const app = express();
app.use(express.json()); app.use('/auth', authRouter);
app.get('/protected', requireAuth, (_req, res) => res.json({ok:true}));
const server = app.listen(0);
await new Promise<void>(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${(server.address() as {port:number}).port}`;
const originalNow = Date.now;
let clock = originalNow();
Date.now = () => clock;
const request = (token:string, route='/protected', method='GET') => fetch(base+route, {method,headers:{Authorization:`Bearer ${token}`}});
function freshToken() { return generateToken(user); }

test('passive API requests and session restoration cannot extend the 30 minute idle deadline', async () => {
  const token = freshToken();
  const issued = (jwt.decode(token) as jwt.JwtPayload).iat! * 1000;
  const response = await request(token);
  assert.equal(response.status,200);
  assert.equal(Number(response.headers.get('X-Session-Idle-Expires-At')), issued+1_800_000);
  clock = issued+1_799_999;
  assert.equal((await request(token,'/auth/me')).status,200);
  clock = issued+1_800_000;
  const expired = await request(token);
  assert.equal(expired.status,401);
  assert.equal((await expired.json() as any).code,'SESSION_IDLE_EXPIRED');
  assert.equal((await request(token,'/auth/activity','POST')).status,401,'Expired sessions cannot be revived');
});
test('explicit activity extends only the current session and cannot exceed eight hours', async () => {
  clock += 2000;
  const token = freshToken();
  const issued = (jwt.decode(token) as jwt.JwtPayload).iat! * 1000;
  await request(token);
  clock = issued+1_700_000;
  const touched = await request(token,'/auth/activity','POST');
  assert.equal(touched.status,200);
  assert.equal(Number(touched.headers.get('X-Session-Idle-Expires-At')), clock+1_800_000);
  clock = issued+1_800_001;
  assert.equal((await request(token)).status,200);
  for (let n=2;n<=16;n++) {
    clock=issued+n*1_700_000;
    assert.equal((await request(token,'/auth/activity','POST')).status,200);
  }
  clock=issued+28_800_000;
  assert.equal((await request(token)).status,401,'Absolute JWT lifetime remains eight hours');
});
test('missing pre-update session records fail closed once the original token is idle', async () => {
  clock += 2000;
  const token=freshToken();
  const issued=(jwt.decode(token) as jwt.JwtPayload).iat!*1000;
  clock=issued+1_800_000;
  assert.equal((await request(token)).status,401);
});
test('MFA enrollment session accepts activity but does not gain access to protected APIs',async()=>{
  clock +=2000;
  db.prepare('UPDATE users SET mfaRequired=1,mfaEnabled=0 WHERE id=?').run(user.id);
  const token=freshToken();
  assert.equal((await request(token,'/auth/activity','POST')).status,200);
  assert.equal((await request(token)).status,403);
  db.prepare('UPDATE users SET mfaRequired=0 WHERE id=?').run(user.id);
});
test('activity in one session does not extend another session belonging to the same user',async()=>{
  clock+=2000;const first=freshToken();await request(first);
  clock+=2000;const second=freshToken();await request(second);
  const secondIssued=(jwt.decode(second) as jwt.JwtPayload).iat!*1000;
  clock=secondIssued+1_700_000;
  assert.equal((await request(first,'/auth/activity','POST')).status,200);
  clock=secondIssued+1_800_000;
  assert.equal((await request(first)).status,200);
  assert.equal((await request(second)).status,401);
});
test.after(async()=>{
  Date.now=originalNow;
  await new Promise<void>(resolve=>server.close(()=>resolve()));
  db.close();
  for(const suffix of ['', '-wal','-shm']) fs.rmSync(databasePath+suffix,{force:true});
});
