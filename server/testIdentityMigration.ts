import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import forge from 'node-forge';

const testDbPath = path.join(process.cwd(), 'data', `test-identity-migration-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
const keyPair = forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 });
const testCertificate = forge.pki.createCertificate();
testCertificate.publicKey = keyPair.publicKey;
testCertificate.serialNumber = '01';
testCertificate.validity.notBefore = new Date(Date.now() - 60_000);
testCertificate.validity.notAfter = new Date(Date.now() + 24 * 60 * 60 * 1000);
testCertificate.setSubject([{ name: 'commonName', value: 'Legacy User' }]);
testCertificate.setIssuer(testCertificate.subject.attributes);
testCertificate.sign(keyPair.privateKey, forge.md.sha256.create());
const pfxPassword = 'synthetic-legacy-password';
const pfxBase64 = Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keyPair.privateKey, testCertificate, pfxPassword)).getBytes(), 'binary').toString('base64');
const legacyDb = new Database(testDbPath);
legacyDb.exec(`CREATE TABLE users (
  id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, displayName TEXT NOT NULL, email TEXT, department TEXT,
  passwordHash TEXT NOT NULL, roles TEXT NOT NULL, signingEnabled INTEGER DEFAULT 0, isLocked INTEGER DEFAULT 0,
  mustChangePassword INTEGER DEFAULT 0, hasCroppedAvatar INTEGER DEFAULT 0, avatarUrl TEXT, createdAt TEXT NOT NULL
)`);
legacyDb.exec(`CREATE TABLE certificates (
  id TEXT PRIMARY KEY, userId TEXT UNIQUE NOT NULL, subject TEXT NOT NULL, issuer TEXT NOT NULL,
  serial TEXT NOT NULL, validFrom TEXT NOT NULL, validTo TEXT NOT NULL, status TEXT NOT NULL,
  hasPrivateKey INTEGER DEFAULT 1, pfxFilePath TEXT, encryptedPfxPassword TEXT,
  FOREIGN KEY(userId) REFERENCES users(id) ON DELETE CASCADE
)`);
legacyDb.prepare(`INSERT INTO users (id, username, displayName, passwordHash, roles, signingEnabled, createdAt)
  VALUES (?, ?, ?, ?, ?, ?, ?)`).run('legacy-user', 'legacy', 'Legacy User', 'bcrypt-placeholder', '["Signer"]', 1, '2025-01-01T00:00:00.000Z');
legacyDb.prepare(`INSERT INTO certificates (id, userId, subject, issuer, serial, validFrom, validTo, status, hasPrivateKey, pfxFilePath, encryptedPfxPassword)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run('legacy-cert', 'legacy-user', 'CN=Legacy User', 'CN=Legacy User', '01', '2025-01-01', '2030-01-01', 'valid', 1, pfxBase64, pfxPassword);
legacyDb.close();

process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 73).toString('base64');
const { db } = await import('./src/db.js');

test('legacy users migrate to local auth without changing password, role, signing, or identity', () => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get('legacy-user') as Record<string, unknown>;
  assert.equal(user.authSource, 'local');
  assert.equal(user.directoryId, null);
  assert.equal(user.directoryConfigId, null);
  assert.equal(user.directoryEnabled, 1);
  assert.equal(user.mfaEnabled, 0);
  assert.equal(user.passwordHash, 'bcrypt-placeholder');
  assert.equal(user.roles, '["Signer"]');
  assert.equal(user.signingEnabled, 1);
  assert.equal(user.username, 'legacy');
});

test('directory stable identity is unique and migration columns are present once', () => {
  const columns = db.pragma('table_info(users)') as Array<{ name: string }>;
  for (const name of ['authSource', 'directoryConfigId', 'directoryId', 'directoryUserDn', 'directoryEnabled', 'mfaEnabled', 'encryptedMfaSecret', 'lastTotpStep']) {
    assert.equal(columns.filter((column) => column.name === name).length, 1);
  }
  const insert = db.prepare(`INSERT INTO users (id, username, displayName, passwordHash, roles, authSource, directoryConfigId, directoryId, directoryUserDn, createdAt)
    VALUES (?, ?, ?, ?, ?, 'ldap', 'directory-main', ?, ?, ?)`);
  insert.run('ldap-user-one', 'ldap.one', 'LDAP One', 'random-bcrypt-hash', '["Signer"]', 'object-guid-123', 'CN=LDAP One,OU=Users,DC=example,DC=test', new Date().toISOString());
  assert.throws(() => insert.run('ldap-user-two', 'ldap.two', 'LDAP Two', 'random-bcrypt-hash', '["Signer"]', 'object-guid-123', 'CN=LDAP Two,OU=Users,DC=example,DC=test', new Date().toISOString()));
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
