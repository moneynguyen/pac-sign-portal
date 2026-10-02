import fs from 'node:fs';
import path from 'node:path';
import { createPfxFixture, createMismatchedPfxFixture, validateFixturePdf } from './tests/pfxFixture.js';

const testDbPath = path.join(process.cwd(), 'data', 'test-certificate-migration.sqlite');
for (const suffix of ['', '-wal', '-shm']) {
  const candidate = `${testDbPath}${suffix}`;
  if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
}

process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 7).toString('base64');

const { db, refreshStoredCertificateMetadata } = await import('./src/db.js');
const { encryptSecret } = await import('./src/services/secretStore.js');

const pfxBytes = createPfxFixture('Nguyen Van Tien', '340000003CB79657B4C881DE5800000000003C', '123456');

db.prepare(`
  INSERT OR REPLACE INTO certificates
    (id, userId, subject, issuer, serial, validFrom, validTo, status, hasPrivateKey, pfxFilePath, encryptedPfxPassword)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`).run(
  'legacy-cert',
  'u-signer-01',
  'CN=Wrong CA',
  'CN=Wrong CA',
  '55EB94C60228F4A64D5C9703928DD541',
  '2025-01-01',
  '2028-12-31',
  'valid',
  1,
  encryptSecret(pfxBytes.toString('base64')),
  encryptSecret('123456'),
);

const result = refreshStoredCertificateMetadata();
const migrated = db.prepare('SELECT serial, subject, hasPrivateKey FROM certificates WHERE id = ?').get('legacy-cert') as {
  serial: string;
  subject: string;
  hasPrivateKey: number;
};

if (result.updated !== 1 || result.failed !== 0) {
  throw new Error(`Expected one migrated certificate, received ${JSON.stringify(result)}.`);
}
if (migrated.serial !== '340000003CB79657B4C881DE5800000000003C' || migrated.hasPrivateKey !== 1) {
  throw new Error(`Migration did not select the leaf certificate: ${JSON.stringify(migrated)}.`);
}

db.close();
console.log('Certificate metadata migration test passed.');
