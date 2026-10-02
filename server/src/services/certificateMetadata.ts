import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CertificateMetadata {
  certObj: { subject: { attributes: Array<{ shortName: string; name: string; value: string }> } };
  serial: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  status: 'valid' | 'expired' | 'not_yet_valid';
  hasPrivateKey: true;
}

export function parseCertificateMetadata(pfxBuffer: Buffer, password: string): CertificateMetadata {
  const failure = () => new Error('Không thể giải mã tệp PFX hoặc chứng thư không khớp với private key.');
  if (!Buffer.isBuffer(pfxBuffer) || !pfxBuffer.length || pfxBuffer.length > 10 * 1024 * 1024
    || typeof password !== 'string' || Buffer.byteLength(password) > 4096) throw failure();
  const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../signing_worker');
  const result = spawnSync(process.env.SIGNING_WORKER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
    ['-m', 'pac_signing_worker.metadata'], {
      cwd: directory, shell: false, windowsHide: true, timeout: 10000, maxBuffer: 128 * 1024,
      env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1', PYTHONPATH: directory },
      input: JSON.stringify({ pfxBase64: pfxBuffer.toString('base64'), password }),
    });
  if (result.error || result.status !== 0) throw failure();
  let value: any;
  try { value = JSON.parse(result.stdout.toString('utf8')); } catch { throw failure(); }
  if (value.ok !== true || typeof value.serial !== 'string' || !/^[0-9A-F]+$/.test(value.serial)
    || !['valid', 'expired', 'not_yet_valid'].includes(value.status)
    || !['subject', 'issuer', 'validFrom', 'validTo', 'commonName'].every(key => typeof value[key] === 'string')
    || value.hasPrivateKey !== true) throw failure();
  return {
    certObj: { subject: { attributes: [{ shortName: 'CN', name: 'commonName', value: value.commonName }] } },
    serial: value.serial, subject: value.subject, issuer: value.issuer,
    validFrom: value.validFrom, validTo: value.validTo, status: value.status, hasPrivateKey: true,
  };
}
