import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const testDbPath = path.join(process.cwd(), 'data', `test-notifications-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
process.env.PFX_MASTER_KEY = Buffer.alloc(32, 52).toString('base64');

const [{ db }, policy, mailConfig, notificationService] = await Promise.all([
  import('./src/db.js'),
  import('./src/services/notificationPolicy.js'),
  import('./src/services/mailConfig.js'),
  import('./src/services/notificationService.js'),
]);

test('notification policy defaults to disabled and signed PDF auto-attachment is off', () => {
  const settings = policy.getNotificationPolicy();
  assert.equal(settings.autoAttachSignedPdf, false);
  assert.equal(settings.events.signSuccess, false);
  assert.deepEqual(settings.recipients, []);
});

test('event toggles and login threshold/window/cooldown are persisted and validated', () => {
  policy.saveNotificationPolicy({
    events: { signSuccess: true, loginFailure: true, emailFailure: false, ldapFailure: true, mfaAdminReset: false },
    recipients: ['security@example.test'],
    loginFailureThreshold: 3,
    loginWindowMinutes: 10,
    cooldownMinutes: 30,
    autoAttachSignedPdf: false,
    deliveryAllowedDomains: [],
  });
  assert.equal(policy.getNotificationPolicy().events.signSuccess, true);
  assert.throws(() => policy.saveNotificationPolicy({
    ...policy.getNotificationPolicy(), loginFailureThreshold: 1,
  }));
  assert.throws(() => policy.saveNotificationPolicy({
    ...policy.getNotificationPolicy(), recipients: ['not-an-email'],
  }));
});

test('failed logins aggregate by client key and respect threshold, time window, and cooldown', () => {
  const first = 1_800_000_000_000;
  assert.equal(policy.recordFailedLogin('192.0.2.10', first), false);
  assert.equal(policy.recordFailedLogin('192.0.2.10', first + 1_000), false);
  assert.equal(policy.recordFailedLogin('192.0.2.10', first + 2_000), true);
  assert.equal(policy.recordFailedLogin('192.0.2.10', first + 3_000), false);
  assert.equal(policy.recordFailedLogin('192.0.2.10', first + 30 * 60_000 + 2_000), false);
  assert.equal(policy.recordFailedLogin('192.0.2.10', first + 30 * 60_000 + 3_000), false);
  assert.equal(policy.recordFailedLogin('192.0.2.10', first + 30 * 60_000 + 4_000), true);
  assert.equal(policy.recordFailedLogin('192.0.2.11', first + 5_000), false);
});

test('an event toggle off prevents future failed-login alerts', () => {
  policy.saveNotificationPolicy({
    ...policy.getNotificationPolicy(),
    events: { ...policy.getNotificationPolicy().events, loginFailure: false },
  });
  assert.equal(policy.recordFailedLogin('192.0.2.12', Date.now()), false);
});

test('signed document notifications keep attachment opt-in, deliver exact bytes, and isolate mail failure', async () => {
  mailConfig.saveMailSettings({
    host: 'smtp.example.test', port: 587, tlsMode: 'starttls', username: 'sender@example.test',
    password: 'notification-test-secret', fromName: 'PAC Sign Portal', fromEmail: 'sender@example.test',
  });
  policy.saveNotificationPolicy({
    ...policy.getNotificationPolicy(),
    events: { ...policy.getNotificationPolicy().events, signSuccess: true },
    recipients: ['security@example.test'],
    autoAttachSignedPdf: false,
  });
  const signedPdf = Buffer.from('%PDF-synthetic-signed-document');
  const sentMessages: Array<Record<string, unknown>> = [];
  const fakeSender = () => ({ async sendMail(message: Record<string, unknown>) { sentMessages.push(message); return {}; } });
  const variables = { signerName: 'Nguyễn Văn A', fileName: 'signed.pdf', signedAt: '01/10/2026 10:00', recipientName: 'Security' };

  const withoutAttachment = await notificationService.dispatchNotification('signSuccess', variables, {
    signedPdf, fileName: 'signed.pdf', sender: fakeSender,
  });
  assert.equal(withoutAttachment.sent, true);
  assert.equal('attachments' in sentMessages[0], false);

  policy.saveNotificationPolicy({ ...policy.getNotificationPolicy(), autoAttachSignedPdf: true });
  const withAttachment = await notificationService.dispatchNotification('signSuccess', variables, {
    signedPdf, fileName: 'signed.pdf', sender: fakeSender,
  });
  assert.equal(withAttachment.sent, true);
  const attachment = (sentMessages[1].attachments as Array<{ content: Buffer }>)[0];
  assert.deepEqual(attachment.content, signedPdf);

  const oversized = await notificationService.dispatchNotification('signSuccess', variables, {
    signedPdf: Buffer.alloc(10 * 1024 * 1024 + 1), fileName: 'large.pdf', sender: fakeSender,
  });
  assert.equal(oversized.safeCode, 'ATTACHMENT_TOO_LARGE');

  const failed = await notificationService.dispatchNotification('signSuccess', variables, {
    signedPdf, fileName: 'signed.pdf', sender: () => ({ async sendMail() { throw new Error('notification-test-secret'); } }),
  });
  assert.equal(failed.sent, false);
  assert.equal(JSON.stringify(failed).includes('notification-test-secret'), false);
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
