import crypto from 'node:crypto';
import { db, logAudit } from '../db.js';
import type { DirectoryUser, LdapClientFactory } from './ldapDirectory.js';
import { searchDirectoryUsers } from './ldapDirectory.js';
import { notifyLdapFailure } from './notificationService.js';

export interface DirectorySyncResult {
  created: number;
  updated: number;
  disabled: number;
  unchanged: number;
  conflicts: number;
}

const DIRECTORY_CONFIG_ID = 'primary-ldap';
const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
let syncInProgress = false;

function validDirectoryProfile(user: DirectoryUser): boolean {
  return Boolean(
    user.directoryId && user.directoryId.length <= 512
    && USERNAME_PATTERN.test(user.username)
    && user.displayName.trim() && user.displayName.length <= 256
    && user.directoryUserDn && user.directoryUserDn.length <= 1024,
  );
}

function recordSync(status: 'SUCCESS' | 'FAILED', result?: DirectorySyncResult): void {
  db.prepare(`
    INSERT INTO ldap_sync_runs (id, lastRunAt, lastStatus, lastSummary)
    VALUES (1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET lastRunAt=excluded.lastRunAt, lastStatus=excluded.lastStatus, lastSummary=excluded.lastSummary
  `).run(new Date().toISOString(), status, result ? JSON.stringify(result) : null);
}

export async function syncDirectoryUsers(factory?: LdapClientFactory): Promise<DirectorySyncResult> {
  if (syncInProgress) throw new Error('LDAP synchronization is already running.');
  syncInProgress = true;
  try {
    const users = await searchDirectoryUsers(factory);
    const existingDirectoryUsers = (db.prepare(`SELECT COUNT(*) AS count FROM users WHERE authSource='ldap' AND directoryConfigId=?`).get(DIRECTORY_CONFIG_ID) as { count: number }).count;
    if (users.length === 0 && existingDirectoryUsers > 0) {
      throw new Error('LDAP returned no users; synchronization was stopped to protect existing accounts.');
    }

    const result: DirectorySyncResult = { created: 0, updated: 0, disabled: 0, unchanged: 0, conflicts: 0 };
    const seenIds = new Set<string>();
    const run = db.transaction((profiles: DirectoryUser[]) => {
      const before = db.prepare(`SELECT id, directoryId FROM users WHERE authSource='ldap' AND directoryConfigId=? AND directoryEnabled=1`).all(DIRECTORY_CONFIG_ID) as Array<{ id: string; directoryId: string }>;

      for (const profile of profiles) {
        if (!validDirectoryProfile(profile) || seenIds.has(profile.directoryId!)) {
          result.conflicts += 1;
          continue;
        }
        seenIds.add(profile.directoryId!);

        const existing = db.prepare(`SELECT * FROM users WHERE authSource='ldap' AND directoryConfigId=? AND directoryId=?`)
          .get(DIRECTORY_CONFIG_ID, profile.directoryId) as {
            id: string; username: string; displayName: string; email: string | null; department: string | null; directoryUserDn: string | null; directoryEnabled: number;
          } | undefined;
        if (existing) {
          const changed = existing.displayName !== profile.displayName.trim()
            || (existing.email ?? '') !== profile.email.trim()
            || (existing.department ?? '') !== profile.department.trim()
            || existing.directoryUserDn !== profile.directoryUserDn
            || existing.directoryEnabled !== 1;
          db.prepare(`UPDATE users SET displayName=?, email=?, department=?, directoryUserDn=?, directoryEnabled=1 WHERE id=?`)
            .run(profile.displayName.trim(), profile.email.trim(), profile.department.trim(), profile.directoryUserDn, existing.id);
          if (changed) result.updated += 1;
          else result.unchanged += 1;
          continue;
        }

        const usernameCollision = db.prepare('SELECT id FROM users WHERE LOWER(username)=LOWER(?)').get(profile.username.trim());
        if (usernameCollision) {
          result.conflicts += 1;
          continue;
        }
        const id = `ldap-${crypto.randomUUID()}`;
        db.prepare(`
          INSERT INTO users (id, username, displayName, email, department, passwordHash, roles, signingEnabled,
            isLocked, mustChangePassword, hasCroppedAvatar, avatarUrl, authSource, directoryConfigId, directoryId,
            directoryUserDn, directoryEnabled, createdAt, signatureImageReminderPending)
          VALUES (?, ?, ?, ?, ?, '!LDAP_AUTH_ONLY!', '[]', 0, 0, 0, 0, NULL, 'ldap', ?, ?, ?, 1, ?, 1)
        `).run(id, profile.username.trim(), profile.displayName.trim(), profile.email.trim(), profile.department.trim(),
          DIRECTORY_CONFIG_ID, profile.directoryId, profile.directoryUserDn, new Date().toISOString());
        result.created += 1;
      }

      const disableMissing = db.prepare(`UPDATE users SET directoryEnabled=0 WHERE id=? AND directoryEnabled=1`);
      for (const existing of before) {
        if (!seenIds.has(existing.directoryId)) {
          result.disabled += disableMissing.run(existing.id).changes;
        }
      }
    });
    run(users);
    recordSync('SUCCESS', result);
    logAudit('SYSTEM', 'LDAP_SYNC_SUCCESS', 'LDAP', `Đồng bộ LDAP: tạo ${result.created}, cập nhật ${result.updated}, tắt ${result.disabled}, xung đột ${result.conflicts}.`);
    return result;
  } catch {
    recordSync('FAILED');
    logAudit('SYSTEM', 'LDAP_SYNC_FAILED', 'LDAP', 'Đồng bộ LDAP thất bại; dữ liệu tài khoản hiện có được giữ nguyên.');
    notifyLdapFailure();
    throw new Error('LDAP synchronization failed. Check the connection and directory configuration.');
  } finally {
    syncInProgress = false;
  }
}

export function getDirectorySyncStatus(): { lastRunAt: string | null; lastStatus: string | null; lastSummary: DirectorySyncResult | null } {
  const row = db.prepare('SELECT lastRunAt, lastStatus, lastSummary FROM ldap_sync_runs WHERE id=1').get() as {
    lastRunAt?: string; lastStatus?: string; lastSummary?: string;
  } | undefined;
  let lastSummary: DirectorySyncResult | null = null;
  if (row?.lastSummary) {
    try { lastSummary = JSON.parse(row.lastSummary) as DirectorySyncResult; } catch { lastSummary = null; }
  }
  return { lastRunAt: row?.lastRunAt ?? null, lastStatus: row?.lastStatus ?? null, lastSummary };
}
