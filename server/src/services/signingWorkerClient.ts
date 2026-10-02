import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type SignatureTemplate = 'O1' | 'O2' | 'O3';

export interface WorkerSignRequest {
  pdfBytes: Buffer;
  pfxBytes: Buffer;
  pfxPassword: Buffer;
  fieldName: string;
  pageIndex: number;
  rect: [number, number, number, number];
  appearance: {
    template: SignatureTemplate;
    imageBase64: string;
    displayName?: string;
    signingTime?: string;
  };
}

export interface WorkerSignResult {
  signedPdfBytes: Buffer;
  signatureCount: number;
}

export interface SigningWorkerOptions {
  command?: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
}

export class SigningWorkerError extends Error {
  constructor(public readonly code: string) {
    super('PDF signing worker failed.');
    this.name = 'SigningWorkerError';
  }
}

const workerDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../signing_worker');
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
const WORKER_TIMEOUT_MS = 120_000;
const SAFE_FAILURE_CODES = new Set([
  'INVALID_PDF',
  'INVALID_PFX',
  'INVALID_SIGNATURE',
  'MODIFICATION_FORBIDDEN',
  'UNSUPPORTED_PDF',
  'SIGNING_FAILED',
  'INVALID_REQUEST',
]);

function workerEnvironment(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    SYSTEMROOT: process.env.SYSTEMROOT,
    WINDIR: process.env.WINDIR,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    PYTHONUTF8: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  };
  const pythonPaths = [workerDirectory];
  const localVendor = path.join(workerDirectory, 'vendor');
  if (fs.existsSync(localVendor)) pythonPaths.push(localVendor);
  env.PYTHONPATH = pythonPaths.join(path.delimiter);
  return env;
}

function requestPayload(request: WorkerSignRequest): string {
  return JSON.stringify({
    version: 1,
    operation: 'sign',
    pdfBase64: request.pdfBytes.toString('base64'),
    pfxBase64: request.pfxBytes.toString('base64'),
    password: request.pfxPassword.toString('utf8'),
    fieldName: request.fieldName,
    pageIndex: request.pageIndex,
    rect: request.rect,
    appearance: request.appearance,
  });
}

function decodeResponse(data: Buffer): WorkerSignResult {
  let response: unknown;
  try {
    response = JSON.parse(data.toString('utf8'));
  } catch {
    throw new SigningWorkerError('WORKER_INVALID_RESPONSE');
  }

  if (!response || typeof response !== 'object') {
    throw new SigningWorkerError('WORKER_INVALID_RESPONSE');
  }
  const value = response as Record<string, unknown>;
  if (value.ok !== true) {
    const code = typeof value.code === 'string' && SAFE_FAILURE_CODES.has(value.code)
      ? value.code
      : 'SIGNING_FAILED';
    throw new SigningWorkerError(code);
  }
  if (
    typeof value.signedPdfBase64 !== 'string'
    || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.signedPdfBase64)
    || !Number.isSafeInteger(value.signatureCount)
    || (value.signatureCount as number) < 1
  ) {
    throw new SigningWorkerError('WORKER_INVALID_RESPONSE');
  }

  const signedPdfBytes = Buffer.from(value.signedPdfBase64, 'base64');
  if (signedPdfBytes.toString('base64') !== value.signedPdfBase64 || signedPdfBytes.length === 0) {
    throw new SigningWorkerError('WORKER_INVALID_RESPONSE');
  }
  return { signedPdfBytes, signatureCount: value.signatureCount as number };
}

export function runSigningWorker(
  request: WorkerSignRequest,
  options: SigningWorkerOptions = {},
): Promise<WorkerSignResult> {
  const command = options.command ?? process.env.SIGNING_WORKER_PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
  const args = options.args ?? ['-m', 'pac_signing_worker.worker'];
  const cwd = options.cwd ?? workerDirectory;
  const maxResponseBytes = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;
  const timeoutMs = options.timeoutMs ?? WORKER_TIMEOUT_MS;

  return new Promise((resolve, reject) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(command, args, {
        cwd,
        env: workerEnvironment(),
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch {
      reject(new SigningWorkerError('WORKER_UNAVAILABLE'));
      return;
    }

    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    let settled = false;
    const finishWithError = (error: SigningWorkerError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.kill();
      reject(error);
    };
    const timer = setTimeout(() => finishWithError(new SigningWorkerError('WORKER_TIMEOUT')), timeoutMs);

    child.stderr.resume();
    child.stdout.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      receivedBytes += bytes.length;
      if (receivedBytes > maxResponseBytes) {
        finishWithError(new SigningWorkerError('WORKER_OUTPUT_TOO_LARGE'));
        return;
      }
      chunks.push(bytes);
    });
    child.on('error', () => finishWithError(new SigningWorkerError('WORKER_UNAVAILABLE')));
    child.stdin.on('error', () => finishWithError(new SigningWorkerError('WORKER_FAILED')));
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new SigningWorkerError('WORKER_FAILED'));
        return;
      }
      try {
        resolve(decodeResponse(Buffer.concat(chunks, receivedBytes)));
      } catch (error) {
        reject(error instanceof SigningWorkerError ? error : new SigningWorkerError('WORKER_INVALID_RESPONSE'));
      }
    });

    child.stdin.end(requestPayload(request));
  });
}
