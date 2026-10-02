import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const testDbPath = path.join(process.cwd(), 'data', `test-email-templates-${process.pid}.sqlite`);
for (const suffix of ['', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) fs.unlinkSync(target);
}
process.env.DB_PATH = testDbPath;
const [{ db }, { renderTemplate, getEmailTemplates, saveEmailTemplate }] = await Promise.all([
  import('./src/db.js'), import('./src/services/emailTemplates.js'),
]);

const variables = {
  signerName: 'Nguyễn <script>alert(1)</script>',
  fileName: 'Weekly & Sales.pdf',
  signedAt: '01/10/2026 14:30',
  recipientName: 'An & Bình',
};

test('renders only the allowlisted template variables and escapes HTML content', () => {
  const output = renderTemplate({
    subject: 'Đã ký: {{fileName}}',
    text: '{{signerName}} đã ký {{fileName}} lúc {{signedAt}} gửi {{recipientName}}',
    html: '<p>{{signerName}} · {{fileName}}</p>',
  }, variables);
  assert.equal(output.subject, 'Đã ký: Weekly & Sales.pdf');
  assert.equal(output.html, '<p>Nguyễn &lt;script&gt;alert(1)&lt;/script&gt; · Weekly &amp; Sales.pdf</p>');
  assert.equal(output.text.includes('<script>'), true);
});

test('rejects unknown, missing, unbalanced, and header-injection variables', () => {
  assert.throws(() => renderTemplate({ subject: '{{secret}}', text: 'body', html: 'body' }, variables));
  assert.throws(() => renderTemplate({ subject: '{{fileName}}', text: '{{signerName}}', html: 'body' }, { fileName: 'x' }));
  assert.throws(() => renderTemplate({ subject: 'Hello\r\nBcc: attacker@example.test', text: '', html: '' }, variables));
  assert.throws(() => renderTemplate({ subject: 'Bad {{fileName', text: '', html: '' }, variables));
  assert.throws(() => renderTemplate({ subject: 'Test', text: '', html: '<script>alert(1)</script>' }, variables));
  assert.throws(() => renderTemplate({ subject: 'Test', text: '', html: '<img src=x onerror="alert(1)">' }, variables));
});

test('default templates are seeded, updates are validated, and identifiers are allowlisted', () => {
  assert.ok(getEmailTemplates().some((template) => template.templateId === 'signedDocumentDelivery'));
  assert.throws(() => saveEmailTemplate('signSuccess', { subject: '{{unknown}}', text: '', html: '' }));
  assert.throws(() => saveEmailTemplate('unknown', { subject: 'subject', text: '', html: '' }));
});

test.after(() => {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    const target = `${testDbPath}${suffix}`;
    if (fs.existsSync(target)) fs.unlinkSync(target);
  }
});
