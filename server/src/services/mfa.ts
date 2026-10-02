import crypto from 'node:crypto';
import { generateSecret, generateURI, verify } from 'otplib';
import { db } from '../db.js';
import type { UserEntity } from '../types.js';
import { decryptSecret, encryptSecret } from './secretStore.js';

const CHALLENGE_TTL_MS = 5 * 60_000;
const ENROLLMENT_TTL_MS = 10 * 60_000;
const MAX_CHALLENGE_ATTEMPTS = 5;
const ISSUER = 'PAC Sign Portal';

function hash(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeCode(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function createRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => crypto.randomBytes(10).toString('hex').toUpperCase().match(/.{1,5}/g)!.join('-'));
}

export function clearUserMfa(userId: string): void {
  db.transaction(() => {
    db.prepare('UPDATE users SET mfaEnabled=0, encryptedMfaSecret=NULL, lastTotpStep=-1 WHERE id=?').run(userId);
    db.prepare('DELETE FROM mfa_recovery_codes WHERE userId=?').run(userId);
    db.prepare('DELETE FROM mfa_enrollments WHERE userId=?').run(userId);
    db.prepare('DELETE FROM mfa_challenges WHERE userId=?').run(userId);
  })();
}

export function setUserMfaRequirement(userId: string, enabled: boolean): void {
  db.transaction(() => {
    db.prepare('UPDATE users SET mfaRequired=? WHERE id=?').run(Number(enabled), userId);
    if (!enabled) clearUserMfa(userId);
  })();
}

export async function startMfaEnrollment(userId: string, label: string, now = Date.now()): Promise<{ secret: string; otpauthUri: string; expiresAt: number }> {
  const user = db.prepare('SELECT username, mfaEnabled FROM users WHERE id=?').get(userId) as { username: string; mfaEnabled: number } | undefined;
  if (!user) throw new Error('User not found.');
  if (user.mfaEnabled) throw new Error('MFA is already enrolled.');

  const pending = db.prepare('SELECT encryptedSecret, expiresAt FROM mfa_enrollments WHERE userId=? AND expiresAt>?').get(userId, now) as { encryptedSecret: string; expiresAt: number } | undefined;
  const secret = pending ? decryptSecret(pending.encryptedSecret) : generateSecret({ length: 20 });
  const expiresAt = pending?.expiresAt ?? now + ENROLLMENT_TTL_MS;
  db.prepare(`INSERT INTO mfa_enrollments (userId, encryptedSecret, expiresAt, createdAt) VALUES (?, ?, ?, ?)
    ON CONFLICT(userId) DO UPDATE SET encryptedSecret=excluded.encryptedSecret, expiresAt=excluded.expiresAt, createdAt=excluded.createdAt`)
    .run(userId, encryptSecret(secret), expiresAt, now);
  return {
    secret,
    otpauthUri: generateURI({ issuer: ISSUER, label: label.trim() || user.username, secret, digits: 6, period: 30 }),
    expiresAt,
  };
}

export async function confirmMfaEnrollment(userId: string, token: string, now = Date.now()): Promise<{ ok: true; recoveryCodes: string[] }> {
  if (!/^\d{6}$/.test(token)) throw new Error('Invalid authenticator code.');
  const pending = db.prepare('SELECT encryptedSecret, expiresAt FROM mfa_enrollments WHERE userId=?').get(userId) as { encryptedSecret: string; expiresAt: number } | undefined;
  if (!pending || pending.expiresAt <= now) {
    db.prepare('DELETE FROM mfa_enrollments WHERE userId=?').run(userId);
    throw new Error('MFA enrollment expired. Start enrollment again.');
  }
  const secret = decryptSecret(pending.encryptedSecret);
  const result = await verify({ secret, token, epoch: Math.floor(now / 1000), epochTolerance: [30, 0] });
  if (!result.valid || !('timeStep' in result)) throw new Error('Invalid authenticator code.');

  const codes = createRecoveryCodes();
  const commit = db.transaction(() => {
    const user = db.prepare('SELECT id, mfaEnabled FROM users WHERE id=?').get(userId) as { id: string; mfaEnabled: number } | undefined;
    if (!user || user.mfaEnabled) throw new Error('MFA enrollment is no longer available.');
    const current = db.prepare('SELECT encryptedSecret FROM mfa_enrollments WHERE userId=? AND expiresAt>?').get(userId, now) as { encryptedSecret: string } | undefined;
    if (!current || current.encryptedSecret !== pending.encryptedSecret) throw new Error('MFA enrollment is no longer available.');
    db.prepare('UPDATE users SET encryptedMfaSecret=?, mfaEnabled=1, lastTotpStep=? WHERE id=?')
      .run(encryptSecret(secret), result.timeStep, userId);
    db.prepare('DELETE FROM mfa_recovery_codes WHERE userId=?').run(userId);
    const insertCode = db.prepare('INSERT INTO mfa_recovery_codes (userId, codeHash, createdAt) VALUES (?, ?, ?)');
    const createdAt = new Date(now).toISOString();
    for (const code of codes) insertCode.run(userId, hash(normalizeCode(code)), createdAt);
    db.prepare('DELETE FROM mfa_enrollments WHERE userId=?').run(userId);
  });
  commit();
  return { ok: true, recoveryCodes: codes };
}

