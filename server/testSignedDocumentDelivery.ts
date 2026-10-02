import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const testDbPath = path.join(process.cwd(), 'data', `test-delivery-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 61).toString('base64');
const [{ db }, mailConfig, policy, delivery] = await Promise.all([
  import('./src/db.js'),
  import('./src/services/mailConfig.js'),
  import('./src/services/notificationPolicy.js'),
  import('./src/services/signedDocumentDelivery.js'),
]);

const pdfBytes = Buffer.from('%PDF-1.7 synthetic signed bytes');
const sent: Array<Record<string, unknown>> = [];
const fakeSender = () => ({ async sendMail(message: Record<string, unknown>) { sent.push(message); return {}; } });

test.before(() => {
  mailConfig.saveMailSettings({ host: 'smtp.example.test', port: 587, tlsMode: 'starttls', username: 'sender@example.test', password: 'synthetic-secret', fromName: 'PAC', fromEmail: 'sender@example.test' });
  policy.saveNotificationPolicy({
    ...policy.getNotificationPolicy(), recipients: [], deliveryAllowedDomains: ['example.test'],
  });
});

test('sends exact signed PDF bytes separately to allowlisted recipients', async () => {
  const result = await delivery.deliverSignedPdf({
    pdfBytes, fileName: 'agreement.pdf', signerName: 'Nguyễn Văn A',
    signedAt: '01/10/2026 10:00', actor: 'tiennguyen',
    recipients: ['one@example.test', 'two@example.test'],
  }, fakeSender);
  assert.equal(result.sentCount, 2);
  assert.equal(result.failedCount, 0);
  assert.equal(sent.length, 2);
  for (const message of sent) {
    const to = message.to as string[];
    assert.equal(to.length, 1);
    assert.equal((message.attachments as Array<{ filename: string }>)[0].filename, 'Signed_agreement.pdf');
    assert.deepEqual((message.attachments as Array<{ content: Buffer }>)[0].content, pdfBytes);
  }
});

test('rejects malformed or non-allowlisted recipients before SMTP', async () => {
  const before = sent.length;
  const badDomain = await delivery.deliverSignedPdf({ pdfBytes, fileName: 'a.pdf', signerName: 'A', signedAt: 'now', actor: 'a', recipients: ['person@outside.test'] }, fakeSender);
  const malformed = await delivery.deliverSignedPdf({ pdfBytes, fileName: 'a.pdf', signerName: 'A', signedAt: 'now', actor: 'a', recipients: ['not-an-email'] }, fakeSender);
  assert.equal(badDomain.safeCode, 'RECIPIENT_DOMAIN_NOT_ALLOWED');
  assert.equal(malformed.safeCode, 'INVALID_RECIPIENT');
  assert.equal(sent.length, before);
});

test('rejects oversized attachments and preserves a safe failure on SMTP errors', async () => {
  const tooLargePdf = Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(10 * 1024 * 1024)]);
  const tooLarge = await delivery.deliverSignedPdf({ pdfBytes: tooLargePdf, fileName: 'large.pdf', signerName: 'A', signedAt: 'now', actor: 'a', recipients: ['one@example.test'] }, fakeSender);
  assert.equal(tooLarge.safeCode, 'ATTACHMENT_TOO_LARGE');

  const failed = await delivery.deliverSignedPdf({ pdfBytes, fileName: 'agreement.pdf', signerName: 'A', signedAt: 'now', actor: 'a', recipients: ['one@example.test'] }, () => ({ async sendMail() { throw new Error('synthetic SMTP secret'); } }));
  assert.equal(failed.failedCount, 1);
  assert.equal(JSON.stringify(failed).includes('synthetic SMTP secret'), false);
});

test('delivery obeys saved text/HTML format and never sends stale alternate body', async () => {
  const { saveEmailTemplate } = await import('./src/services/emailTemplates.js');
  const request = { pdfBytes, fileName: 'agreement.pdf', signerName: 'An', signedAt: 'now', actor: 'a', recipients: ['one@example.test'] };
  saveEmailTemplate('signedDocumentDelivery', { subject: 'Test', text: 'Text {{signerName}}', html: '<b>stale</b>', format: 'text' } as any);
  await delivery.deliverSignedPdf(request, fakeSender);
  assert.equal(sent.at(-1)?.text, 'Text An');
  assert.equal('html' in sent.at(-1)!, false);
  saveEmailTemplate('signedDocumentDelivery', { subject: 'Test', text: 'stale', html: '<p>HTML {{signerName}}</p>', format: 'html' } as any);
  await delivery.deliverSignedPdf(request, fakeSender);
  assert.equal(sent.at(-1)?.html, '<p>HTML An</p>');
  assert.equal(sent.at(-1)?.text, 'HTML An');
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
