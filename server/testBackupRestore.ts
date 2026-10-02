import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createPfxFixture, createMismatchedPfxFixture, validateFixturePdf } from './tests/pfxFixture.js';

const dataDir = path.join(process.cwd(), 'data');
const sourcePath = path.join(dataDir, 'test-backup-source.sqlite');
const backupPath = path.join(dataDir, 'test-backup-snapshot.sqlite');
const restoredPath = path.join(dataDir, 'test-backup-restored.sqlite');
for (const base of [sourcePath, backupPath, restoredPath]) {
  for (const suffix of ['', '-wal', '-shm']) {
    const candidate = `${base}${suffix}`;
    if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
  }
}

process.env.DB_PATH = sourcePath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 11).toString('base64');

const [{ db }, { encryptSecret, decryptSecret }, { parsePfxCertificate }] = await Promise.all([
  import('./src/db.js'),
  import('./src/services/secretStore.js'),
  import('./src/services/pdfCryptoSigner.js'),
]);

const pfxBytes = createPfxFixture('Backup Restore Signer', '340000003CB79657B4C881DE5800000000003C', '123456');

db.prepare(`
  UPDATE certificates
  SET pfxFilePath = ?, encryptedPfxPassword = ?
  WHERE userId = 'u-signer-01'
`).run(encryptSecret(pfxBytes.toString('base64')), encryptSecret('123456'));

await db.backup(backupPath);
db.close();
fs.copyFileSync(backupPath, restoredPath);

const restored = new Database(restoredPath, { readonly: true });
const record = restored.prepare(`
  SELECT pfxFilePath, encryptedPfxPassword
  FROM certificates WHERE userId = 'u-signer-01'
`).get() as { pfxFilePath: string; encryptedPfxPassword: string } | undefined;
restored.close();
if (!record) throw new Error('Restored database is missing the encrypted certificate record.');

const parsed = parsePfxCertificate(
  Buffer.from(decryptSecret(record.pfxFilePath), 'base64'),
  decryptSecret(record.encryptedPfxPassword),
);
if (parsed.serial !== '340000003CB79657B4C881DE5800000000003C') {
  throw new Error(`Restored PFX leaf serial is incorrect: ${parsed.serial}`);
}

console.log('SQLite WAL backup/restore with encrypted PFX and master key passed.');