export function createMfaChallenge(userId: string, now = Date.now()): { challengeId: string; expiresAt: number } {
  const user = db.prepare('SELECT mfaEnabled, isLocked, directoryEnabled FROM users WHERE id=?').get(userId) as { mfaEnabled: number; isLocked: number; directoryEnabled: number } | undefined;
  if (!user || !user.mfaEnabled || user.isLocked || !user.directoryEnabled) throw new Error('MFA challenge is not available.');
  db.prepare('DELETE FROM mfa_challenges WHERE expiresAt <= ?').run(now);
  const challengeId = crypto.randomBytes(32).toString('base64url');
  const expiresAt = now + CHALLENGE_TTL_MS;
  db.prepare('INSERT INTO mfa_challenges (challengeHash, userId, expiresAt, attempts, createdAt) VALUES (?, ?, ?, 0, ?)')
    .run(hash(challengeId), userId, expiresAt, now);
  return { challengeId, expiresAt };
}

function failChallenge(challengeHash: string): void {
  db.prepare(`UPDATE mfa_challenges SET attempts=attempts+1 WHERE challengeHash=? AND attempts < ?`)
    .run(challengeHash, MAX_CHALLENGE_ATTEMPTS);
  db.prepare('DELETE FROM mfa_challenges WHERE challengeHash=? AND attempts >= ?').run(challengeHash, MAX_CHALLENGE_ATTEMPTS);
}

