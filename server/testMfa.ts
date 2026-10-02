import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { generateSync } from 'otplib';

const testDbPath = path.join(process.cwd(), 'data', `test-mfa-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 109).toString('base64');
const [{ db }, mfa] = await Promise.all([import('./src/db.js'), import('./src/services/mfa.js')]);
let capturedRecoveryCodes: string[] = [];
db.prepare(`INSERT INTO users (id, username, displayName, passwordHash, roles, createdAt) VALUES ('mfa-user', 'mfauser', 'MFA User', 'local-hash', '["Signer"]', ?)`)
  .run(new Date().toISOString());

test('TOTP enrollment stores an encrypted seed only after confirmation and returns one-time recovery codes', async () => {
  const started = await mfa.startMfaEnrollment('mfa-user', 'mfauser@example.test', 1_800_000_000_000);
  assert.match(started.otpauthUri, /^otpauth:\/\/totp\//);
  assert.equal(started.secret.length >= 20, true);
  const pending = db.prepare('SELECT encryptedSecret FROM mfa_enrollments WHERE userId=?').get('mfa-user') as { encryptedSecret: string };
  assert.equal(pending.encryptedSecret.startsWith('v1:'), true);
  assert.equal(JSON.stringify(pending).includes(started.secret), false);

  const now = 1_800_000_000_000;
  const code = generateSync({ secret: started.secret, epoch: Math.floor(now / 1000) });
  const confirmed = await mfa.confirmMfaEnrollment('mfa-user', code, now);
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.recoveryCodes.length, 10);
  capturedRecoveryCodes = confirmed.recoveryCodes;
  const user = db.prepare('SELECT mfaEnabled, encryptedMfaSecret, lastTotpStep FROM users WHERE id=?').get('mfa-user') as Record<string, unknown>;
  assert.equal(user.mfaEnabled, 1);
  assert.equal(String(user.encryptedMfaSecret).startsWith('v1:'), true);
  assert.equal((db.prepare('SELECT COUNT(*) AS count FROM mfa_enrollments').get() as { count: number }).count, 0);
  const recoveryRows = db.prepare('SELECT codeHash, usedAt FROM mfa_recovery_codes WHERE userId=?').all('mfa-user') as Array<{ codeHash: string; usedAt: string | null }>;
  assert.equal(recoveryRows.length, 10);
  assert.equal(recoveryRows.some((row) => confirmed.recoveryCodes.some((codeValue: string) => row.codeHash.includes(codeValue))), false);
});

test('MFA challenge is short-lived, single-use, and rejects replayed TOTP time steps', async () => {
  const now = 1_800_000_030_000;
  const challenge = mfa.createMfaChallenge('mfa-user', now);
  const encrypted = db.prepare('SELECT encryptedMfaSecret FROM users WHERE id=?').get('mfa-user') as { encryptedMfaSecret: string };
  const { decryptSecret } = await import('./src/services/secretStore.js');
  const secret = decryptSecret(encrypted.encryptedMfaSecret);
  const code = generateSync({ secret, epoch: Math.floor(now / 1000) });
  const user = await mfa.verifyMfaChallenge(challenge.challengeId, code, now);
  assert.equal(user?.id, 'mfa-user');
  const replayChallenge = mfa.createMfaChallenge('mfa-user', now);
  assert.equal(await mfa.verifyMfaChallenge(replayChallenge.challengeId, code, now), null);
  const expired = mfa.createMfaChallenge('mfa-user', now);
  assert.equal(await mfa.verifyMfaChallenge(expired.challengeId, '000000', now + 6 * 60_000), null);
});

test('hashed recovery codes work once and failed challenge attempts are bounded', async () => {
  const rows = db.prepare('SELECT codeHash FROM mfa_recovery_codes WHERE userId=? AND usedAt IS NULL').all('mfa-user') as Array<{ codeHash: string }>;
  assert.equal(rows.length, 10);
  const challenge = mfa.createMfaChallenge('mfa-user', 1_800_000_000_000);
  assert.equal((await mfa.verifyMfaChallenge(challenge.challengeId, capturedRecoveryCodes[0], 1_800_000_000_000))?.id, 'mfa-user');
  const retry = mfa.createMfaChallenge('mfa-user', 1_800_000_000_000);
  assert.equal(await mfa.verifyMfaChallenge(retry.challengeId, capturedRecoveryCodes[0], 1_800_000_000_000), null);
  const bad = mfa.createMfaChallenge('mfa-user', 1_800_000_000_000);
  for (let attempt = 0; attempt < 5; attempt += 1) await mfa.verifyMfaChallenge(bad.challengeId, 'not-a-code', 1_800_000_000_000 + attempt);
  const badHash = crypto.createHash('sha256').update(bad.challengeId).digest('hex');
  assert.equal(db.prepare('SELECT challengeHash FROM mfa_challenges WHERE challengeHash=?').get(badHash), undefined);
});

test('disabling MFA for a user clears factors and prevents new challenges', async () => {
  mfa.setUserMfaRequirement('mfa-user', false);
  assert.equal((db.prepare('SELECT mfaEnabled FROM users WHERE id=?').get('mfa-user') as { mfaEnabled: number }).mfaEnabled, 0);
  assert.throws(() => mfa.createMfaChallenge('mfa-user'));
});

test('Admin can require enrollment on one account without changing another account', () => {
  mfa.setUserMfaRequirement('mfa-user', true);
  assert.equal((db.prepare('SELECT mfaRequired FROM users WHERE id=?').get('mfa-user') as { mfaRequired: number }).mfaRequired, 1);
  assert.equal((db.prepare('SELECT mfaRequired FROM users WHERE id=?').get('u-admin-01') as { mfaRequired: number }).mfaRequired, 0);
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
