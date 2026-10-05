import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const testDbPath = path.join(process.cwd(), 'data', `test-ldap-sync-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 91).toString('base64');
const [{ db }, ldap, sync] = await Promise.all([
  import('./src/db.js'),
  import('./src/services/ldapDirectory.js'),
  import('./src/services/directorySync.js'),
]);

const ldapSettings = {
  serverUrl: 'ldaps://ad.example.test:636', tlsMode: 'ldaps' as const,
  bindDn: 'CN=svc,DC=example,DC=test', bindPassword: 'sync-secret', baseDn: 'DC=example,DC=test',
  userFilter: '(objectClass=user)', usernameAttribute: 'sAMAccountName', idAttribute: 'objectGUID',
  displayNameAttribute: 'displayName', emailAttribute: 'mail', departmentAttribute: 'department', enabled: true,
};

function directoryFactory(entries: Array<Record<string, unknown>>) {
  return () => ({
    async startTLS() {}, async bind() {},
    async search() { return { searchEntries: entries }; },
    async unbind() {},
  });
}

const firstDirectorySnapshot = [
  { dn: 'CN=Alice,DC=example,DC=test', objectGUID: 'alice-guid', sAMAccountName: 'alice', displayName: 'Alice Nguyen', mail: 'shared@example.test', department: 'Sales' },
  { dn: 'CN=Bob,DC=example,DC=test', objectGUID: 'bob-guid', sAMAccountName: 'bob', displayName: 'Bob Tran', mail: 'shared@example.test', department: 'Sales' },
  { dn: 'CN=No ID,DC=example,DC=test', sAMAccountName: 'noid', displayName: 'No ID' },
];

test.before(() => ldap.saveLdapSettings(ldapSettings));

test('sync creates unique immutable identities but never assigns app roles or signing assets', async () => {
  const result = await sync.syncDirectoryUsers(directoryFactory(firstDirectorySnapshot));
  assert.deepEqual(result, { created: 2, updated: 0, disabled: 0, unchanged: 0, conflicts: 1 });
  const users = db.prepare("SELECT * FROM users WHERE authSource = 'ldap' ORDER BY username").all() as Array<Record<string, unknown>>;
  assert.deepEqual(users.map((user) => user.username), ['alice', 'bob']);
  for (const user of users) {
    assert.equal(user.roles, '[]');
    assert.equal(user.signingEnabled, 0);
    assert.equal(user.avatarUrl, null);
    assert.equal(user.hasCroppedAvatar, 0);
    assert.equal(user.mfaEnabled, 0);
    assert.equal(user.signatureImageReminderPending, 1);
    assert.equal(user.passwordHash, '!LDAP_AUTH_ONLY!');
  }
});

test('sync is idempotent, updates directory profile only, and preserves admin-managed fields', async () => {
  const repeated = await sync.syncDirectoryUsers(directoryFactory(firstDirectorySnapshot));
  assert.equal(repeated.unchanged, 2);
  const alice = db.prepare("SELECT id FROM users WHERE username = 'alice'").get() as { id: string };
  db.prepare('UPDATE users SET signatureImageReminderPending=0 WHERE id=?').run(alice.id);
  db.prepare("UPDATE users SET roles=?, isLocked=1, signingEnabled=1, avatarUrl=?, hasCroppedAvatar=1 WHERE id=?")
    .run('["Admin","Signer"]', 'data:image/png;base64,signature', alice.id);
  const changed = [
    { ...firstDirectorySnapshot[0], displayName: 'Alice Updated', department: 'Finance' },
    firstDirectorySnapshot[1],
  ];
  const result = await sync.syncDirectoryUsers(directoryFactory(changed));
  assert.equal(result.updated, 1);
  const updatedAlice = db.prepare('SELECT * FROM users WHERE id = ?').get(alice.id) as Record<string, unknown>;
  assert.equal(updatedAlice.displayName, 'Alice Updated');
  assert.equal(updatedAlice.department, 'Finance');
  assert.equal(updatedAlice.roles, '["Admin","Signer"]');
  assert.equal(updatedAlice.isLocked, 1);
  assert.equal(updatedAlice.signingEnabled, 1);
  assert.equal(updatedAlice.avatarUrl, 'data:image/png;base64,signature');
  assert.equal(updatedAlice.signatureImageReminderPending, 0, 'AD sync does not replay an already viewed reminder');
});

test('local username collisions are reported and missing LDAP accounts are disabled, not deleted', async () => {
  db.prepare(`INSERT INTO users (id, username, displayName, passwordHash, roles, createdAt) VALUES (?, ?, ?, ?, ?, ?)`)
    .run('local-carol', 'carol', 'Local Carol', 'local-bcrypt', '["Signer"]', new Date().toISOString());
  const snapshot = [
    { dn: 'CN=Carol,DC=example,DC=test', objectGUID: 'carol-guid', sAMAccountName: 'carol', displayName: 'AD Carol', mail: 'carol@example.test', department: 'Sales' },
  ];
  const result = await sync.syncDirectoryUsers(directoryFactory(snapshot));
  assert.equal(result.conflicts, 1);
  assert.equal(result.disabled, 2);
  const local = db.prepare("SELECT authSource, displayName FROM users WHERE username='carol'").get() as Record<string, unknown>;
  assert.equal(local.authSource, 'local');
  assert.equal(local.displayName, 'Local Carol');

  const partialSync = await sync.syncDirectoryUsers(directoryFactory([firstDirectorySnapshot[1]]));
  assert.equal(partialSync.disabled, 0);
  const remaining = db.prepare("SELECT COUNT(*) AS count FROM users WHERE authSource='ldap'").get() as { count: number };
  assert.equal(remaining.count, 2);
  const availability = db.prepare("SELECT username, directoryEnabled FROM users WHERE authSource='ldap'").all() as Array<{ username: string; directoryEnabled: number }>;
  assert.equal(availability.find((user) => user.username === 'alice')?.directoryEnabled, 0);
  assert.equal(availability.find((user) => user.username === 'bob')?.directoryEnabled, 1);
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