export async function verifyMfaChallenge(challengeId: string, suppliedCode: string, now = Date.now()): Promise<UserEntity | null> {
  if (!challengeId || challengeId.length > 128 || !suppliedCode || suppliedCode.length > 128) return null;
  const challengeHash = hash(challengeId);
  const challenge = db.prepare('SELECT userId, expiresAt, attempts FROM mfa_challenges WHERE challengeHash=?').get(challengeHash) as {
    userId: string; expiresAt: number; attempts: number;
  } | undefined;
  if (!challenge) return null;
  if (challenge.expiresAt <= now || challenge.attempts >= MAX_CHALLENGE_ATTEMPTS) {
    db.prepare('DELETE FROM mfa_challenges WHERE challengeHash=?').run(challengeHash);
    return null;
  }
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(challenge.userId) as UserEntity | undefined;
  if (!user || user.isLocked || !user.directoryEnabled || !user.mfaEnabled || !user.encryptedMfaSecret) {
    db.prepare('DELETE FROM mfa_challenges WHERE challengeHash=?').run(challengeHash);
    return null;
  }

  const normalized = normalizeCode(suppliedCode);
  const recoveryHash = hash(normalized);
  const recovery = db.prepare('SELECT codeHash FROM mfa_recovery_codes WHERE userId=? AND codeHash=? AND usedAt IS NULL')
    .get(user.id, recoveryHash) as { codeHash: string } | undefined;
  if (recovery) {
    const consume = db.transaction(() => {
      const active = db.prepare('SELECT userId FROM mfa_challenges WHERE challengeHash=? AND userId=? AND expiresAt>? AND attempts<?')
        .get(challengeHash, user.id, now, MAX_CHALLENGE_ATTEMPTS);
      if (!active) return false;
      const used = db.prepare('UPDATE mfa_recovery_codes SET usedAt=? WHERE userId=? AND codeHash=? AND usedAt IS NULL')
        .run(new Date(now).toISOString(), user.id, recoveryHash).changes;
      if (!used) return false;
      const removed = db.prepare('DELETE FROM mfa_challenges WHERE challengeHash=? AND expiresAt>?').run(challengeHash, now).changes;
      return removed === 1;
    });
    return consume() ? user : null;
  }

  let result;
  try {
    result = await verify({
      secret: decryptSecret(user.encryptedMfaSecret),
      token: normalized,
      epoch: Math.floor(now / 1000),
      epochTolerance: [30, 0],
      afterTimeStep: user.lastTotpStep,
    });
  } catch {
    failChallenge(challengeHash);
    return null;
  }
  if (!result.valid || !('timeStep' in result)) {
    failChallenge(challengeHash);
    return null;
  }

  const consume = db.transaction(() => {
    const active = db.prepare('SELECT userId FROM mfa_challenges WHERE challengeHash=? AND userId=? AND expiresAt>? AND attempts<?')
      .get(challengeHash, user.id, now, MAX_CHALLENGE_ATTEMPTS);
    if (!active) return false;
    const updated = db.prepare('UPDATE users SET lastTotpStep=? WHERE id=? AND lastTotpStep < ? AND mfaEnabled=1 AND isLocked=0 AND directoryEnabled=1')
      .run(result.timeStep, user.id, result.timeStep).changes;
    if (!updated) return false;
    const removed = db.prepare('DELETE FROM mfa_challenges WHERE challengeHash=? AND expiresAt>? AND attempts<?')
      .run(challengeHash, now, MAX_CHALLENGE_ATTEMPTS).changes;
    return removed === 1;
  });
  return consume() ? user : null;
}

export async function disableMfaWithCode(userId: string, suppliedCode: string, now = Date.now()): Promise<boolean> {
  if (!suppliedCode || suppliedCode.length > 128) return false;
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(userId) as UserEntity | undefined;
  if (!user?.mfaEnabled || !user.encryptedMfaSecret) return false;
  if (user.mfaRequired) return false;
  const normalized = normalizeCode(suppliedCode);
  let validTotp: { timeStep: number } | null = null;
  if (/^\d{6}$/.test(normalized)) {
    const result = await verify({
      secret: decryptSecret(user.encryptedMfaSecret), token: normalized, epoch: Math.floor(now / 1000),
      epochTolerance: [30, 0], afterTimeStep: user.lastTotpStep,
    });
    if (result.valid && 'timeStep' in result) validTotp = { timeStep: result.timeStep };
  }
  const recoveryHash = hash(normalized);
  const recovery = db.prepare('SELECT codeHash FROM mfa_recovery_codes WHERE userId=? AND codeHash=? AND usedAt IS NULL')
    .get(userId, recoveryHash) as { codeHash: string } | undefined;
  if (!validTotp && !recovery) return false;
  const disable = db.transaction(() => {
    const current = db.prepare('SELECT mfaRequired FROM users WHERE id=?').get(userId) as { mfaRequired: number } | undefined;
    if (current?.mfaRequired) return false;
    if (recovery) {
      const consumed = db.prepare('UPDATE mfa_recovery_codes SET usedAt=? WHERE userId=? AND codeHash=? AND usedAt IS NULL')
        .run(new Date(now).toISOString(), userId, recoveryHash).changes;
      if (!consumed) return false;
    }
    if (validTotp) {
      const moved = db.prepare('UPDATE users SET lastTotpStep=? WHERE id=? AND lastTotpStep < ?')
        .run(validTotp.timeStep, userId, validTotp.timeStep).changes;
      if (!moved) return false;
    }
    db.prepare('UPDATE users SET mfaEnabled=0, encryptedMfaSecret=NULL, lastTotpStep=-1 WHERE id=?').run(userId);
    db.prepare('DELETE FROM mfa_recovery_codes WHERE userId=?').run(userId);
    db.prepare('DELETE FROM mfa_enrollments WHERE userId=?').run(userId);
    db.prepare('DELETE FROM mfa_challenges WHERE userId=?').run(userId);
    return true;
  });
  return disable();
}
