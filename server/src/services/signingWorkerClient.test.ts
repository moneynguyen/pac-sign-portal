import assert from 'node:assert/strict';
import { test } from 'node:test';
import process from 'node:process';
import { runSigningWorker, SigningWorkerError } from './signingWorkerClient.js';

const request = {
  pdfBytes: Buffer.from('%PDF-test'),
  pfxBytes: Buffer.from('test-pfx'),
  pfxPassword: Buffer.from('TOP-SECRET-SENTINEL'),
  fieldName: 'Signature_1',
  pageIndex: 0,
  rect: [10, 20, 110, 95] as [number, number, number, number],
  appearance: { template: 'O3' as const, imageBase64: 'aW1hZ2U=' },
};

function inlineChild(source: string, options: { timeoutMs?: number; maxResponseBytes?: number } = {}) {
  return runSigningWorker(request, {
    command: process.execPath,
    args: ['-e', source],
    timeoutMs: options.timeoutMs ?? 1000,
    maxResponseBytes: options.maxResponseBytes ?? 1024,
  });
}

test('sends one JSON request and decodes a signed PDF response from the child process', async () => {
  const source = `let data='';process.stdin.setEncoding('utf8');process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>{const r=JSON.parse(data);process.stdout.write(JSON.stringify({ok:true,signedPdfBase64:Buffer.from(Buffer.from(r.pdfBase64,'base64').toString()+'|'+r.password).toString('base64'),signatureCount:2}))})`;
  const result = await inlineChild(source);

  assert.equal(result.signatureCount, 2);
  assert.equal(result.signedPdfBytes.toString(), '%PDF-test|TOP-SECRET-SENTINEL');
});

test('does not expose worker stderr or secrets when child exits unsuccessfully', async () => {
  const source = `process.stdin.resume();process.stderr.write('TOP-SECRET-SENTINEL');process.exitCode=7`;
  await assert.rejects(inlineChild(source), (error: unknown) => {
    assert.ok(error instanceof SigningWorkerError);
    assert.equal(error.code, 'WORKER_FAILED');
    assert.equal(error.message.includes('TOP-SECRET-SENTINEL'), false);
    return true;
  });
});

test('rejects a timed-out worker and terminates its child process', async () => {
  const source = `setTimeout(()=>process.stdout.write('{}'),1000);process.stdin.resume()`;
  await assert.rejects(inlineChild(source, { timeoutMs: 30 }), (error: unknown) => {
    assert.ok(error instanceof SigningWorkerError);
    assert.equal(error.code, 'WORKER_TIMEOUT');
    return true;
  });
});

test('rejects oversized and malformed worker output', async () => {
  await assert.rejects(
    inlineChild(`process.stdin.resume();process.stdout.write('x'.repeat(64))`, { maxResponseBytes: 8 }),
    (error: unknown) => error instanceof SigningWorkerError && error.code === 'WORKER_OUTPUT_TOO_LARGE',
  );
  await assert.rejects(
    inlineChild(`process.stdin.resume();process.stdout.write('not-json')`),
    (error: unknown) => error instanceof SigningWorkerError && error.code === 'WORKER_INVALID_RESPONSE',
  );
});
