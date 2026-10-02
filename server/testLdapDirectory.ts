import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const testDbPath = path.join(process.cwd(), 'data', `test-ldap-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 86).toString('base64');
const [{ db }, directory] = await Promise.all([import('./src/db.js'), import('./src/services/ldapDirectory.js')]);

const settings = {
  serverUrl: 'ldaps://ad.example.test:636',
  tlsMode: 'ldaps' as const,
  bindDn: 'CN=svc-sign,OU=Services,DC=example,DC=test',
  bindPassword: 'LDAP-SECRET-SENTINEL',
  baseDn: 'OU=Users,DC=example,DC=test',
  userFilter: '(&(objectCategory=person)(objectClass=user))',
  usernameAttribute: 'sAMAccountName',
  idAttribute: 'objectGUID',
  displayNameAttribute: 'displayName',
  emailAttribute: 'mail',
  departmentAttribute: 'department',
  caCertificatePem: undefined,
  enabled: true,
};

function fakeFactory(entries: Array<Record<string, unknown>>, behavior: { bindError?: Error; tlsError?: Error } = {}) {
  const captured: { options?: any; calls: string[] } = { calls: [] };
  const factory = (options: any) => {
    captured.options = options;
    return {
      async startTLS() { captured.calls.push('startTLS'); if (behavior.tlsError) throw behavior.tlsError; },
      async bind(dn: string, _password: string) { captured.calls.push(`bind:${dn}`); if (behavior.bindError) throw behavior.bindError; },
      async search(_base: string, options: any) { captured.calls.push(`search:${options.sizeLimit}`); return { searchEntries: entries }; },
      async unbind() { captured.calls.push('unbind'); },
    };
  };
  return { factory, captured };
}

const entries = [
  { dn: 'CN=Nguyen Van A,OU=Users,DC=example,DC=test', objectGUID: Buffer.from([1, 2, 3]), sAMAccountName: 'nguyenvana', displayName: 'Nguyễn Văn A', mail: 'a@example.test', department: 'Sales' },
  { dn: 'CN=Missing ID,OU=Users,DC=example,DC=test', sAMAccountName: 'missingid', displayName: 'Missing ID' },
];

test('saves encrypted LDAP bind credential and returns only public connection settings', () => {
  directory.saveLdapSettings(settings);
  const row = db.prepare('SELECT encryptedBindPassword FROM ldap_settings WHERE id = 1').get() as { encryptedBindPassword: string };
  assert.equal(row.encryptedBindPassword.startsWith('v1:'), true);
  assert.equal(JSON.stringify(directory.getPublicLdapSettings()).includes(settings.bindPassword), false);
  assert.equal(JSON.stringify(directory.getPublicLdapSettings()).includes('encryptedBindPassword'), false);
  assert.equal(directory.getLdapRuntimeSettings().bindPassword, settings.bindPassword);
  assert.throws(() => directory.saveLdapSettings({ ...settings, serverUrl: 'ldap://ad.example.test:389', tlsMode: 'ldaps' }));
  assert.throws(() => directory.saveLdapSettings({ ...settings, idAttribute: 'objectGUID);(userPassword=*' }));
});

test('LDAPS enforces certificate validation; StartTLS upgrades before bind and bounded search', async () => {
  const ldaps = fakeFactory(entries);
  const result = await directory.testLdapConnection(ldaps.factory);
  assert.equal(result.ok, true);
  assert.equal(ldaps.captured.options.url, 'ldaps://ad.example.test:636');
  assert.equal(ldaps.captured.options.tlsOptions.rejectUnauthorized, true);
  assert.equal(ldaps.captured.options.tlsOptions.minVersion, 'TLSv1.2');
  assert.deepEqual(ldaps.captured.calls, ['bind:CN=svc-sign,OU=Services,DC=example,DC=test', 'search:5', 'unbind']);

  directory.saveLdapSettings({ ...settings, serverUrl: 'ldap://ad.example.test:389', tlsMode: 'starttls', bindPassword: undefined });
  const startTls = fakeFactory(entries);
  const users = await directory.searchDirectoryUsers(startTls.factory);
  assert.equal(startTls.captured.options.url, 'ldap://ad.example.test:389');
  assert.equal(startTls.captured.options.tlsOptions.rejectUnauthorized, true);
  assert.equal(startTls.captured.calls[0], 'startTLS');
  assert.deepEqual(startTls.captured.calls.slice(1), ['bind:CN=svc-sign,OU=Services,DC=example,DC=test', 'search:1000', 'unbind']);
  assert.equal(users.length, 2);
  assert.equal(users[0].directoryId, '010203');
  assert.equal(users[0].username, 'nguyenvana');
  assert.equal(users[1].directoryId, null);
});

test('TLS, bind, and search failures return safe errors without leaking credentials', async () => {
  const badTls = fakeFactory(entries, { tlsError: new Error('private certificate error with LDAP-SECRET-SENTINEL') });
  const tlsResult = await directory.testLdapConnection(badTls.factory);
  assert.equal(tlsResult.ok, false);
  assert.equal(JSON.stringify(tlsResult).includes('LDAP-SECRET-SENTINEL'), false);

  const badBind = fakeFactory(entries, { bindError: new Error('invalid credentials') });
  const bindResult = await directory.testLdapConnection(badBind.factory);
  assert.equal(bindResult.ok, false);
});

test('directory user authentication uses bind only and safely rejects unavailable directory', async () => {
  const ok = fakeFactory([]);
  assert.equal(await directory.authenticateDirectoryUser(settings.bindDn, 'user-pass', ok.factory), true);
  const failed = fakeFactory([], { bindError: new Error('invalid credentials') });
  assert.equal(await directory.authenticateDirectoryUser(settings.bindDn, 'wrong', failed.factory), false);
  assert.equal(failed.captured.calls.includes('unbind'), true);
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
