import { createHash } from 'node:crypto';
import { db } from '../db.js';

const IDLE_MS = 30 * 60 * 1000;
export function idleSessionKey(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
export function readIdleSession(token: string, issuedAt: number, expiresAt: number, now = Date.now()): {key:string; deadline:number} | null {
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || issuedAt > now || expiresAt <= now) return null;
  const key = idleSessionKey(token);
  // Retain idle-expired rows until JWT expiry so they can never be recreated.
  db.prepare('DELETE FROM idle_sessions WHERE expiresAt <= ?').run(now);
  if (now < issuedAt + IDLE_MS) {
    db.prepare('INSERT OR IGNORE INTO idle_sessions (sessionKey,lastActivityAt,expiresAt) VALUES (?,?,?)').run(key,issuedAt,expiresAt);
  }
  const session=db.prepare('SELECT lastActivityAt,expiresAt FROM idle_sessions WHERE sessionKey=?').get(key) as {lastActivityAt:number;expiresAt:number}|undefined;
  if (!session) return null;
  const deadline=Math.min(session.lastActivityAt+IDLE_MS,session.expiresAt);
  return deadline > now ? {key,deadline} : null;
}
export function touchIdleSession(key: string, now=Date.now()): number | null {
  const result=db.prepare('UPDATE idle_sessions SET lastActivityAt=MAX(lastActivityAt,?) WHERE sessionKey=? AND lastActivityAt>? AND expiresAt>?').run(now,key,now-IDLE_MS,now);
  if (!result.changes) return null;
  const session=db.prepare('SELECT lastActivityAt,expiresAt FROM idle_sessions WHERE sessionKey=?').get(key) as {lastActivityAt:number;expiresAt:number};
  return Math.min(session.lastActivityAt+IDLE_MS,session.expiresAt);
}
