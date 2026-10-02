import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PFX_MASTER_KEY } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const keyFile = process.env.PFX_MASTER_KEY_FILE || path.join(__dirname, '../../data/pfx-master.key');

function loadMasterKey(): Buffer {
  const configured = PFX_MASTER_KEY;
  if (configured) {
    const key = Buffer.from(configured, 'base64');
    if (key.length !== 32) throw new Error('PFX_MASTER_KEY phải là khóa 32 byte được mã hóa Base64.');
    return key;
  }

  if (!fs.existsSync(keyFile)) {
    fs.mkdirSync(path.dirname(keyFile), { recursive: true });
    fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('base64'), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  }

  const key = Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'base64');
  if (key.length !== 32) throw new Error(`Khóa bảo vệ PFX không hợp lệ tại ${keyFile}.`);
  return key;
}

export function isEncryptedSecret(value: string | null | undefined): boolean {
  return Boolean(value?.startsWith('v1:'));
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', loadMasterKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function decryptSecret(value: string): string {
  const [version, ivValue, tagValue, ciphertextValue] = value.split(':');
  if (version !== 'v1' || !ivValue || !tagValue || ciphertextValue === undefined) {
    throw new Error('Dữ liệu bảo vệ PFX không đúng định dạng.');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', loadMasterKey(), Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextValue, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
