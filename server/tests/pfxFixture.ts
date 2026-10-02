import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function request(value: Record<string, unknown>): any {
  const directory = path.dirname(fileURLToPath(import.meta.url));
  const worker = path.resolve(directory, '../signing_worker');
  const result = spawnSync(process.env.SIGNING_WORKER_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
    [path.join(directory, 'pfx_fixture.py')], {
      input: JSON.stringify(value), timeout: 30000, maxBuffer: 32 * 1024 * 1024,
      env: { ...process.env, PYTHONPATH: worker }, shell: false, windowsHide: true,
    });
  if (result.error || result.status !== 0) throw new Error('Python cryptography fixture failed: ' + result.stderr.toString());
  return JSON.parse(result.stdout.toString());
}

export function createPfxFixture(commonName: string, serial: string, password: string, expired = false): Buffer {
  return Buffer.from(request({ operation: 'make', commonName, serial, password, expired }).pfxBase64, 'base64');
}

export function createMismatchedPfxFixture(): Buffer {
  return Buffer.from(request({ operation: 'mismatch' }).pfxBase64, 'base64');
}

export function validateFixturePdf(pdf: Buffer, serial: string): void {
  const value = request({ operation: 'validate', pdfBase64: pdf.toString('base64'), serial });
  if (!value.valid) throw new Error('PDF cryptographic validation failed.');
}
